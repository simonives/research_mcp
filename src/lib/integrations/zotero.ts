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

import { randomUUID } from 'node:crypto';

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

/**
 * Save an item to the Zotero library via the connector API. The read-only
 * local API (/api) does not support writes, so we use /connector/saveItems —
 * the same endpoint the browser connector uses. The item is saved to the
 * currently selected library/collection in the Zotero app.
 */
export async function addItem(data: ZoteroItemData): Promise<void> {
  const origin = new URL(BASE).origin;
  let res: Response;
  try {
    res = await fetch(`${origin}/connector/saveItems`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Zotero-Connector-API-Version': '3.0',
        'User-Agent': 'research-mcp/0.1',
      },
      body: JSON.stringify({ sessionID: randomUUID(), items: [data] }),
    });
  } catch (error) {
    throw new ZoteroUnavailableError((error as Error).message);
  }
  // The connector returns 201 Created on success.
  if (res.status !== 201 && !res.ok) {
    throw new Error(`Zotero save failed (HTTP ${res.status}). Ensure a library or collection is selected in the Zotero app.`);
  }
}
