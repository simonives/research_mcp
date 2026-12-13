/**
 * Retrieval ladder — web access from the research server.
 *
 * Strategy (progressive escalation; cheapest first):
 *   A. curl      — static pages, JSON APIs, most endpoints (default).
 *   B. wget      — fallback when curl hits a transport-level failure.
 *   C. scrapling — stealth browser for blocked or challenged responses.
 *   D. chrome    — headless Chromium via Playwright for client-rendered pages.
 *                  Optional dependency, lazy-loaded.
 *
 * When RESEARCH_MCP_PROXY is set, every rung connects through it.
 */

import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { run } from './shell.js';
import { extractFromFile, normaliseContentType } from './extract.js';
import { CACHE_MAX_BYTES, cacheDir, evictCache, withBrowserSlot } from './limits.js';
import { fetchWithScrapling } from './scrapling.js';
import { assertPublicWebUrl } from './url-policy.js';
import { logger } from '../logger.js';
import type { ContentKind, FetchResult, RawFetch, RetrievalMethod } from './types.js';

const DEFAULT_UA =
  process.env['RESEARCH_MCP_USER_AGENT'] ??
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_BYTES = 25 * 1024 * 1024;
/** curl's exit code for a body over --max-filesize. */
const CURL_FILESIZE_EXCEEDED = 63;
/** Cap on extracted content returned to the model. */
export const CONTENT_CHAR_LIMIT = 50_000;
/** Below this many chars of extracted HTML, auto mode suspects a client-rendered SPA and tries Chrome. */
const THIN_CONTENT_THRESHOLD = 500;

export interface RungOptions {
  timeoutMs: number;
  userAgent: string;
  maxBytes: number;
  proxy?: string;
}

/** One way of retrieving a URL. It writes the body to disk and removes it if it fails. */
export type Rung = (url: string, opts: RungOptions) => Promise<RawFetch>;
export type Rungs = Record<RetrievalMethod, Rung>;

export interface FetchOptions {
  timeoutMs?: number;
  userAgent?: string;
  /** Force a specific strategy; 'auto' runs the full ladder. */
  method?: 'auto' | RetrievalMethod;
  maxBytes?: number;
  /** Replaces the ways of retrieving, for tests. */
  rungs?: Rungs;
}

class BodyTooLarge extends Error {
  constructor(method: RetrievalMethod, maxBytes: number) {
    super(`${method}: body exceeds the ${+(maxBytes / 1024 / 1024).toFixed(2)} MiB limit; rejected`);
  }
}

/** Run `fetch` with a fresh body path, removing the file if it fails. */
async function withBodyPath(fetch: (bodyPath: string) => Promise<RawFetch>): Promise<RawFetch> {
  const bodyPath = join(cacheDir(), `body-${randomUUID()}`);
  try {
    return await fetch(bodyPath);
  } catch (error) {
    await rm(bodyPath, { force: true });
    throw error;
  }
}

/** Size of a body, 0 if the fetcher created no file. */
async function sizeOf(bodyPath: string): Promise<number> {
  return stat(bodyPath).then((s) => s.size, () => 0);
}

/** Sniff a content type from the first bytes when the fetcher didn't report one. */
async function sniffContentType(bodyPath: string): Promise<string> {
  const fh = await open(bodyPath, 'r');
  try {
    const buf = Buffer.alloc(512);
    const { bytesRead } = await fh.read(buf, 0, 512, 0);
    const head = buf.subarray(0, bytesRead);
    const text = head.toString('utf8');
    if (head.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
    const trimmed = text.trimStart();
    if (/^<(!doctype html|html)[\s>]/i.test(trimmed) || /<html[\s>]/i.test(text)) return 'text/html';
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) return 'application/json';
    if (trimmed.startsWith('<?xml') || trimmed.startsWith('<')) return 'application/xml';
    // Heuristic: mostly printable → text.
    const nonPrintable = head.filter((b) => b < 9 || (b > 13 && b < 32)).length;
    return nonPrintable > bytesRead * 0.1 ? 'application/octet-stream' : 'text/plain';
  } finally {
    await fh.close();
  }
}

