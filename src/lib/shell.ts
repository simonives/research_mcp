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

import { execFile, spawn } from 'node:child_process';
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
  /** For a binary that starts processes of its own: run it in its own process group and SIGKILL the whole group. */
  killGroup?: boolean;
  /** Stop the process early; the call then throws, whatever allowNonZeroExit says. */
  signal?: AbortSignal;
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
 * Prepended to every curl call: ignore rc files (-q must come first), http(s)
 * only including after redirects, and no glob expansion (it would turn `{a,b}`
 * in a checked URL into other hosts).
 */
const CURL_GUARD_ARGS = ['-q', '--proto', '=http,https', '--proto-redir', '=http,https', '--globoff'];

/**
 * Variables a child process may inherit. Everything else, the API key and the
 * search keys above all, stays with the server: a browser or fetcher that a hostile
 * page has compromised must not be able to read them from its environment.
 */
const CHILD_ENV_ALLOWLIST = [
  'PATH',
  'HOME',
  'LANG',
  'LC_ALL',
  'TZ',
  'TMPDIR',
  'PLAYWRIGHT_BROWSERS_PATH',
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'NO_PROXY',
  'http_proxy',
  'https_proxy',
  'no_proxy',
] as const;

/** The environment for a child process: the allow-listed variables of `source` and nothing else. */
export function childEnv(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const name of CHILD_ENV_ALLOWLIST) {
    const value = source[name];
    if (value !== undefined) env[name] = value;
  }
  return env;
}

function isAllowed(binary: string): binary is AllowedBinary {
  return (ALLOWED_BINARIES as readonly string[]).includes(binary);
}

interface Output {
  stdout: string;
  stderr: string;
}

/**
 * execFile, but the child leads its own process group and the group is killed:
 * on timeout, abort or too much output, and again when the child exits, so that
 * nothing it started is left running. Errors have the shape execFile's have.
 */
function execGroup(
  binary: AllowedBinary,
  args: string[],
  limits: { timeoutMs: number; maxBuffer: number; signal?: AbortSignal },
): Promise<Output> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: childEnv() });
    const chunks: Record<keyof Output, Buffer[]> = { stdout: [], stderr: [] };
    let size = 0;
    let killed = false;
    let overflow = false;
    let spawnError: Error | undefined;

    const killGroup = (): void => {
      if (child.pid === undefined) return;
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        // The group has already gone.
      }
    };
    const stop = (isOverflow = false): void => {
      if (isOverflow) overflow = true;
      else killed = true;
      killGroup();
      // Anything that left the group must not keep the pipes, and so this call, open.
      child.stdout.destroy();
      child.stderr.destroy();
    };

    const timer = setTimeout(() => stop(), limits.timeoutMs);
    const onAbort = (): void => stop();
    limits.signal?.addEventListener('abort', onAbort);
    if (limits.signal?.aborted) stop();

    for (const name of ['stdout', 'stderr'] as const) {
      child[name].on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > limits.maxBuffer) stop(true);
        else chunks[name].push(chunk);
      });
    }
    child.on('error', (error) => (spawnError = error));
    child.on('exit', killGroup);
    child.on('close', (code) => {
      clearTimeout(timer);
      limits.signal?.removeEventListener('abort', onAbort);
      const output: Output = {
        stdout: Buffer.concat(chunks.stdout).toString('utf8'),
        stderr: Buffer.concat(chunks.stderr).toString('utf8'),
      };
      if (spawnError) reject(spawnError);
      else if (overflow) {
        reject(
          Object.assign(new Error(`${binary} maxBuffer length exceeded`), output, {
            code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER',
            killed: false,
          }),
        );
      } else if (code === 0 && !killed) resolve(output);
      else reject(Object.assign(new Error(`${binary} exited with ${String(code)}`), output, { code, killed }));
    });
  });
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
  logger.debug('shell.run', { binary, args: argv.map((a) => a.replace(/\/\/[^/@\s]+@/g, '//***@')) });

  const { killGroup, signal } = options;
  try {
    const { stdout, stderr } = killGroup
      ? await execGroup(binary, argv, { timeoutMs, maxBuffer, ...(signal ? { signal } : {}) })
      : await execFileAsync(binary, argv, {
          timeout: timeoutMs,
          maxBuffer,
          windowsHide: true,
          encoding: 'utf8',
          env: childEnv(),
          ...(signal ? { signal } : {}),
        });
    return { stdout, stderr, code: 0 };
  } catch (error: unknown) {
    if (signal?.aborted) throw new Error(`'${binary}' was aborted`);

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

    if (err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
      throw new Error(`'${binary}' output exceeded the ${maxBuffer} byte buffer limit`);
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
