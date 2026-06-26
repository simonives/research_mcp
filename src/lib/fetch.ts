/**
 * Retrieval ladder — server-side web access that mirrors the user.
 *
 * Strategy (progressive escalation; cheapest first):
 *   A. curl   — static pages, JSON APIs, most endpoints (default).
 *   B. wget   — fallback when curl hits a transport-level failure.
 *   C. chrome — headless Chrome via Playwright for JS-rendered or
 *               bot-protected pages. Optional dependency, lazy-loaded;
 *               only used when A/B are blocked and Playwright is installed.
 *
 * Because the server runs locally, every request originates from the user's
 * own machine (IP / VPN / network position) and carries a real browser
 * User-Agent, so it reproduces the access the user has themselves rather than
 * that of a blockable crawler.
 */

import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from './shell.js';
import { extractFromFile, normaliseContentType } from './extract.js';
import { logger } from '../logger.js';
import type { ContentKind, FetchResult, RawFetch, RetrievalMethod } from './types.js';

const DEFAULT_UA =
  process.env['RESEARCH_MCP_USER_AGENT'] ??
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_BYTES = 25 * 1024 * 1024;
/** Cap on extracted content returned to the model. */
export const CONTENT_CHAR_LIMIT = 50_000;
/** Below this many chars of extracted HTML, auto mode suspects a client-rendered SPA and tries Chrome. */
const THIN_CONTENT_THRESHOLD = 500;

export interface FetchOptions {
  timeoutMs?: number;
  userAgent?: string;
  /** Path to a Netscape-format cookie jar for session-gated content. */
  cookieFile?: string;
  /** Force a specific strategy; 'auto' runs the full ladder. */
  method?: 'auto' | 'curl' | 'wget' | 'chrome';
  maxBytes?: number;
}

const CACHE_DIR =
  process.env['RESEARCH_MCP_CACHE_DIR'] ?? join(tmpdir(), 'research-mcp', 'fetch');

async function ensureCacheDir(): Promise<void> {
  await mkdir(CACHE_DIR, { recursive: true });
}

function tmpBodyPath(): string {
  return join(CACHE_DIR, `body-${randomUUID()}`);
}

