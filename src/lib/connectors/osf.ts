/**
 * OSF preprints connector.
 *
 * Reaches preprint servers hosted on the Open Science Framework — notably
 * SocArXiv (social science) and PsyArXiv (psychology) — via the OSF API v2.
 * Free, no key. Search is title-based (OSF's preprint filter), so recall is
 * narrower than a full-text index; use it to complement OpenAlex/Crossref.
 */

import { getJson } from './http.js';
import type { Work } from './openalex.js';
import type { SearchOptions } from './openalex.js';

const BASE = 'https://api.osf.io/v2/preprints/';

/** Default OSF preprint providers to query. */
export const DEFAULT_OSF_PROVIDERS = ['socarxiv', 'psyarxiv'];

interface RawPreprint {
  id?: string;
  attributes?: { title?: string; date_published?: string; doi?: string | null };
  links?: { html?: string };
}
interface OsfResponse {
  data?: RawPreprint[];
}

function mapPreprint(raw: RawPreprint, provider: string): Work {
  const id = raw.id ?? '';
  const year = raw.attributes?.date_published?.slice(0, 4);
  const work: Work = {
    id: id ? `osf:${id}` : '(osf)',
    openAlexId: '',
    title: raw.attributes?.title?.replace(/\s+/g, ' ') ?? '(untitled)',
    authors: [],
    citedByCount: 0,
    isOpenAccess: true,
    venue: `${provider} (preprint)`,
    provider: 'osf',
  };
  if (year && !Number.isNaN(Number(year))) work.year = Number(year);
  if (raw.attributes?.doi) work.doi = raw.attributes.doi;
  if (id) work.oaUrl = `https://osf.io/${id}/download`;
  return work;
}

async function searchProvider(query: string, provider: string, perPage: number): Promise<Work[]> {
  const url = new URL(BASE);
  url.searchParams.set('filter[provider]', provider);
  url.searchParams.set('filter[title]', query);
  url.searchParams.set('page[size]', String(perPage));
  try {
    const data = await getJson<OsfResponse>(url.toString());
    return (data.data ?? []).map((p) => mapPreprint(p, provider));
  } catch {
    return []; // OSF is best-effort; don't fail the whole search.
  }
}

export async function search(
  query: string,
  options: SearchOptions = {},
  providers: string[] = DEFAULT_OSF_PROVIDERS,
): Promise<Work[]> {
  const perPage = Math.min(Math.max(options.perPage ?? 10, 1), 25);
  const batches = await Promise.all(providers.map((p) => searchProvider(query, p, perPage)));
  return batches.flat();
}
