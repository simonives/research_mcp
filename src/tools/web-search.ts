/**
 * Tool: web-search
 *
 * General open-web search for grey literature, press releases, analyst
 * commentary, and legal/regulatory sources — what scholarly indexes miss.
 * Discovery only; retrieve results with fetch-url and weigh them with
 * appraise-source.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { webSearchWithInfo, activeBackend, type Recency } from '../lib/connectors/websearch.js';

const inputSchema = {
  query: z.string().min(2).describe('The web search query.'),
  limit: z.number().int().min(1).max(20).default(8).describe('Number of results (1-20).'),
  site: z.string().optional().describe('Restrict to a domain, e.g. "gov.uk", "gartner.com", "arxiv.org".'),
  recency: z
    .enum(['any', 'day', 'week', 'month', 'year'])
    .default('any')
    .describe('Limit results by recency. Useful for fast-moving topics.'),
};

const outputSchema = {
  query: z.string(),
  backend: z.string(),
  fallbackFrom: z.string().optional(),
  fallbackReason: z.string().optional(),
  count: z.number(),
  results: z.array(z.object({ title: z.string(), url: z.string(), snippet: z.string() })),
};

export function registerWebSearchTool(server: McpServer): void {
  server.registerTool(
    'web-search',
    {
      title: 'Web Search',
      description:
        'Search the open web for sources scholarly indexes miss: grey literature, official/regulatory documents, press releases, analyst commentary, and news. Essential for novel or fast-moving topics (e.g. an emerging AI legal matter) where peer-reviewed literature is thin. Keyless (DuckDuckGo) and retrieved server-side. Returns title, URL, and snippet per result — then retrieve with fetch-url and weigh with appraise-source (mind the source-quality cadence). For peer-reviewed work, prefer search-literature.',
      inputSchema,
      outputSchema,
      annotations: {
        title: 'Web Search',
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const outcome = await webSearchWithInfo(args.query, {
          limit: args.limit,
          recency: args.recency as Recency,
          ...(args.site ? { site: args.site } : {}),
        });

        const { results, backend } = outcome;
        const fallback = outcome.fallbackFrom
          ? { fallbackFrom: outcome.fallbackFrom, fallbackReason: outcome.fallbackReason ?? '' }
          : {};
        const notice = outcome.fallbackFrom ? `${outcome.fallbackReason}; these results are from DuckDuckGo.` : '';

        if (!results.length) {
          const hint =
            backend === 'duckduckgo'
              ? 'The keyless DuckDuckGo backend is often bot-blocked from a server. For reliable server-side search set RESEARCH_MCP_BRAVE_KEY (free tier) or RESEARCH_MCP_SEARXNG_URL. Otherwise use the assistant\'s own web search for discovery and pass the URLs to fetch-url.'
              : 'Try broader terms or drop the site filter.';
          return {
            content: [{ type: 'text', text: `${notice ? `${notice}\n\n` : ''}No web results for "${args.query}" (backend: ${backend}).\n\n${hint}` }],
            structuredContent: { query: args.query, backend, ...fallback, count: 0, results: [] },
          };
        }

        const body = results
          .map((r, i) => `${i + 1}. **${r.title}**\n   ${r.url}${r.snippet ? `\n   ${r.snippet}` : ''}`)
          .join('\n\n');

        const text = [
          ...(notice ? [notice, ''] : []),
          `# Web search: "${args.query}"${args.site ? ` (site:${args.site})` : ''}`,
          `${results.length} result(s). Retrieve with fetch-url; weigh provenance with appraise-source.`,
          '',
          body,
        ].join('\n');

        return {
          content: [{ type: 'text', text }],
          structuredContent: { query: args.query, backend, ...fallback, count: results.length, results },
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          isError: true,
          content: [{ type: 'text', text: `Web search failed: ${message}` }],
          structuredContent: { query: args.query, backend: activeBackend(), count: 0, results: [] },
        };
      }
    },
  );
}
