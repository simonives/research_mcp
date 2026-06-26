/**
 * Shared HTTP helper for scholarly connectors.
 *
 * Scholarly indexes (OpenAlex, Crossref, …) are open JSON APIs that don't
 * block generic clients, so these calls use Node's native fetch directly
 * rather than the retrieval ladder. Responses are cached on disk to be a
 * polite API citizen and to keep repeat calls fast. Simple and synchronous —
 * no connection pooling (deferred per the project plan).
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { logger } from '../../logger.js';

const CACHE_BASE = process.env['RESEARCH_MCP_CACHE_DIR'] ?? join(tmpdir(), 'research-mcp');
const API_CACHE_DIR = join(CACHE_BASE, 'api');
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24h

/**
 * Optional contact for scholarly API "polite pools" (better rate limits).
 * Deferred by default (repo is private); set RESEARCH_MCP_CONTACT to enable.
 */
const CONTACT = process.env['RESEARCH_MCP_CONTACT'];

function userAgent(): string {
  const base = 'research-mcp/0.1';
  return CONTACT ? `${base} (mailto:${CONTACT})` : base;
}

function cachePath(url: string): string {
  const hash = createHash('sha256').update(url).digest('hex').slice(0, 32);
  return join(API_CACHE_DIR, `${hash}.json`);
}

async function readCache<T>(path: string, ttlMs: number): Promise<T | undefined> {
  try {
    const meta = await stat(path);
    if (Date.now() - meta.mtimeMs > ttlMs) return undefined;
    return JSON.parse(await readFile(path, 'utf8')) as T;
  } catch {
    return undefined;
  }
}

export interface GetJsonOptions {
  ttlMs?: number;
  /** Append a polite mailto param for APIs that support it (e.g. OpenAlex). */
  mailtoParam?: string;
}

/** GET a JSON endpoint, with on-disk caching and actionable errors. */
export async function getJson<T>(url: string, options: GetJsonOptions = {}): Promise<T> {
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;

  let finalUrl = url;
  if (options.mailtoParam && CONTACT) {
    const u = new URL(url);
    u.searchParams.set(options.mailtoParam, CONTACT);
    finalUrl = u.toString();
  }

  const path = cachePath(finalUrl);
  const cached = await readCache<T>(path, ttlMs);
  if (cached !== undefined) {
    logger.debug('http.getJson cache hit', { url: finalUrl });
    return cached;
  }

  logger.debug('http.getJson fetch', { url: finalUrl });
  let response: Response;
  try {
    response = await fetch(finalUrl, {
      headers: { Accept: 'application/json', 'User-Agent': userAgent() },
    });
  } catch (error) {
    throw new Error(`Network error contacting ${new URL(url).host}: ${(error as Error).message}`);
  }

  if (!response.ok) {
    if (response.status === 404) throw new Error(`Not found (404): ${url}`);
    if (response.status === 429) throw new Error(`Rate limited (429) by ${new URL(url).host}. Wait and retry, or set RESEARCH_MCP_CONTACT for the polite pool.`);
    throw new Error(`Request to ${new URL(url).host} failed with HTTP ${response.status}`);
  }

  const data = (await response.json()) as T;

  await mkdir(API_CACHE_DIR, { recursive: true });
  await writeFile(path, JSON.stringify(data), 'utf8');
  return data;
}
