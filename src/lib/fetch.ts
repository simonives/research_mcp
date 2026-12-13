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
 * When RESEARCH_MCP_PROXY is set, every rung connects through it. The whole
 * ladder has a deadline, so that it answers before the caller gives up.
 */

import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { childEnv, run } from './shell.js';
import { extractFromFile, normaliseContentType } from './extract.js';
import { CACHE_MAX_BYTES, cacheDir, evictCache, withBrowserSlot } from './limits.js';
import { fetchWithScrapling, SCRAPLING_NEEDS_MS } from './scrapling.js';
import { assertPublicWebUrl } from './url-policy.js';
import { logger } from '../logger.js';
import type { ContentKind, FetchResult, RawFetch, RetrievalMethod } from './types.js';

const DEFAULT_UA =
  process.env['RESEARCH_MCP_USER_AGENT'] ??
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_BYTES = 25 * 1024 * 1024;
/** Time for the whole ladder, under what a client waits for a tool call. */
const DEFAULT_DEADLINE_MS = 150_000;
/** The least time worth starting a Chrome render with. */
const CHROME_NEEDS_MS = 20_000;
/** How often a wget download's size is checked. */
const SIZE_POLL_MS = 250;
const SCRAPLING_WARNING = 'Scrapling reports no HTTP status or redirects; the content may be an error page.';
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
  /** When the whole ladder must be over, as epoch milliseconds. */
  deadlineAt: number;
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
  /** Time for every attempt together (default 150 s). */
  deadlineMs?: number;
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

/**
 * curl's arguments. No `--compressed`: --max-filesize counts bytes on the wire, so a small
 * compressed bomb would expand past it on its way to the disk.
 */
