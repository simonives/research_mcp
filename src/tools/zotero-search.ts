/**
 * Tool: zotero-search
 *
 * Searches the user's local Zotero library — "what do I already have on X?".
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { searchItems, type ZoteroItem } from '../lib/integrations/zotero.js';

const inputSchema = {
  query: z.string().min(1).describe('Search terms to match against the local Zotero library (titles, authors, everything).'),
  limit: z.number().int().min(1).max(50).default(15).describe('Maximum items to return (1-50).'),
};

function creatorNames(item: ZoteroItem): string {
  const creators = item.data.creators ?? [];
  const names = creators.map((c) => c.name ?? [c.firstName, c.lastName].filter(Boolean).join(' ')).filter(Boolean);
  if (!names.length) return 'Unknown';
  return names.slice(0, 3).join(', ') + (names.length > 3 ? ', et al.' : '');
}

export function registerZoteroSearchTool(server: McpServer): void {
  server.registerTool(
    'zotero-search',
    {
      title: 'Zotero Search',
      description:
        "Search the user's local Zotero library via the Zotero desktop app's local API. Answers \"what do I already have on X?\" before searching the wider literature. Returns matching items with title, authors, year, type, DOI, and Zotero key. Requires Zotero to be running with the local API enabled.",
      inputSchema,
      annotations: {
        title: 'Zotero Search',
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const items = await searchItems(args.query, args.limit);
        if (!items.length) {
          return { content: [{ type: 'text', text: `No items in your Zotero library match "${args.query}".` }] };
        }
        const body = items
          .map((it, i) => {
            const d = it.data;
            const year = d.date?.match(/\d{4}/)?.[0] ?? 'n.d.';
            return `${i + 1}. **${d.title ?? '(untitled)'}** — ${creatorNames(it)} (${year}) · ${d.itemType ?? 'item'}${d.DOI ? ` · DOI: ${d.DOI}` : ''} · key: ${it.key}`;
          })
          .join('\n');
        return { content: [{ type: 'text', text: `# Zotero library matches for "${args.query}"\n\n${body}` }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { isError: true, content: [{ type: 'text', text: message }] };
      }
    },
  );
}
