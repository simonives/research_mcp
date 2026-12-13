/**
 * Resource limits for retrieval: the cache directory and its size cap, and the
 * number of headless browsers that may run at once.
 */

import { readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const CACHE_MAX_BYTES = 512 * 1024 * 1024;
const BROWSER_SLOTS = 2;

/** Where retrieved bodies are written and kept; the API cache has its own folder beside it. */
export function cacheDir(): string {
  return join(process.env['RESEARCH_MCP_CACHE_DIR'] ?? join(tmpdir(), 'research-mcp'), 'fetch');
}

let running = 0;
const waiting: (() => void)[] = [];

/** Take a browser slot, giving up after `waitMs` if one is given. */
async function takeSlot(waitMs: number | undefined): Promise<void> {
  if (running < BROWSER_SLOTS) {
    running += 1;
    return;
  }
  await new Promise<void>((resolve, reject) => {
    let timer: NodeJS.Timeout | undefined;
    const take = (): void => {
      clearTimeout(timer);
      resolve();
    };
    waiting.push(take);
    if (waitMs === undefined) return;
    timer = setTimeout(
      () => {
        waiting.splice(waiting.indexOf(take), 1);
        reject(new Error('no browser free'));
      },
      Math.max(0, waitMs),
    );
  });
}

/** Run `fn` once one of the browser slots is free. */
export async function withBrowserSlot<T>(fn: () => Promise<T>, waitMs?: number): Promise<T> {
  await takeSlot(waitMs);
  try {
    return await fn();
  } finally {
    // A waiter takes this slot over, so the count stays as it is.
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  }
}

/** Every file the server writes has a UUID in its name; nothing else is removed. */
const OUR_FILE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

/** Delete the oldest cached files in `dir` until they total at most `maxBytes`. */
export async function evictCache(dir: string, maxBytes: number): Promise<void> {
  const names = await readdir(dir).catch(() => []);
  const found = await Promise.all(
    names
      .filter((name) => OUR_FILE.test(name))
      .map(async (name) => {
        const path = join(dir, name);
        // Another fetch may remove it between the listing and here.
        const info = await stat(path).catch(() => undefined);
        return info?.isFile() ? { path, size: info.size, mtimeMs: info.mtimeMs } : undefined;
      }),
  );
  const files = found.filter((f) => f !== undefined).sort((a, b) => a.mtimeMs - b.mtimeMs);

  let total = files.reduce((sum, f) => sum + f.size, 0);
  for (const file of files) {
    if (total <= maxBytes) break;
    await rm(file.path, { force: true });
    total -= file.size;
  }
}