export function curlArgs(url: string, bodyPath: string, opts: RungOptions): string[] {
  const args = [
    '--silent',
    '--show-error',
    '--location',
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
  return args;
}

const fetchWithCurl: Rung = (url, opts) =>
  withBodyPath(async (bodyPath) => {
    const args = curlArgs(url, bodyPath, opts);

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

/**
 * wget's arguments. Every scheme it could be redirected to goes through the proxy, ftp
 * included, and it does not decompress, so the size watch below sees the real size.
 */
export function wgetArgs(url: string, bodyPath: string, opts: RungOptions): string[] {
  const args = [
    '--no-config',
    '--quiet',
    '--output-document',
    bodyPath,
    '--user-agent',
    opts.userAgent,
    `--timeout=${Math.max(1, Math.round(opts.timeoutMs / 1000))}`,
    '--tries=2',
    '--max-redirect=10',
  ];
  if (opts.proxy) {
    const settings = ['use_proxy=on', `http_proxy=${opts.proxy}`, `https_proxy=${opts.proxy}`, `ftp_proxy=${opts.proxy}`, 'no_proxy='];
    for (const setting of settings) args.push('-e', setting);
  }
  args.push('--', url);
  return args;
}

const fetchWithWget: Rung = (url, opts) =>
  withBodyPath(async (bodyPath) => {
    const args = wgetArgs(url, bodyPath, opts);

    // wget has no size limit of its own for one file, so watch the file grow.
    const tooLarge = new AbortController();
    const poll = setInterval(() => {
      void sizeOf(bodyPath).then((size) => {
        if (size > opts.maxBytes) tooLarge.abort();
      });
    }, SIZE_POLL_MS);
    try {
      await run('wget', args, {
        timeoutMs: opts.timeoutMs + 5_000,
        allowNonZeroExit: true,
        signal: tooLarge.signal,
      });
    } catch (error) {
      if (tooLarge.signal.aborted) throw new BodyTooLarge('wget', opts.maxBytes);
      throw error;
    } finally {
      clearInterval(poll);
    }

    const bytes = await sizeOf(bodyPath);
    if (bytes === 0) {
      throw new Error('wget retrieved an empty body');
    }
    const contentType = await sniffContentType(bodyPath);
    return { method: 'wget', finalUrl: url, status: 0, contentType, bodyPath, bytes };
  });

// --- Strategy D: headless Chromium (optional) --------------------------------

/** Flags for every launch: WebRTC may not open UDP around the proxy, and a page may not grow the heap without limit. */
const CHROMIUM_ARGS = [
  '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
  '--enforce-webrtc-ip-permission-check',
  '--js-flags=--max-old-space-size=768',
];

/** Playwright's bundled Chromium, behind the proxy when there is one, with none of the server's secrets in its environment. */
export function chromiumLaunchOptions(proxy: string | undefined): {
  headless: boolean;
  env: NodeJS.ProcessEnv;
  args: string[];
  proxy?: { server: string; username?: string; password?: string };
} {
  const common = { headless: true, env: childEnv(), args: [...CHROMIUM_ARGS] };
  if (!proxy) return common;
  // Playwright takes credentials apart from the server address.
  const { protocol, host, username, password } = new URL(proxy);
  return {
    ...common,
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

    // Time may have passed waiting for the slot. Launch and load share it.
    const endAt = Math.min(Date.now() + opts.timeoutMs, opts.deadlineAt);
    const left = (): number => Math.max(1, endAt - Date.now());
    const browser = await chromium.launch({ ...chromiumLaunchOptions(opts.proxy), timeout: left() });
    // Reading the page has no timeout of its own; closing the browser ends it.
    const giveUp = setTimeout(() => void browser.close().catch(() => {}), left() + 5_000);
    try {
      const context = await browser.newContext({ userAgent: opts.userAgent });
      const page = await context.newPage();
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: left() });
      const status = response?.status() ?? 0;
      // A page may build a document far larger than the limit; ask for its size before pulling it out.
      const domChars = await page.evaluate(() => document.documentElement.outerHTML.length);
      if (domChars > opts.maxBytes) throw new BodyTooLarge('chrome', opts.maxBytes);
      const html = await page.content();
      const finalUrl = page.url();

      return await withBodyPath(async (bodyPath) => {
        await writeFile(bodyPath, html, 'utf8');
        const bytes = Buffer.byteLength(html, 'utf8');
        return { method: 'chrome', finalUrl, status, contentType: 'text/html', bodyPath, bytes };
      });
    } finally {
      clearTimeout(giveUp);
      await browser.close().catch(() => {});
    }
  }, opts.deadlineAt - Date.now() - CHROME_NEEDS_MS);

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
    deadlineAt: Date.now() + (options.deadlineMs ?? DEFAULT_DEADLINE_MS),
  };
  const method = options.method ?? 'auto';
  const rungs = options.rungs ?? RUNGS;
  const timeLeft = (): number => opts.deadlineAt - Date.now();

  const bodies: string[] = [];
  const attempt: Attempt = async (rung) => {
    const left = timeLeft();
    if (left <= 0) throw new Error(`${rung}: the time limit was reached`);
    const raw = await rungs[rung](url, { ...opts, timeoutMs: Math.min(opts.timeoutMs, left) });
    bodies.push(raw.bodyPath);
    const bytes = await sizeOf(raw.bodyPath);
    if (bytes > opts.maxBytes) throw new BodyTooLarge(rung, opts.maxBytes);
    return { ...raw, bytes };
  };

  const notes: string[] = [];
  try {
    let raw: RawFetch;
    if (method === 'auto') raw = await runLadder(attempt, notes, timeLeft);
    else if (method === 'scrapling') raw = await solve(attempt);
    else raw = await attempt(method);
    if (raw.method === 'scrapling') notes.push(SCRAPLING_WARNING);
    let result = await finalise(url, raw, notes);

    // Auto mode: if a page returned thin HTML (a client-rendered SPA), re-fetch
    // with headless Chrome to render it — provided no browser has rendered it.
    if (
      method === 'auto' &&
      result.kind === 'html' &&
      result.method !== 'chrome' &&
      result.method !== 'scrapling' &&
      result.content.trim().length < THIN_CONTENT_THRESHOLD
    ) {
      if (timeLeft() < CHROME_NEEDS_MS) {
        notes.push('Page looked client-rendered; headless Chrome skipped, too little time left.');
      } else try {
        const chromeRaw = await attempt('chrome');
        notes.push('Page looked client-rendered (thin content); re-fetched with headless Chrome.');
        const chromeResult = await finalise(url, chromeRaw, notes);
        if (chromeResult.content.trim().length > result.content.trim().length) {
          result = chromeResult;
        }
      } catch (error) {
        logger.warn('Headless Chrome failed', { message: (error as Error).message });
        // Browser errors carry local paths and the proxy address; only our own size error is passed on.
        notes.push(
          error instanceof BodyTooLarge
            ? `Could not render with headless Chrome: ${error.message}`
            : 'Could not render with headless Chrome.',
        );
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

/** A Scrapling fetch; a challenge page means it did not get through. */
async function solve(attempt: Attempt): Promise<RawFetch> {
  const solved = await attempt('scrapling');
  if (await isChallengePage(solved)) throw new Error('Scrapling was still served a challenge page');
  return solved;
}

async function runLadder(attempt: Attempt, notes: string[], timeLeft: () => number): Promise<RawFetch> {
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

  const blocked = `Primary fetch looked blocked (status ${raw.status}${challenge ? ', JS challenge detected' : ''})`;
  if (timeLeft() < SCRAPLING_NEEDS_MS) {
    notes.push(`${blocked}; Scrapling skipped, too little time left.`);
    return raw;
  }
  notes.push(`${blocked}; escalating to Scrapling`);
  try {
    return await solve(attempt);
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
