/**
 * Unpaywall OA resolver.
 *
 * Finds legitimate open-access copies of a paywalled DOI (author manuscripts,
 * repository deposits, publisher OA). Unpaywall requires a contact email, so
 * this is active only when RESEARCH_MCP_CONTACT is set; otherwise it returns
 * undefined and the caller falls back to OpenAlex's OA data.
 *
 * Note: OpenAlex already surfaces much OA via best_oa_location, so Unpaywall
 * is an enrichment/fallback, not the primary path.
 */

import { getJson } from './http.js';

export interface OaLocation {
  url: string;
  isPdf: boolean;
  hostType?: string;
  version?: string;
}

export interface OaResult {
  isOA: boolean;
  best?: OaLocation;
  locations: OaLocation[];
}

interface RawLocation {
  url?: string;
  url_for_pdf?: string | null;
  host_type?: string;
  version?: string;
}
interface RawUnpaywall {
  is_oa?: boolean;
  best_oa_location?: RawLocation | null;
  oa_locations?: RawLocation[];
}

function mapLocation(raw: RawLocation): OaLocation | undefined {
  const url = raw.url_for_pdf ?? raw.url;
  if (!url) return undefined;
  const loc: OaLocation = { url, isPdf: Boolean(raw.url_for_pdf) };
  if (raw.host_type) loc.hostType = raw.host_type;
  if (raw.version) loc.version = raw.version;
  return loc;
}

/** Whether Unpaywall is usable (a contact email is configured). */
export function isConfigured(): boolean {
  return Boolean(process.env['RESEARCH_MCP_CONTACT']);
}

/** Resolve open-access locations for a DOI, or undefined if not configured. */
export async function findOA(doi: string): Promise<OaResult | undefined> {
  const email = process.env['RESEARCH_MCP_CONTACT'];
  if (!email) return undefined;

  const clean = doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '');
  const url = `https://api.unpaywall.org/v2/${encodeURIComponent(clean)}?email=${encodeURIComponent(email)}`;
  const raw = await getJson<RawUnpaywall>(url);

  const locations = (raw.oa_locations ?? [])
    .map(mapLocation)
    .filter((l): l is OaLocation => l !== undefined);
  const best = raw.best_oa_location ? mapLocation(raw.best_oa_location) : undefined;

  const result: OaResult = { isOA: raw.is_oa ?? false, locations };
  if (best) result.best = best;
  return result;
}
