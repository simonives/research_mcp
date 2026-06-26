/**
 * arXiv connector.
 *
 * The arXiv API (http://export.arxiv.org/api/query) returns Atom XML. Strong
 * for physics, CS/AI, maths, quantitative biology/finance, statistics, and
 * economics preprints. Free, no key. All results are open access.
 */

import { JSDOM } from 'jsdom';
import type { Work } from './openalex.js';
import type { SearchOptions } from './openalex.js';

const BASE = 'http://export.arxiv.org/api/query';
const UA =
  process.env['RESEARCH_MCP_USER_AGENT'] ?? 'research-mcp/0.1';

const domParser = new JSDOM().window.DOMParser;

function text(el: Element, tag: string): string | undefined {
  return el.getElementsByTagName(tag)[0]?.textContent?.trim();
}

function mapEntry(entry: Element): Work {
  const absUrl = text(entry, 'id') ?? '';
  const arxivId = absUrl.replace('http://arxiv.org/abs/', '').replace('https://arxiv.org/abs/', '');
  const authors = Array.from(entry.getElementsByTagName('author'))
    .map((a) => a.getElementsByTagName('name')[0]?.textContent?.trim())
    .filter((n): n is string => Boolean(n));
  const published = text(entry, 'published');
  const year = published ? Number(published.slice(0, 4)) : undefined;

  let pdfUrl: string | undefined;
  for (const link of Array.from(entry.getElementsByTagName('link'))) {
    if (link.getAttribute('title') === 'pdf') pdfUrl = link.getAttribute('href') ?? undefined;
  }

  const work: Work = {
    id: arxivId ? `arXiv:${arxivId}` : '(arxiv)',
    openAlexId: '',
    title: text(entry, 'title')?.replace(/\s+/g, ' ') ?? '(untitled)',
    authors,
    citedByCount: 0,
    isOpenAccess: true,
    venue: 'arXiv (preprint)',
    provider: 'arxiv',
  };
  if (year !== undefined && !Number.isNaN(year)) work.year = year;
  const doi = text(entry, 'arxiv:doi');
  if (doi) work.doi = doi;
  if (pdfUrl) work.oaUrl = pdfUrl;
  return work;
}

export async function search(query: string, options: SearchOptions = {}): Promise<Work[]> {
  const max = Math.min(Math.max(options.perPage ?? 10, 1), 50);
  const url = new URL(BASE);
  url.searchParams.set('search_query', `all:${query}`);
  url.searchParams.set('start', '0');
  url.searchParams.set('max_results', String(max));
  url.searchParams.set('sortBy', 'relevance');

  const res = await fetch(url.toString(), { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`arXiv API failed (HTTP ${res.status}).`);
  const xml = await res.text();

  const doc = new domParser().parseFromString(xml, 'text/xml');
  let works = Array.from(doc.getElementsByTagName('entry')).map(mapEntry);
  if (options.fromYear) works = works.filter((w) => w.year === undefined || w.year >= options.fromYear!);
  if (options.toYear) works = works.filter((w) => w.year === undefined || w.year <= options.toYear!);
  return works;
}