function looksLikeBotChallenge(content: string): boolean {
  const head = content.slice(0, 4000);
  return (
    /just a moment/i.test(head) ||
    /cf-browser-verification|cf-challenge/i.test(head) ||
    /checking your browser before/i.test(head) ||
    /enable javascript and cookies to continue/i.test(head) ||
    /please enable javascript/i.test(head)
  );
}

async function isChallengePage(raw: RawFetch): Promise<boolean> {
  if (raw.contentType !== 'text/html') return false;
  return readFile(raw.bodyPath, 'utf8').then(looksLikeBotChallenge, () => false);
}

// --- Strategy A: curl --------------------------------------------------------

const fetchWithCurl: Rung = (url, opts) =>
  withBodyPath(async (bodyPath) => {
    const args = [
      '--silent',
      '--show-error',
      '--location',
      '--compressed',
      '--user-agent',
      opts.userAgent,
      '--max-time',
      String(Math.max(1, Math.round(opts.timeoutMs / 1000))),
      '--max-filesize',
      String(opts.maxBytes),
    ];
    // The empty --noproxy stops NO_PROXY in the environment going around the proxy.
    if (opts.proxy) args.push('--proxy', opts.proxy, '--noproxy', '');
    args.push('--output', bodyPath);
    args.push('--write-out', '%{http_code}\n%{content_type}\n%{url_effective}');
    args.push('--', url);

    const { stdout, code } = await run('curl', args, {
      timeoutMs: opts.timeoutMs + 5_000,
      allowNonZeroExit: true,
    });
    if (code === CURL_FILESIZE_EXCEEDED) throw new BodyTooLarge('curl', opts.maxBytes);

    const [codeStr = '0', contentTypeRaw = '', effectiveUrl = url] = stdout.split('\n');
    const status = Number.parseInt(codeStr, 10) || 0;
    if (status === 0) {
      throw new Error('curl produced no HTTP response (transport-level failure)');
    }

    const contentType = contentTypeRaw ? normaliseContentType(contentTypeRaw) : await sniffContentType(bodyPath);
    const bytes = await sizeOf(bodyPath);
    return { method: 'curl', finalUrl: effectiveUrl || url, status, contentType, bodyPath, bytes };
  });

// --- Strategy B: wget --------------------------------------------------------

const fetchWithWget: Rung = (url, opts) =>
  withBodyPath(async (bodyPath) => {
    const args = [
      '--quiet',
      '--output-document',
      bodyPath,
      '--user-agent',
      opts.userAgent,
      `--timeout=${Math.max(1, Math.round(opts.timeoutMs / 1000))}`,
      '--tries=2',
      '--compression=auto',
    ];
    if (opts.proxy) {
      for (const setting of ['use_proxy=on', `http_proxy=${opts.proxy}`, `https_proxy=${opts.proxy}`, 'no_proxy=']) {
        args.push('-e', setting);
      }
    }
    args.push('--', url);

    await run('wget', args, { timeoutMs: opts.timeoutMs + 5_000, allowNonZeroExit: true });

    const bytes = await sizeOf(bodyPath);
    if (bytes === 0) {
      throw new Error('wget retrieved an empty body');
    }
    const contentType = await sniffContentType(bodyPath);
    return { method: 'wget', finalUrl: url, status: 0, contentType, bodyPath, bytes };
  });

// --- Strategy D: headless Chromium (optional) --------------------------------

