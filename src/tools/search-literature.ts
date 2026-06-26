/**
 * Tool: search-literature
 *
 * Searches the scholarly literature via OpenAlex (free, keyless, broad
 * coverage). Returns concise, ranked results with the identifiers needed to
 * appraise, cite, or retrieve full text downstream.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { searchWorks, type Work } from '../lib/connectors/openalex.js';

const inputSchema = {
  query: z
    .string()
    .min(2)
    .describe('Search terms. Natural-language queries work well (e.g. "four-day week burnout knowledge workers").'),
  from_year: z.number().int().min(1800).max(2100).optional().describe('Earliest publication year (inclusive).'),
  to_year: z.number().int().min(1800).max(2100).optional().describe('Latest publication year (inclusive).'),
  open_access_only: z.boolean().default(false).describe('Restrict to open-access works (retrievable full text).'),
  type: z
    .string()
    .optional()
    .describe('Restrict to an OpenAlex work type (e.g. "article", "review", "book-chapter").'),
  limit: z.number().int().min(1).max(50).default(10).describe('Number of results to return (1-50).'),
  page: z.number().int().min(1).default(1).describe('Result page, for pagination.'),
};

function formatWork(w: Work, index: number): string {
  const authorStr = w.authors.length
    ? w.authors.slice(0, 3).join(', ') + (w.authors.length > 3 ? ', et al.' : '')
    : 'Unknown authors';
  const bits = [
    `**${index}. ${w.title}**`,
    `${authorStr}${w.year ? ` (${w.year})` : ''}${w.venue ? ` — *${w.venue}*` : ''}`,
    `Cited by ${w.citedByCount}${w.isOpenAccess ? ' · 🔓 Open Access' : ''}${w.type ? ` · ${w.type}` : ''}`,
    `${w.doi ? `DOI: ${w.doi} · ` : ''}OpenAlex: ${w.id}${w.oaUrl ? ` · Full text: ${w.oaUrl}` : ''}`,
  ];
  return bits.join('\n');
}

export function registerSearchLiteratureTool(server: McpServer): void {
  server.registerTool(
    'search-literature',
    {
      title: 'Search Literature',
      description:
        'Search the scholarly literature via OpenAlex (free, no key, ~250M works). Returns ranked results with title, authors, year, venue, citation count, open-access status, DOI, and OpenAlex ID. Supports year and open-access filters and pagination. Use to find evidence, then pass results to appraise-evidence, fetch-paper, or export-bibliography. For open-access works, the full-text URL can be retrieved with fetch-url or fetch-paper.',
      inputSchema,
      annotations: {
        title: 'Search Literature',
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const result = await searchWorks(args.query, {
          openAccessOnly: args.open_access_only,
          perPage: args.limit,
          page: args.page,
          ...(args.from_year !== undefined ? { fromYear: args.from_year } : {}),
          ...(args.to_year !== undefined ? { toYear: args.to_year } : {}),
          ...(args.type !== undefined ? { type: args.type } : {}),
        });

        if (!result.works.length) {
          return {
            content: [{ type: 'text', text: `No results for "${args.query}". Try broader terms or removing filters.` }],
          };
        }

        const shown = result.works.length;
        const startIdx = (result.page - 1) * result.perPage;
        const header = [
          `# Literature search: "${args.query}"`,
          `Found ${result.total.toLocaleString()} works · showing ${shown} (page ${result.page})`,
          '',
        ].join('\n');
        const body = result.works.map((w, i) => formatWork(w, startIdx + i + 1)).join('\n\n');
        const footer =
          result.total > startIdx + shown
            ? `\n\n*More available — call again with page: ${result.page + 1}.*`
            : '';

        return {
          content: [{ type: 'text', text: header + body + footer }],
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          isError: true,
          content: [{ type: 'text', text: `Literature search failed: ${message}` }],
        };
      }
    },
  );
}
