/**
 * Tools: vault-search, vault-read, vault-write-note
 *
 * Read and write an Obsidian Markdown vault. Inert until a vault path is set
 * via RESEARCH_MCP_OBSIDIAN_VAULT — the tools then let research_mcp store lit
 * notes, evidence tables, and linked references where the user keeps them.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { readNote, searchVault, vaultRoot, writeNote } from '../lib/integrations/obsidian.js';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function registerVaultSearchTool(server: McpServer): void {
  server.registerTool(
    'vault-search',
    {
      title: 'Vault Search',
      description:
        'Search the configured Obsidian vault (Markdown notes) for a term and return matching files with line numbers and snippets. Use to find existing notes, lit reviews, or evidence tables before creating new ones. Requires RESEARCH_MCP_OBSIDIAN_VAULT to be set.',
      inputSchema: {
        query: z.string().min(1).describe('Text to search for across the vault.'),
        limit: z.number().int().min(1).max(50).default(20).describe('Maximum matches to return.'),
      },
      annotations: { title: 'Vault Search', readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      try {
        const matches = await searchVault(args.query, args.limit);
        if (!matches.length) return { content: [{ type: 'text', text: `No vault notes match "${args.query}".` }] };
        const body = matches.map((m) => `- **${m.file}**:${m.line} — ${m.text}`).join('\n');
        return { content: [{ type: 'text', text: `# Vault matches for "${args.query}"\n\n${body}` }] };
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: errorText(error) }] };
      }
    },
  );
}

export function registerVaultReadTool(server: McpServer): void {
  server.registerTool(
    'vault-read',
    {
      title: 'Vault Read',
      description:
        'Read a Markdown note from the configured Obsidian vault by its vault-relative path. Requires RESEARCH_MCP_OBSIDIAN_VAULT.',
      inputSchema: {
        path: z.string().min(1).describe('Vault-relative path to the note (e.g. "research/burnout-review.md").'),
      },
      annotations: { title: 'Vault Read', readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      try {
        const content = await readNote(args.path);
        return { content: [{ type: 'text', text: content }] };
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: errorText(error) }] };
      }
    },
  );
}

export function registerVaultWriteNoteTool(server: McpServer): void {
  server.registerTool(
    'vault-write-note',
    {
      title: 'Vault Write Note',
      description:
        'Write a Markdown note into the configured Obsidian vault — e.g. a literature note, evidence table, or research summary. Modes: create (fail if exists), overwrite, or append. Paths are confined to the vault. Requires RESEARCH_MCP_OBSIDIAN_VAULT.',
      inputSchema: {
        path: z.string().min(1).describe('Vault-relative path for the note; ".md" is added if omitted.'),
        content: z.string().min(1).describe('Markdown content to write.'),
        mode: z
          .enum(['create', 'overwrite', 'append'])
          .default('create')
          .describe('create = fail if it exists; overwrite = replace; append = add to the end.'),
      },
      annotations: { title: 'Vault Write Note', readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (args) => {
      try {
        const written = await writeNote(args.path, args.content, args.mode);
        return { content: [{ type: 'text', text: `Wrote note (${args.mode}): ${written}` }] };
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: errorText(error) }] };
      }
    },
  );
}

/** Whether the Obsidian vault is configured (for diagnostics). */
export function vaultConfigured(): boolean {
  return Boolean(vaultRoot());
}