/** Playwright's bundled Chromium, behind the proxy when there is one. */
export function chromiumLaunchOptions(proxy: string | undefined): {
  headless: boolean;
  proxy?: { server: string; username?: string; password?: string };
} {
  if (!proxy) return { headless: true };
  // Playwright takes credentials apart from the server address.
  const { protocol, host, username, password } = new URL(proxy);
  return {
    headless: true,
    proxy: {
      server: `${protocol}//${host}`,
      ...(username ? { username: decodeURIComponent(username), password: decodeURIComponent(password) } : {}),
    },
  };
}

const fetchWithChrome: Rung = (url, opts) =>
  withBrowserSlot(async () => {
    let chromium: typeof import('playwright').chromium;
    try {
      ({ chromium } = await import('playwright'));
    } catch {
      throw new Error(
        'Headless-browser retrieval needs Playwright. Install it with: npm install playwright (then npx playwright install chromium).',
      );
    }

    const browser = await chromium.launch(chromiumLaunchOptions(opts.proxy));
    try {
      const context = await browser.newContext({ userAgent: opts.userAgent });
      const page = await context.newPage();
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: opts.timeoutMs });
      const status = response?.status() ?? 0;
      const html = await page.content();
      const finalUrl = page.url();

      return await withBodyPath(async (bodyPath) => {
        await writeFile(bodyPath, html, 'utf8');
        const bytes = Buffer.byteLength(html, 'utf8');
        return { method: 'chrome', finalUrl, status, contentType: 'text/html', bodyPath, bytes };
      });
    } finally {
      await browser.close();
    }
  });

// --- Orchestration -----------------------------------------------------------

const RUNGS: Rungs = {
  curl: fetchWithCurl,
  wget: fetchWithWget,
  scrapling: fetchWithScrapling,
  chrome: fetchWithChrome,
};

/** Run one rung of the ladder for the URL in hand, holding it to the size limit. */
type Attempt = (method: RetrievalMethod) => Promise<RawFetch>;

async function persistBinary(raw: RawFetch, url: string): Promise<string> {
  const ext = raw.contentType === 'application/pdf' ? '.pdf' : '.bin';
  const safeHost = (() => {
    try {
      return new URL(url).hostname.replace(/[^a-z0-9.-]/gi, '_');
    } catch {
      return 'download';
    }
  })();
  const dest = join(cacheDir(), `${safeHost}-${randomUUID()}${ext}`);
  await rename(raw.bodyPath, dest);
  return dest;
}

export async function fetchUrl(rawUrl: string, options: FetchOptions = {}): Promise<FetchResult> {
  // Every strategy gets the parsed form, so it reaches the host that was checked.
  const url = assertPublicWebUrl(rawUrl).href;
  await mkdir(cacheDir(), { recursive: true });

  const proxy = process.env['RESEARCH_MCP_PROXY'];
  const opts: RungOptions = {
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    userAgent: options.userAgent ?? DEFAULT_UA,
    maxBytes: options.maxBytes ?? DEFAULT_MAX_BYTES,
    ...(proxy ? { proxy } : {}),
  };
  const method = options.method ?? 'auto';
  const rungs = options.rungs ?? RUNGS;

  const bodies: string[] = [];
  const attempt: Attempt = async (rung) => {
    const raw = await rungs[rung](url, opts);
    bodies.push(raw.bodyPath);
    const bytes = await sizeOf(raw.bodyPath);
    if (bytes > opts.maxBytes) throw new BodyTooLarge(rung, opts.maxBytes);
    return { ...raw, bytes };
  };

  const notes: string[] = [];
  try {
    const raw = method === 'auto' ? await runLadder(attempt, notes) : await attempt(method);
    let result = await finalise(url, raw, notes);

    // Auto mode: if a page returned thin HTML (a client-rendered SPA), re-fetch
    // with headless Chrome to render it — provided Chrome wasn't already used.
    if (
      method === 'auto' &&
      result.kind === 'html' &&
      result.method !== 'chrome' &&
      result.content.trim().length < THIN_CONTENT_THRESHOLD
    ) {
      try {
        const chromeRaw = await attempt('chrome');
        notes.push('Page looked client-rendered (thin content); re-fetched with headless Chrome.');
        const chromeResult = await finalise(url, chromeRaw, notes);
        if (chromeResult.content.trim().length > result.content.trim().length) {
          result = chromeResult;
        }
      } catch (error) {
        notes.push(`Could not render with headless Chrome: ${(error as Error).message}`);
      }
    }

    return result;
  } finally {
    // Kept binaries have been renamed by now, so only scratch bodies remain.
    await Promise.all(bodies.map((path) => rm(path, { force: true })));
    await evictCache(cacheDir(), CACHE_MAX_BYTES).catch((error: unknown) => {
      logger.warn('Cache eviction failed', { message: (error as Error).message });
    });
  }
}

