/**
 * Loads RESEARCH_MCP_* configuration from a `.env` file in the project root,
 * so secrets (e.g. RESEARCH_MCP_BRAVE_KEY) live alongside the server and stay
 * out of version control (.env is gitignored) instead of in the MCP client
 * config.
 *
 * Imported purely for its side effect, and it MUST be the first import in
 * index.ts so the values are present before any other module reads
 * process.env at load time. Existing environment variables take precedence —
 * shell / MCP-config env always wins over the file. The server profile reads no
 * file at all, and RESEARCH_MCP_PROFILE is never taken from one, so a missing
 * profile fails at startup.
 */

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function parseEnv(content: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key) out[key] = value;
  }
  return out;
}

function loadEnv(): void {
  // The network-hosted server takes its configuration from the environment only.
  if (process.env['RESEARCH_MCP_PROFILE'] === 'server') return;

  const here = dirname(fileURLToPath(import.meta.url));
  // here is <root>/dist/lib (built) or <root>/src/lib (tsx) → project root is two up.
  const candidates = [join(resolve(here, '..', '..'), '.env'), join(process.cwd(), '.env')];

  for (const path of candidates) {
    let content: string;
    try {
      content = readFileSync(path, 'utf8');
    } catch {
      continue; // file absent here; try the next candidate
    }
    for (const [key, value] of Object.entries(parseEnv(content))) {
      if (key === 'RESEARCH_MCP_PROFILE') continue;
      if (process.env[key] === undefined) process.env[key] = value;
    }
    return; // first file found wins
  }
}

loadEnv();
