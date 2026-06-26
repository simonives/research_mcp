/**
 * Citation formatting via DOI content negotiation.
 *
 * doi.org content negotiation returns publisher-grade citation metadata in
 * BibTeX, RIS, or CSL-JSON directly — the canonical way to produce a clean
 * bibliography. For works without a DOI we fall back to building a minimal
 * BibTeX entry from OpenAlex metadata.
 */

import type { Work } from './openalex.js';

export type CiteFormat = 'bibtex' | 'ris' | 'csl-json';

const ACCEPT: Record<CiteFormat, string> = {
  bibtex: 'application/x-bibtex',
  ris: 'application/x-research-info-systems',
  'csl-json': 'application/vnd.citationstyles.csl+json',
};

export async function formatByDoi(doi: string, format: CiteFormat): Promise<string> {
  const url = `https://doi.org/${doi}`;
  const res = await fetch(url, {
    headers: { Accept: ACCEPT[format], 'User-Agent': 'research-mcp/0.1' },
    redirect: 'follow',
  });
  if (!res.ok) {
    throw new Error(`DOI content negotiation failed (HTTP ${res.status}) for ${doi}`);
  }
  return (await res.text()).trim();
}

function citeKey(work: Work): string {
  const firstAuthor = work.authors[0]?.split(/\s+/).pop()?.toLowerCase().replace(/[^a-z]/g, '') ?? 'anon';
  return `${firstAuthor}${work.year ?? ''}`;
}

/** Minimal BibTeX from OpenAlex metadata, for works lacking a DOI. */
export function fallbackBibtex(work: Work): string {
  const fields: string[] = [`  title = {${work.title}}`];
  if (work.authors.length) fields.push(`  author = {${work.authors.join(' and ')}}`);
  if (work.year !== undefined) fields.push(`  year = {${work.year}}`);
  if (work.venue) fields.push(`  journal = {${work.venue}}`);
  fields.push(`  note = {OpenAlex: ${work.id}}`);
  return `@misc{${citeKey(work)},\n${fields.join(',\n')}\n}`;
}
