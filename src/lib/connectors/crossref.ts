/**
 * Crossref connector.
 *
 * Crossref (https://api.crossref.org) indexes ~150M DOIs across journals,
 * books, conference proceedings, preprints (posted-content), and reports —
 * strong for grey literature and very current items. Free, no key.
 */

import { getJson } from './http.js';
import type { Work } from './openalex.js';
import type { SearchOptions } from './openalex.js';

const BASE = 'https://api.crossref.org/works';
const SELECT = ['DOI', 'title', 'author', 'issued', 'container-title', 'is-referenced-by-count', 'type', 'URL'].join(',');

interface RawAuthor {
  given?: string;
  family?: string;
  name?: string;
}
interface RawItem {
  DOI?: string;
  title?: string[];
  author?: RawAuthor[];
  issued?: { 'date-parts'?: number[][] };
  'container-title'?: string[];
  'is-referenced-by-count'?: number;
  type?: string;
  URL?: string;
}
interface CrossrefResponse {
  message?: { items?: RawItem[] };
}

function mapItem(item: RawItem): Work {
  const authors = (item.author ?? [])
    .map((a) => a.name ?? [a.given, a.family].filter(Boolean).join(' '))
    .filter((n): n is string => Boolean(n));
  const year = item.issued?.['date-parts']?.[0]?.[0];
  const work: Work = {
    id: item.DOI ?? '(no-doi)',
    openAlexId: '',
    title: item.title?.[0] ?? '(untitled)',
    authors,
    citedByCount: item['is-referenced-by-count'] ?? 0,
    isOpenAccess: false,
    provider: 'crossref',
  };
  if (item.DOI) work.doi = item.DOI;
  if (year !== undefined) work.year = year;
  if (item.type) work.type = item.type;
  const venue = item['container-title']?.[0];
  if (venue) work.venue = venue;
  return work;
}

export async function search(query: string, options: SearchOptions = {}): Promise<Work[]> {
  const rows = Math.min(Math.max(options.perPage ?? 10, 1), 50);
  const url = new URL(BASE);
  url.searchParams.set('query', query);
  url.searchParams.set('rows', String(rows));
  url.searchParams.set('select', SELECT);
  url.searchParams.set('sort', 'relevance');

  const filters: string[] = [];
  if (options.fromYear) filters.push(`from-pub-date:${options.fromYear}-01-01`);
  if (options.toYear) filters.push(`until-pub-date:${options.toYear}-12-31`);
  if (options.type) filters.push(`type:${options.type}`);
  if (filters.length) url.searchParams.set('filter', filters.join(','));

  const data = await getJson<CrossrefResponse>(url.toString(), { mailtoParam: 'mailto' });
  return (data.message?.items ?? []).map(mapItem);
}
