/**
 * The Scrapling rung: a stealth browser, driven through its CLI, for pages that
 * block curl and wget or put a challenge in front of them.
 */

import { randomUUID } from 'node:crypto';
import { mkdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { cacheDir, withBrowserSlot } from './limits.js';
import { run } from './shell.js';
import type { RawFetch } from './types.js';

export interface ScraplingOptions {
  timeoutMs: number;
  proxy?: string;
  /** When the whole retrieval must be over, as epoch milliseconds. */
  deadlineAt?: number;
}

/** Scrapling raises a shorter page timeout to this when solving challenges. */
const SOLVER_FLOOR_MS = 60_000;
/** Allowance for starting and closing the browser. */
const STARTUP_MS = 15_000;
/** The least time in which a run can finish: the floor plus starting up. */
export const SCRAPLING_NEEDS_MS = SOLVER_FLOOR_MS + STARTUP_MS;

/** Run `scrapling extract fetch` (its StealthyFetcher command in 0.5.3), writing the page's HTML to `outputFile`. */
export async function runScrapling(
  url: string,
  outputFile: string,
  opts: ScraplingOptions,
  exec: typeof run = run,
): Promise<void> {
  const args = [
    'extract',
    'fetch',
    url,
    outputFile,
    '--solve-cloudflare',
    '--timeout',
    String(opts.timeoutMs),
    ...(opts.proxy ? ['--proxy', opts.proxy] : []),
  ];
  try {
    // It starts a browser, which has to die with it.
    await exec('scrapling', args, {
      timeoutMs: Math.max(opts.timeoutMs, SOLVER_FLOOR_MS) + STARTUP_MS,
      killGroup: true,
    });
  } catch (error) {
    // Its output carries local paths and the proxy, so keep only the first part.
    throw new Error((error as Error).message.replace(/\): [\s\S]*$/, ')'));
  }
}

export async function fetchWithScrapling(url: string, opts: ScraplingOptions): Promise<RawFetch> {
  const { deadlineAt, timeoutMs } = opts;
  // Waiting for a browser must still leave time to run one.
  const waitMs = deadlineAt === undefined ? undefined : deadlineAt - Date.now() - SCRAPLING_NEEDS_MS;
  return withBrowserSlot(async () => {
    await mkdir(cacheDir(), { recursive: true });
    // Scrapling picks the output format from the extension.
    const bodyPath = join(cacheDir(), `body-${randomUUID()}.html`);
    try {
      const left = deadlineAt === undefined ? timeoutMs : deadlineAt - Date.now() - STARTUP_MS;
      await runScrapling(url, bodyPath, { ...opts, timeoutMs: Math.max(1, Math.min(timeoutMs, left)) });
      const bytes = await stat(bodyPath).then((s) => s.size, () => 0);
      if (bytes === 0) throw new Error('scrapling retrieved an empty body');
      // The CLI reports neither the status nor the URL after redirects.
      return { method: 'scrapling', finalUrl: url, status: 0, contentType: 'text/html', bodyPath, bytes };
    } catch (error) {
      await rm(bodyPath, { force: true });
      throw error;
    }
  }, waitMs);
}
