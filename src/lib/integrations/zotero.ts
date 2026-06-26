/**
 * Zotero local-library bridge.
 *
 * Talks to the Zotero desktop app's local API (http://localhost:23119/api),
 * available when Zotero 7+ is running with the local API enabled
 * (Settings → Advanced → "Allow other applications on this computer to
 * communicate with Zotero"). No key needed for the local user library.
 *
 * All calls degrade gracefully: if Zotero isn't running or reachable, callers
 * get an actionable message rather than a crash.
 */

const BASE = process.env['RESEARCH_MCP_ZOTERO_URL'] ?? 'http://localhost:23119/api';
const LIBRARY = process.env['RESEARCH_MCP_ZOTERO_LIBRARY'] ?? 'users/0';

export interface ZoteroCreator {
  firstName?: string;
  lastName?: string;
  name?: string;
  creatorType?: string;
}
export interface ZoteroItemData {
  key?: string;
  itemType?: string;
  title?: string;
  creators?: ZoteroCreator[];
  date?: string;
  DOI?: string;
  publicationTitle?: string;
  url?: string;
}
export interface ZoteroItem {
  key: string;
  data: ZoteroItemData;
}

class ZoteroUnavailableError extends Error {
  constructor(detail: string) {
    super(
      `Zotero local API not reachable (${detail}). Start the Zotero desktop app and enable the local API ` +
        '(Settings → Advanced → "Allow other applications on this computer to communicate with Zotero").',
    );
    this.name = 'ZoteroUnavailableError';
  }
}

async function zoteroFetch(path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(`${BASE}/${LIBRARY}/${path}`, init);
  } catch (error) {
    throw new ZoteroUnavailableError((error as Error).message);
  }
}

/** Whether the Zotero local API is up. */
export async function isAvailable(): Promise<boolean> {
  try {
    const res = await zoteroFetch('items?limit=1&format=json');
    return res.ok;
  } catch {
    return false;
  }
}

export async function searchItems(query: string, limit = 15): Promise<ZoteroItem[]> {
  const params = new URLSearchParams({ q: query, qmode: 'everything', limit: String(Math.min(Math.max(limit, 1), 50)), format: 'json' });
  const res = await zoteroFetch(`items?${params.toString()}`);
  if (!res.ok) throw new Error(`Zotero search failed (HTTP ${res.status})`);
  return (await res.json()) as ZoteroItem[];
}

/** Add a journal-article item; returns the new item key. */
export async function addItem(data: ZoteroItemData): Promise<string> {
  const res = await zoteroFetch('items', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([data]),
  });
  if (!res.ok) throw new Error(`Zotero write failed (HTTP ${res.status}). Local API writes require Zotero 7+.`);
  const body = (await res.json()) as { successful?: Record<string, { key?: string }>; failed?: Record<string, { message?: string }> };
  const firstSuccess = body.successful ? Object.values(body.successful)[0] : undefined;
  if (firstSuccess?.key) return firstSuccess.key;
  const firstFail = body.failed ? Object.values(body.failed)[0] : undefined;
  throw new Error(`Zotero rejected the item: ${firstFail?.message ?? 'unknown error'}`);
}
