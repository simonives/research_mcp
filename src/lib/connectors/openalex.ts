/**
 * OpenAlex connector.
 *
 * OpenAlex (https://openalex.org) is the primary scholarly index: free, no
 * key, generous limits, and broad coverage. We request only the fields we
 * need via `select` to keep responses small.
 */

import { getJson } from './http.js';

const BASE = 'https://api.openalex.org';

const WORK_FIELDS = [
  'id',
  'doi',
  'title',
  'display_name',
  'publication_year',
  'type',
  'cited_by_count',
  'authorships',
  'primary_location',
  'best_oa_location',
  'open_access',
  'abstract_inverted_index',
].join(',');

/** A concise, flattened scholarly work — the common shape across providers. */
export interface Work {
  id: string;
  openAlexId: string;
  doi?: string;
  title: string;
  year?: number;
  type?: string;
  venue?: string;
  authors: string[];
  citedByCount: number;
  isOpenAccess: boolean;
  oaUrl?: string;
  /** Which provider returned this work (openalex, crossref, arxiv, osf). */
  provider?: string;
}

export interface SearchOptions {
  fromYear?: number;
  toYear?: number;
  openAccessOnly?: boolean;
  type?: string;
  perPage?: number;
  page?: number;
}

interface RawAuthorship {
  author?: { display_name?: string };
}
interface RawWork {
  id?: string;
  doi?: string | null;
  title?: string | null;
  display_name?: string | null;
  publication_year?: number;
  type?: string;
  cited_by_count?: number;
  authorships?: RawAuthorship[];
  primary_location?: { source?: { display_name?: string }; pdf_url?: string | null } | null;
  best_oa_location?: { pdf_url?: string | null; landing_page_url?: string | null } | null;
  open_access?: { is_oa?: boolean; oa_url?: string | null };
}
interface WorksResponse {
  meta?: { count?: number };
  results?: RawWork[];
}

function shortId(openAlexId: string | undefined): string {
  if (!openAlexId) return '';
  return openAlexId.replace('https://openalex.org/', '');
}

export function mapWork(raw: RawWork): Work {
  const authors = (raw.authorships ?? [])
    .map((a) => a.author?.display_name)
    .filter((n): n is string => Boolean(n));

  const work: Work = {
    id: shortId(raw.id),
    openAlexId: raw.id ?? '',
    title: raw.title ?? raw.display_name ?? '(untitled)',
    authors,
    citedByCount: raw.cited_by_count ?? 0,
    isOpenAccess: raw.open_access?.is_oa ?? false,
    provider: 'openalex',
  };
  if (raw.type !== undefined) work.type = raw.type;
  if (raw.publication_year !== undefined) work.year = raw.publication_year;
  if (raw.doi) work.doi = raw.doi.replace('https://doi.org/', '');
  const venue = raw.primary_location?.source?.display_name;
  if (venue) work.venue = venue;
  // Prefer a direct PDF (often on a CDN, no bot wall) over the DOI/landing page.
  const oaUrl =
    raw.best_oa_location?.pdf_url ??
    raw.primary_location?.pdf_url ??
    raw.best_oa_location?.landing_page_url ??
    raw.open_access?.oa_url ??
    undefined;
  if (oaUrl) work.oaUrl = oaUrl;
  return work;
}

export interface SearchResult {
  total: number;
  page: number;
  perPage: number;
  works: Work[];
}

export async function searchWorks(query: string, options: SearchOptions = {}): Promise<SearchResult> {
  const perPage = Math.min(Math.max(options.perPage ?? 10, 1), 50);
  const page = Math.max(options.page ?? 1, 1);

  const filters: string[] = [];
  if (options.fromYear) filters.push(`from_publication_date:${options.fromYear}-01-01`);
  if (options.toYear) filters.push(`to_publication_date:${options.toYear}-12-31`);
  if (options.openAccessOnly) filters.push('is_oa:true');
  if (options.type) filters.push(`type:${options.type}`);

  const url = new URL(`${BASE}/works`);
  url.searchParams.set('search', query);
  if (filters.length) url.searchParams.set('filter', filters.join(','));
  url.searchParams.set('select', WORK_FIELDS);
  url.searchParams.set('per-page', String(perPage));
  url.searchParams.set('page', String(page));
  url.searchParams.set('sort', 'relevance_score:desc');

  const data = await getJson<WorksResponse>(url.toString(), { mailtoParam: 'mailto' });
  return {
    total: data.meta?.count ?? 0,
    page,
    perPage,
    works: (data.results ?? []).map(mapWork),
  };
}

