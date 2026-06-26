/**
 * Obsidian vault integration.
 *
 * An Obsidian vault is just a folder of Markdown files, so this reads and
 * writes that folder directly. It is INERT until a vault path is configured
 * via RESEARCH_MCP_OBSIDIAN_VAULT — calling a vault tool without it returns an
 * actionable message (the user revisits Obsidian later; nothing is mandatory).
 *
 * Path safety: every resolved path is confined to the vault root; traversal
 * outside it is refused.
 */

import { mkdir, readFile, readdir, writeFile, appendFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';

export function vaultRoot(): string | undefined {
  return process.env['RESEARCH_MCP_OBSIDIAN_VAULT'];
}

export class VaultNotConfiguredError extends Error {
  constructor() {
    super('No Obsidian vault configured. Set RESEARCH_MCP_OBSIDIAN_VAULT to your vault folder to enable vault tools.');
    this.name = 'VaultNotConfiguredError';
  }
}

function requireVault(): string {
  const root = vaultRoot();
  if (!root) throw new VaultNotConfiguredError();
  return resolve(root);
}

/** Resolve a vault-relative path, refusing anything that escapes the vault. */
function resolveInVault(relativePath: string): string {
  const root = requireVault();
  const target = resolve(root, relativePath);
  if (target !== root && !target.startsWith(root + sep)) {
    throw new Error(`Refusing to access a path outside the vault: ${relativePath}`);
  }
  return target;
}

export interface VaultMatch {
  file: string;
  line: number;
  text: string;
}

const IGNORED_DIRS = new Set(['.obsidian', '.git', '.trash', 'node_modules']);

async function* walkMarkdown(dir: string): AsyncGenerator<string> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      yield* walkMarkdown(join(dir, entry.name));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      yield join(dir, entry.name);
    }
  }
}

/** Full-text search across the vault's Markdown notes, in pure Node. */
export async function searchVault(query: string, maxResults = 20): Promise<VaultMatch[]> {
  const root = requireVault();
  const needle = query.toLowerCase();
  const matches: VaultMatch[] = [];

  for await (const filePath of walkMarkdown(root)) {
    let contents: string;
    try {
      contents = await readFile(filePath, 'utf8');
    } catch {
      continue;
    }
    const lines = contents.split('\n');
    let perFile = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? '';
      if (line.toLowerCase().includes(needle)) {
        matches.push({ file: relative(root, filePath), line: i + 1, text: line.trim() });
        if (++perFile >= 2) break; // cap snippets per file
      }
    }
    if (matches.length >= maxResults) break;
  }
  return matches.slice(0, maxResults);
}

export async function readNote(relativePath: string): Promise<string> {
  const path = resolveInVault(relativePath);
  return readFile(path, 'utf8');
}

export type WriteMode = 'create' | 'overwrite' | 'append';

export async function writeNote(relativePath: string, content: string, mode: WriteMode): Promise<string> {
  const rel = relativePath.endsWith('.md') ? relativePath : `${relativePath}.md`;
  const path = resolveInVault(rel);
  await mkdir(dirname(path), { recursive: true });

  if (mode === 'append') {
    await appendFile(path, (content.startsWith('\n') ? '' : '\n') + content, 'utf8');
  } else if (mode === 'create') {
    try {
      await writeFile(path, content, { encoding: 'utf8', flag: 'wx' });
    } catch {
      throw new Error(`Note already exists: ${rel}. Use mode "append" or "overwrite".`);
    }
  } else {
    await writeFile(path, content, 'utf8');
  }
  return path;
}

export { join as joinVaultPath };