async function runLadder(attempt: Attempt, notes: string[]): Promise<RawFetch> {
  let raw: RawFetch;

  // A. curl, then B. wget. An oversize body ends the ladder: it is as big either way.
  try {
    raw = await attempt('curl');
  } catch (curlErr) {
    if (curlErr instanceof BodyTooLarge) throw curlErr;
    notes.push(`curl failed (${(curlErr as Error).message}); falling back to wget`);
    raw = await attempt('wget').catch((wgetErr: unknown) => {
      if (wgetErr instanceof BodyTooLarge) throw wgetErr;
      throw new Error(
        `Both curl and wget failed. curl: ${(curlErr as Error).message}; wget: ${(wgetErr as Error).message}`,
      );
    });
  }

  // C. Scrapling when blocked or served a JS challenge.
  const blockedStatus = raw.status === 403 || raw.status === 429 || raw.status === 503;
  const challenge = await isChallengePage(raw);
  if (!blockedStatus && !challenge) return raw;

  notes.push(
    `Primary fetch looked blocked (status ${raw.status}${challenge ? ', JS challenge detected' : ''}); escalating to Scrapling`,
  );
  try {
    const solved = await attempt('scrapling');
    if (await isChallengePage(solved)) throw new Error('still served a challenge page');
    return solved;
  } catch (error) {
    notes.push(`Scrapling failed: ${(error as Error).message}. Keeping the earlier response.`);
    return raw;
  }
}

async function finalise(url: string, raw: RawFetch, notes: string[]): Promise<FetchResult> {
  logger.debug('fetch.finalise', { method: raw.method, status: raw.status, contentType: raw.contentType, bytes: raw.bytes });

  const extracted = await extractFromFile(raw.bodyPath, raw.contentType, raw.finalUrl);

  // Binary / PDF: persist rather than dumping bytes. The path is for callers
  // in this process and never goes into the content.
  if (!extracted) {
    const savedPath = await persistBinary(raw, url);
    const kind: ContentKind = raw.contentType === 'application/pdf' ? 'pdf' : 'binary';
    const note =
      kind === 'pdf'
        ? 'This is a PDF. Use extract-from-pdf with its URL to read the text.'
        : `This is a binary file (${raw.contentType}) with no text to show.`;
    return {
      url,
      finalUrl: raw.finalUrl,
      method: raw.method,
      status: raw.status,
      contentType: raw.contentType,
      kind,
      content: note,
      savedPath,
      bytes: raw.bytes,
      notes,
    };
  }

  let content = extracted.content;
  if (content.length > CONTENT_CHAR_LIMIT) {
    notes.push(
      `Content truncated from ${content.length} to ${CONTENT_CHAR_LIMIT} characters. Refine the URL or fetch a specific section for more.`,
    );
    content = content.slice(0, CONTENT_CHAR_LIMIT);
  }

  const result: FetchResult = {
    url,
    finalUrl: raw.finalUrl,
    method: raw.method,
    status: raw.status,
    contentType: raw.contentType,
    kind: extracted.kind,
    content,
    bytes: raw.bytes,
    notes,
  };
  if (extracted.title) result.title = extracted.title;
  return result;
}