function assertSupportedScheme(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Invalid URL: ${url}`);
  }
  if (!['http:', 'https:', 'file:'].includes(parsed.protocol)) {
    throw new Error(`Unsupported URL scheme '${parsed.protocol}' (allowed: http, https, file)`);
  }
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

// --- Strategy A: curl --------------------------------------------------------

async function fetchWithCurl(url: string, opts: Required<FetchOptions>): Promise<RawFetch> {
  const bodyPath = tmpBodyPath();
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
  if (opts.cookieFile) args.push('--cookie', opts.cookieFile);
  args.push('--output', bodyPath);
  args.push('--write-out', '%{http_code}\n%{content_type}\n%{url_effective}');
  args.push('--', url);

  const { stdout } = await run('curl', args, {
    timeoutMs: opts.timeoutMs + 5_000,
    allowNonZeroExit: true,
  });

  const [codeStr = '0', contentTypeRaw = '', effectiveUrl = url] = stdout.split('\n');
  const status = Number.parseInt(codeStr, 10) || 0;
  if (status === 0) {
    throw new Error('curl produced no HTTP response (transport-level failure)');
  }

  const contentType = contentTypeRaw ? normaliseContentType(contentTypeRaw) : await sniffContentType(bodyPath);
  const bytes = (await stat(bodyPath)).size;
  return { method: 'curl', finalUrl: effectiveUrl || url, status, contentType, bodyPath, bytes };
}

// --- Strategy B: wget --------------------------------------------------------

async function fetchWithWget(url: string, opts: Required<FetchOptions>): Promise<RawFetch> {
  const bodyPath = tmpBodyPath();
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
  if (opts.cookieFile) args.push('--load-cookies', opts.cookieFile);
  args.push('--', url);

  await run('wget', args, { timeoutMs: opts.timeoutMs + 5_000, allowNonZeroExit: true });

  const bytes = (await stat(bodyPath)).size.valueOf();
  if (bytes === 0) {
    throw new Error('wget retrieved an empty body');
  }
  const contentType = await sniffContentType(bodyPath);
  return { method: 'wget', finalUrl: url, status: 0, contentType, bodyPath, bytes };
}

// --- Strategy C: headless Chrome (optional) ---------------------------------

async function fetchWithChrome(url: string, opts: Required<FetchOptions>): Promise<RawFetch> {
  let chromium: typeof import('playwright').chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    throw new Error(
      'Headless-browser retrieval needs Playwright. Install it with: npm install playwright (then npx playwright install chrome).',
    );
  }

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext({ userAgent: opts.userAgent });
    const page = await context.newPage();
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: opts.timeoutMs });
    const status = response?.status() ?? 0;
    const html = await page.content();
    const finalUrl = page.url();

    const bodyPath = tmpBodyPath();
    const fh = await open(bodyPath, 'w');
    await fh.writeFile(html, 'utf8');
    await fh.close();
    const bytes = Buffer.byteLength(html, 'utf8');

    return { method: 'chrome', finalUrl, status, contentType: 'text/html', bodyPath, bytes };
  } finally {
    await browser.close();
  }
}

// --- Orchestration -----------------------------------------------------------

async function persistBinary(raw: RawFetch, url: string): Promise<string> {
  const ext = raw.contentType === 'application/pdf' ? '.pdf' : '.bin';
  const safeHost = (() => {
    try {
      return new URL(url).hostname.replace(/[^a-z0-9.-]/gi, '_');
    } catch {
      return 'download';
    }
  })();
  const dest = join(CACHE_DIR, `${safeHost}-${randomUUID()}${ext}`);
  await rename(raw.bodyPath, dest);
  return dest;
}

export async function fetchUrl(url: string, options: FetchOptions = {}): Promise<FetchResult> {
  assertSupportedScheme(url);
  await ensureCacheDir();

  const opts: Required<FetchOptions> = {
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    userAgent: options.userAgent ?? DEFAULT_UA,
    cookieFile: options.cookieFile ?? '',
    method: options.method ?? 'auto',
    maxBytes: options.maxBytes ?? DEFAULT_MAX_BYTES,
  };

  const notes: string[] = [];
  let raw: RawFetch;

  if (opts.method === 'curl' || opts.method === 'wget' || opts.method === 'chrome') {
    raw = await runSingle(opts.method, url, opts);
  } else {
    raw = await runLadder(url, opts, notes);
  }

  let result = await finalise(url, raw, opts, notes);

  // Auto mode: if a page returned thin HTML (a client-rendered SPA), re-fetch
  // with headless Chrome to render it — provided Chrome wasn't already used.
  if (
    opts.method === 'auto' &&
    result.kind === 'html' &&
    result.method !== 'chrome' &&
    result.content.trim().length < THIN_CONTENT_THRESHOLD
  ) {
    try {
      const chromeRaw = await fetchWithChrome(url, opts);
      notes.push('Page looked client-rendered (thin content); re-fetched with headless Chrome.');
      const chromeResult = await finalise(url, chromeRaw, opts, notes);
      if (chromeResult.content.trim().length > result.content.trim().length) {
        result = chromeResult;
      }
    } catch (error) {
      notes.push(`Could not render with headless Chrome: ${(error as Error).message}`);
    }
  }

  return result;
}

async function runSingle(
  method: RetrievalMethod,
  url: string,
  opts: Required<FetchOptions>,
): Promise<RawFetch> {
  if (method === 'curl') return fetchWithCurl(url, opts);
  if (method === 'wget') return fetchWithWget(url, opts);
  return fetchWithChrome(url, opts);
}

async function runLadder(
  url: string,
  opts: Required<FetchOptions>,
  notes: string[],
): Promise<RawFetch> {
  let raw: RawFetch;

  // A. curl
  try {
    raw = await fetchWithCurl(url, opts);
  } catch (curlErr) {
    notes.push(`curl failed (${(curlErr as Error).message}); falling back to wget`);
    raw = await fetchWithWget(url, opts).catch((wgetErr: unknown) => {
      throw new Error(
        `Both curl and wget failed. curl: ${(curlErr as Error).message}; wget: ${(wgetErr as Error).message}`,
      );
    });
    return raw;
  }

  // Escalate to headless Chrome when blocked or served a JS challenge.
  const blockedStatus = raw.status === 403 || raw.status === 429 || raw.status === 503;
  let challenge = false;
  if (raw.contentType === 'text/html') {
    const sample = await readFile(raw.bodyPath, 'utf8').then((t) => t.slice(0, 4000)).catch(() => '');
    challenge = looksLikeBotChallenge(sample);
  }

  if (blockedStatus || challenge) {
    notes.push(
      `Primary fetch looked blocked (status ${raw.status}${challenge ? ', JS challenge detected' : ''}); escalating to headless Chrome`,
    );
    try {
      raw = await fetchWithChrome(url, opts);
    } catch (chromeErr) {
      notes.push(`Headless Chrome unavailable: ${(chromeErr as Error).message}`);
    }
  }

  return raw;
}

async function finalise(
  url: string,
  raw: RawFetch,
  _opts: Required<FetchOptions>,
  notes: string[],
): Promise<FetchResult> {
  logger.debug('fetch.finalise', { method: raw.method, status: raw.status, contentType: raw.contentType, bytes: raw.bytes });

  const extracted = await extractFromFile(raw.bodyPath, raw.contentType, raw.finalUrl);

  // Binary / PDF: persist and report the path rather than dumping bytes.
  if (!extracted) {
    const savedPath = await persistBinary(raw, url);
    const kind: ContentKind = raw.contentType === 'application/pdf' ? 'pdf' : 'binary';
    const note =
      kind === 'pdf'
        ? `Saved PDF to ${savedPath}. In-process PDF text extraction arrives with the Phase 2 'extract-from-pdf' tool.`
        : `Saved binary payload (${raw.contentType}) to ${savedPath}.`;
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