/** Works that cite the given work (forward citations), most-cited first. */
export async function getCitingWorks(workShortId: string, perPage = 10): Promise<SearchResult> {
  const pp = Math.min(Math.max(perPage, 1), 50);
  const url = new URL(`${BASE}/works`);
  url.searchParams.set('filter', `cites:${workShortId}`);
  url.searchParams.set('select', WORK_FIELDS);
  url.searchParams.set('per-page', String(pp));
  url.searchParams.set('sort', 'cited_by_count:desc');
  const data = await getJson<WorksResponse>(url.toString(), { mailtoParam: 'mailto' });
  return { total: data.meta?.count ?? 0, page: 1, perPage: pp, works: (data.results ?? []).map(mapWork) };
}

interface ReferencesResponse {
  referenced_works?: string[];
}

/** Works the given work cites (backward citations), resolved to metadata. */
export async function getReferencedWorks(workShortId: string, limit = 10): Promise<Work[]> {
  const lim = Math.min(Math.max(limit, 1), 25);
  const raw = await getJson<ReferencesResponse>(
    `${BASE}/works/${workShortId}?select=referenced_works`,
    { mailtoParam: 'mailto' },
  );
  const ids = (raw.referenced_works ?? []).slice(0, lim).map(shortId);
  if (!ids.length) return [];
  const url = new URL(`${BASE}/works`);
  url.searchParams.set('filter', `openalex_id:${ids.join('|')}`);
  url.searchParams.set('select', WORK_FIELDS);
  url.searchParams.set('per-page', String(ids.length));
  url.searchParams.set('sort', 'cited_by_count:desc');
  const data = await getJson<WorksResponse>(url.toString(), { mailtoParam: 'mailto' });
  return (data.results ?? []).map(mapWork);
}

/** A flattened OpenAlex author. */
export interface Author {
  id: string;
  name: string;
  orcid?: string;
  worksCount: number;
  citedByCount: number;
  hIndex?: number;
  affiliation?: string;
}

interface RawAuthor {
  id?: string;
  display_name?: string;
  orcid?: string | null;
  works_count?: number;
  cited_by_count?: number;
  summary_stats?: { h_index?: number };
  last_known_institutions?: { display_name?: string }[];
  affiliations?: { institution?: { display_name?: string } }[];
}
interface AuthorsResponse {
  results?: RawAuthor[];
}

function mapAuthor(raw: RawAuthor): Author {
  const author: Author = {
    id: shortId(raw.id),
    name: raw.display_name ?? '(unknown)',
    worksCount: raw.works_count ?? 0,
    citedByCount: raw.cited_by_count ?? 0,
  };
  if (raw.orcid) author.orcid = raw.orcid.replace('https://orcid.org/', '');
  if (raw.summary_stats?.h_index !== undefined) author.hIndex = raw.summary_stats.h_index;
  const aff = raw.last_known_institutions?.[0]?.display_name ?? raw.affiliations?.[0]?.institution?.display_name;
  if (aff) author.affiliation = aff;
  return author;
}

/** Find the best-matching author for a name or ORCID. */
export async function searchAuthor(name: string): Promise<Author | undefined> {
  const url = new URL(`${BASE}/authors`);
  url.searchParams.set('search', name);
  url.searchParams.set('per-page', '1');
  const data = await getJson<AuthorsResponse>(url.toString(), { mailtoParam: 'mailto' });
  const first = data.results?.[0];
  return first ? mapAuthor(first) : undefined;
}

/** An author's works, most-cited first. */
export async function getAuthorWorks(authorShortId: string, perPage = 10): Promise<SearchResult> {
  const pp = Math.min(Math.max(perPage, 1), 50);
  const url = new URL(`${BASE}/works`);
  url.searchParams.set('filter', `author.id:${authorShortId}`);
  url.searchParams.set('select', WORK_FIELDS);
  url.searchParams.set('per-page', String(pp));
  url.searchParams.set('sort', 'cited_by_count:desc');
  const data = await getJson<WorksResponse>(url.toString(), { mailtoParam: 'mailto' });
  return { total: data.meta?.count ?? 0, page: 1, perPage: pp, works: (data.results ?? []).map(mapWork) };
}

/** Fetch a single work by OpenAlex ID, DOI, or full URL. */
export async function getWork(id: string): Promise<Work> {
  const ident = id.startsWith('http') ? id : id.includes('/') ? `https://doi.org/${id}` : id;
  const path = ident.startsWith('https://openalex.org/')
    ? ident.replace('https://openalex.org/', '')
    : ident.startsWith('https://doi.org/')
      ? `doi:${ident.replace('https://doi.org/', '')}`
      : ident.match(/^10\./)
        ? `doi:${ident}`
        : ident;
  const url = `${BASE}/works/${encodeURIComponent(path)}?select=${WORK_FIELDS}`;
  const raw = await getJson<RawWork>(url, { mailtoParam: 'mailto' });
  return mapWork(raw);
}
