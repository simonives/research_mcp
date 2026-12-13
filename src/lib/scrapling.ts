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
}

/** Scrapling raises a shorter page timeout to this when solving challenges. */
const SOLVER_FLOOR_MS = 60_000;
/** Allowance for starting and closing the browser. */
const STARTUP_MS = 15_000;

/** Run `scrapling extract stealthy-fetch`, writing the page's HTML to `outputFile`. */
export async function runScrapling(
  url: string,
  outputFile: string,
  opts: ScraplingOptions,
  exec: typeof run = run,
): Promise<void> {
  const args = [
    'extract',
    'stealthy-fetch',
    url,
    outputFile,
    '--solve-cloudflare',
    '--timeout',
    String(opts.timeoutMs),
    ...(opts.proxy ? ['--proxy', opts.proxy] : []),
  ];
  try {
    await exec('scrapling', args, { timeoutMs: Math.max(opts.timeoutMs, SOLVER_FLOOR_MS) + STARTUP_MS });
  } catch (error) {
    // Its output carries local paths and the proxy, so keep only the first part.
    throw new Error((error as Error).message.replace(/\): [\s\S]*$/, ')'));
  }
}

export async function fetchWithScrapling(url: string, opts: ScraplingOptions): Promise<RawFetch> {
  return withBrowserSlot(async () => {
    await mkdir(cacheDir(), { recursive: true });
    // Scrapling picks the output format from the extension.
    const bodyPath = join(cacheDir(), `body-${randomUUID()}.html`);
    try {
      await runScrapling(url, bodyPath, opts);
      const bytes = await stat(bodyPath).then((s) => s.size, () => 0);
      if (bytes === 0) throw new Error('scrapling retrieved an empty body');
      // The CLI reports neither the status nor the URL after redirects.
      return { method: 'scrapling', finalUrl: url, status: 0, contentType: 'text/html', bodyPath, bytes };
    } catch (error) {
      await rm(bodyPath, { force: true });
      throw error;
    }
  });
}
