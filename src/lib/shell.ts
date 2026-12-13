/**
 * Guarded local-tool bridge.
 *
 * This is the ONLY place the server invokes external binaries. It exists so
 * research_mcp can retrieve web content with the retrieval tools installed
 * alongside it, while keeping a tight security boundary:
 *
 *   - Allowlist of binaries only (no arbitrary commands).
 *   - Arguments are passed as an array to execFile (NO shell, so no string
 *     interpolation / injection surface).
 *   - Every call has a timeout and a maximum output buffer.
 *
 * Never widen the allowlist without a security review (see CONTRIBUTING.md).
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { logger } from '../logger.js';

const execFileAsync = promisify(execFile);

/** Binaries this server is permitted to invoke. */
export const ALLOWED_BINARIES = ['curl', 'wget', 'scrapling'] as const;
export type AllowedBinary = (typeof ALLOWED_BINARIES)[number];

export interface RunOptions {
  /** Hard timeout in milliseconds (default 30s). */
  timeoutMs?: number;
  /** Maximum captured stdout/stderr in bytes (default 32 MiB). */
  maxBuffer?: number;
  /** Treat a non-zero exit code as success (some tools, e.g. wget, exit non-zero on HTTP errors but still write useful output). */
  allowNonZeroExit?: boolean;
}

export interface RunResult {
  stdout: string;
  stderr: string;
  /** Exit code; null if the process was killed by a signal. */
  code: number | null;
}

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_BUFFER = 32 * 1024 * 1024;

/**
 * Prepended to every curl call: http(s) only, including after redirects, and no
 * glob expansion (it would turn `{a,b}` in a checked URL into other hosts).
 */
const CURL_GUARD_ARGS = ['--proto', '=http,https', '--proto-redir', '=http,https', '--globoff'];

function isAllowed(binary: string): binary is AllowedBinary {
  return (ALLOWED_BINARIES as readonly string[]).includes(binary);
}

/**
 * Run an allow-listed binary with an explicit argument array.
 *
 * @throws if the binary is not on the allowlist, or on timeout / failure
 *         (unless allowNonZeroExit is set).
 */
export async function run(
  binary: AllowedBinary,
  args: string[],
  options: RunOptions = {},
): Promise<RunResult> {
  if (!isAllowed(binary)) {
    throw new Error(`Refusing to run disallowed binary: ${binary}`);
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBuffer = options.maxBuffer ?? DEFAULT_MAX_BUFFER;

  const argv = binary === 'curl' ? [...CURL_GUARD_ARGS, ...args] : args;
  // A proxy URL may carry a password; keep it out of the log.
  logger.debug('shell.run', { binary, args: argv.map((a) => a.replace(/\/\/[^/@\s]+@/, '//***@')) });

  try {
    const { stdout, stderr } = await execFileAsync(binary, argv, {
      timeout: timeoutMs,
      maxBuffer,
      windowsHide: true,
      encoding: 'utf8',
    });
    return { stdout, stderr, code: 0 };
  } catch (error: unknown) {
    const err = error as NodeJS.ErrnoException & {
      stdout?: string;
      stderr?: string;
      code?: number | string;
      killed?: boolean;
    };

    // Timeout / killed process.
    if (err.killed) {
      throw new Error(`'${binary}' timed out after ${timeoutMs}ms`);
    }

    const exitCode = typeof err.code === 'number' ? err.code : null;

    if (options.allowNonZeroExit) {
      return {
        stdout: err.stdout ?? '',
        stderr: err.stderr ?? '',
        code: exitCode,
      };
    }

    // Binary missing on PATH.
    if (err.code === 'ENOENT') {
      throw new Error(`'${binary}' is not installed or not on PATH`);
    }

    throw new Error(
      `'${binary}' failed (code ${String(err.code)}): ${err.stderr?.trim() || err.message}`,
    );
  }
}

/** Whether an allow-listed binary is actually present on this machine. */
export async function isInstalled(binary: AllowedBinary): Promise<boolean> {
  try {
    await execFileAsync('command', ['-v', binary], { shell: '/bin/sh', timeout: 5_000 });
    return true;
  } catch {
    return false;
  }
}
