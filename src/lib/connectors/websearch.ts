/**
 * General web search backend.
 *
 * Discovery across the open web for grey literature, press releases, analyst
 * commentary, and legal/regulatory sources — the things scholarly indexes
 * miss, and the lifeline for novel or fast-moving topics. Keyless by default
 * (DuckDuckGo HTML endpoint), retrieved server-side with a real browser
 * User-Agent so it mirrors the user's own access. Pair results with fetch-url
 * to retrieve and appraise-source to weigh them.
 *
 * Optional SearXNG backend: set RESEARCH_MCP_SEARCH_BACKEND=searxng and
 * RESEARCH_MCP_SEARXNG_URL to a SearXNG instance for a self-hosted index.
 */

import { JSDOM } from 'jsdom';
import { run } from '../shell.js';

const UA =
  process.env['RESEARCH_MCP_USER_AGENT'] ??
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export type Recency = 'any' | 'day' | 'week' | 'month' | 'year';

export interface WebResult {
  title: string;
  url: string;
  snippet: string;
}

export interface WebSearchOptions {
  limit?: number;
  site?: string;
  recency?: Recency;
}

const DF: Record<Recency, string> = { any: '', day: 'd', week: 'w', month: 'm', year: 'y' };

async function curlText(url: string): Promise<string> {
  const proxy = process.env['RESEARCH_MCP_PROXY'];
  const args = [
    '--silent',
    '--show-error',
    '--location',
    '--compressed',
    '--user-agent',
    UA,
    '--max-time',
    '20',
  ];
  if (proxy) args.push('--proxy', proxy, '--noproxy', '');
  args.push('--', url);
  const { stdout } = await run('curl', args, { allowNonZeroExit: true, timeoutMs: 25_000 });
  return stdout;
}

function decodeDuckLink(href: string): string {
  // DDG wraps results as //duckduckgo.com/l/?uddg=<encoded>&rut=...
  try {
    const u = new URL(href.startsWith('//') ? `https:${href}` : href);
    const uddg = u.searchParams.get('uddg');
    return uddg ?? href;
  } catch {
    return href;
  }
}

function parseDuckHtml(html: string, limit: number): WebResult[] {
  const doc = new JSDOM(html).window.document;
  const results: WebResult[] = [];
  for (const el of Array.from(doc.querySelectorAll('div.result, div.web-result'))) {
    const link = el.querySelector('a.result__a') as HTMLAnchorElement | null;
    if (!link) continue;
    const href = link.getAttribute('href') ?? '';
    const snippet = el.querySelector('.result__snippet')?.textContent?.trim() ?? '';
    const title = link.textContent?.trim() ?? '';
    if (!title || !href) continue;
    results.push({ title, url: decodeDuckLink(href), snippet });
    if (results.length >= limit) break;
  }
  return results;
}

async function searchDuckDuckGo(query: string, options: WebSearchOptions): Promise<WebResult[]> {
  const limit = Math.min(Math.max(options.limit ?? 8, 1), 20);
  const q = options.site ? `${query} site:${options.site}` : query;
  const recency = options.recency ?? 'any';

  const build = (host: string): string => {
    const url = new URL(`https://${host}/html/`);
    url.searchParams.set('q', q);
    url.searchParams.set('kl', 'wt-wt');
    if (DF[recency]) url.searchParams.set('df', DF[recency]);
    return url.toString();
  };

  let html = await curlText(build('html.duckduckgo.com'));
  let results = parseDuckHtml(html, limit);
  if (!results.length) {
    // Fallback to the lite mirror.
    html = await curlText(build('lite.duckduckgo.com'));
    results = parseDuckHtml(html, limit);
  }
  return results;
}

interface SearxResult {
  title?: string;
  url?: string;
  content?: string;
}
interface SearxResponse {
  results?: SearxResult[];
}

async function searchSearxng(query: string, options: WebSearchOptions): Promise<WebResult[]> {
  const base = process.env['RESEARCH_MCP_SEARXNG_URL'];
  if (!base) throw new Error('RESEARCH_MCP_SEARCH_BACKEND=searxng but RESEARCH_MCP_SEARXNG_URL is not set.');
  const limit = Math.min(Math.max(options.limit ?? 8, 1), 20);
  const q = options.site ? `${query} site:${options.site}` : query;
  const url = new URL(base.replace(/\/$/, '') + '/search');
  url.searchParams.set('q', q);
  url.searchParams.set('format', 'json');
  const text = await curlText(url.toString());
  const data = JSON.parse(text) as SearxResponse;
  return (data.results ?? [])
    .slice(0, limit)
    .map((r) => ({ title: r.title ?? '(untitled)', url: r.url ?? '', snippet: r.content ?? '' }))
    .filter((r) => r.url);
}

interface BraveResult {
  title?: string;
  url?: string;
  description?: string;
}
interface BraveResponse {
  web?: { results?: BraveResult[] };
}

async function searchBrave(query: string, options: WebSearchOptions): Promise<WebResult[]> {
  const key = process.env['RESEARCH_MCP_BRAVE_KEY'];
  if (!key) throw new Error('Brave backend selected but RESEARCH_MCP_BRAVE_KEY is not set.');
  const limit = Math.min(Math.max(options.limit ?? 8, 1), 20);
  const q = options.site ? `${query} site:${options.site}` : query;
  const url = new URL('https://api.search.brave.com/res/v1/web/search');
  url.searchParams.set('q', q);
  url.searchParams.set('count', String(limit));
  const res = await fetch(url.toString(), {
    headers: { Accept: 'application/json', 'X-Subscription-Token': key },
  });
  if (!res.ok) throw new Error(`Brave Search API failed (HTTP ${res.status}).`);
  const data = (await res.json()) as BraveResponse;
  return (data.web?.results ?? [])
    .slice(0, limit)
    .map((r) => ({ title: r.title ?? '(untitled)', url: r.url ?? '', snippet: r.description ?? '' }))
    .filter((r) => r.url);
}

/**
 * Resolve the active backend. Explicit env wins; otherwise prefer a configured
 * reliable backend (Brave key or SearXNG URL) over the best-effort scrape.
 */
function selectedBackend(): 'duckduckgo' | 'searxng' | 'brave' {
  const explicit = process.env['RESEARCH_MCP_SEARCH_BACKEND'];
  if (explicit === 'searxng' || explicit === 'brave' || explicit === 'duckduckgo') return explicit;
  if (process.env['RESEARCH_MCP_BRAVE_KEY']) return 'brave';
  if (process.env['RESEARCH_MCP_SEARXNG_URL']) return 'searxng';
  return 'duckduckgo';
}

export async function webSearch(query: string, options: WebSearchOptions = {}): Promise<WebResult[]> {
  switch (selectedBackend()) {
    case 'brave':
      return searchBrave(query, options);
    case 'searxng':
      return searchSearxng(query, options);
    default:
      return searchDuckDuckGo(query, options);
  }
}

/** Which backend is active, for diagnostics/messages. */
export function activeBackend(): string {
  return selectedBackend();
}
