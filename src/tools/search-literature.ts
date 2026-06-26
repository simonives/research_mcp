/**
 * Tool: search-literature
 *
 * Searches the scholarly literature via OpenAlex (free, keyless, broad
 * coverage). Returns concise, ranked results with the identifiers needed to
 * appraise, cite, or retrieve full text downstream.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { searchWorks, type SearchOptions, type Work } from '../lib/connectors/openalex.js';
import { search as crossrefSearch } from '../lib/connectors/crossref.js';
import { search as arxivSearch } from '../lib/connectors/arxiv.js';
import { search as osfSearch } from '../lib/connectors/osf.js';

const SOURCES = ['openalex', 'crossref', 'arxiv', 'osf'] as const;

const inputSchema = {
  query: z
    .string()
    .min(2)
    .describe('Search terms. Natural-language queries work well (e.g. "four-day week burnout knowledge workers").'),
  sources: z
    .array(z.enum(SOURCES))
    .default(['openalex'])
    .describe(
      'Which indexes to search. openalex (broad, ~250M works, with citations) is the default and already covers much of arXiv/PubMed. Add crossref (grey literature, very current), arxiv (CS/AI/physics/quant preprints), or osf (SocArXiv/PsyArXiv preprints) to widen reach.',
    ),
  from_year: z.number().int().min(1800).max(2100).optional().describe('Earliest publication year (inclusive).'),
  to_year: z.number().int().min(1800).max(2100).optional().describe('Latest publication year (inclusive).'),
  open_access_only: z.boolean().default(false).describe('Restrict to open-access works (OpenAlex only).'),
  type: z
    .string()
    .optional()
    .describe('Restrict to a work type (e.g. "article", "review"). Applies to OpenAlex and Crossref.'),
  limit: z.number().int().min(1).max(50).default(10).describe('Number of results to return per source (1-50).'),
  page: z.number().int().min(1).default(1).describe('Result page (OpenAlex pagination).'),
};

const workOutputShape = {
  id: z.string(),
  title: z.string(),
  authors: z.array(z.string()),
  provider: z.string(),
  citedByCount: z.number(),
  isOpenAccess: z.boolean(),
  year: z.number().optional(),
  doi: z.string().optional(),
  venue: z.string().optional(),
  type: z.string().optional(),
  oaUrl: z.string().optional(),
};

const outputSchema = {
  query: z.string(),
  sources: z.array(z.string()),
  count: z.number(),
  results: z.array(z.object(workOutputShape)),
};

interface WorkOut {
  id: string;
  title: string;
  authors: string[];
  provider: string;
  citedByCount: number;
  isOpenAccess: boolean;
  year?: number;
  doi?: string;
  venue?: string;
  type?: string;
  oaUrl?: string;
}

function toWorkOut(w: Work): WorkOut {
  const o: WorkOut = {
    id: w.id,
    title: w.title,
    authors: w.authors,
    provider: w.provider ?? 'unknown',
    citedByCount: w.citedByCount,
    isOpenAccess: w.isOpenAccess,
  };
  if (w.year !== undefined) o.year = w.year;
  if (w.doi !== undefined) o.doi = w.doi;
  if (w.venue !== undefined) o.venue = w.venue;
  if (w.type !== undefined) o.type = w.type;
  if (w.oaUrl !== undefined) o.oaUrl = w.oaUrl;
  return o;
}

/** Merge results from multiple providers, de-duplicating by DOI then title. */
function mergeWorks(batches: Work[][]): Work[] {
  const seen = new Map<string, Work>();
  for (const batch of batches) {
    for (const work of batch) {
      const key = work.doi ? `doi:${work.doi.toLowerCase()}` : `title:${work.title.toLowerCase().replace(/\s+/g, ' ').trim()}`;
      const existing = seen.get(key);
      // Prefer the richer record (OpenAlex carries citations and OA data).
      if (!existing || (existing.provider !== 'openalex' && work.provider === 'openalex')) {
        seen.set(key, work);
      }
    }
  }
  // Cited, peer-reviewed works rank above zero-citation preprints — matching the cadence.
  return [...seen.values()].sort((a, b) => b.citedByCount - a.citedByCount || (b.year ?? 0) - (a.year ?? 0));
}

function formatWork(w: Work, index: number): string {
  const authorStr = w.authors.length
    ? w.authors.slice(0, 3).join(', ') + (w.authors.length > 3 ? ', et al.' : '')
    : 'Unknown authors';
  const idLabel = w.provider === 'openalex' ? `OpenAlex: ${w.id}` : w.id;
  const bits = [
    `**${index}. ${w.title}**`,
    `${authorStr}${w.year ? ` (${w.year})` : ''}${w.venue ? ` — *${w.venue}*` : ''}`,
    `Cited by ${w.citedByCount}${w.isOpenAccess ? ' · 🔓 Open Access' : ''}${w.type ? ` · ${w.type}` : ''} · _${w.provider ?? 'source'}_`,
    `${w.doi ? `DOI: ${w.doi} · ` : ''}${idLabel}${w.oaUrl ? ` · Full text: ${w.oaUrl}` : ''}`,
  ];
  return bits.join('\n');
}

export function registerSearchLiteratureTool(server: McpServer): void {
  server.registerTool(
    'search-literature',
    {
      title: 'Search Literature',
      description:
        'Search the scholarly literature across one or more free, keyless indexes: OpenAlex (default, ~250M works with citations), Crossref (grey literature, very current), arXiv (CS/AI/physics/quant preprints), and OSF (SocArXiv/PsyArXiv preprints). Results are merged and de-duplicated by DOI/title and ranked so cited, peer-reviewed work sits above zero-citation preprints (matching the source-quality cadence). Each result is tagged with its source and shows title, authors, year, venue, citations, OA status, DOI, and ID. Use the `sources` array to widen reach; pass results to appraise-evidence, fetch-paper, or export-bibliography. For open-web/grey sources beyond academia, use web-search.',
      inputSchema,
      outputSchema,
      annotations: {
        title: 'Search Literature',
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const sources = args.sources.length ? args.sources : ['openalex'];
        const opts: SearchOptions = {
          perPage: args.limit,
          ...(args.from_year !== undefined ? { fromYear: args.from_year } : {}),
          ...(args.to_year !== undefined ? { toYear: args.to_year } : {}),
          ...(args.type !== undefined ? { type: args.type } : {}),
        };

        const batches: Work[][] = [];
        const notes: string[] = [];
        await Promise.all(
          sources.map(async (source) => {
            try {
              if (source === 'openalex') {
                const r = await searchWorks(args.query, { ...opts, openAccessOnly: args.open_access_only, page: args.page });
                batches.push(r.works);
              } else if (source === 'crossref') {
                batches.push(await crossrefSearch(args.query, opts));
              } else if (source === 'arxiv') {
                batches.push(await arxivSearch(args.query, opts));
              } else if (source === 'osf') {
                batches.push(await osfSearch(args.query, opts));
              }
            } catch (e) {
              notes.push(`- ${source} unavailable: ${(e as Error).message}`);
            }
          }),
        );

        const merged = mergeWorks(batches).slice(0, args.limit);
        if (!merged.length) {
          return {
            content: [
              {
                type: 'text',
                text: `No results for "${args.query}" across [${sources.join(', ')}].${notes.length ? '\n' + notes.join('\n') : ''}`,
              },
            ],
            structuredContent: { query: args.query, sources, count: 0, results: [] },
          };
        }

        const header = [
          `# Literature search: "${args.query}"`,
          `Sources: ${sources.join(', ')} · ${merged.length} merged result(s)`,
          ...(notes.length ? notes : []),
          '',
        ].join('\n');
        const body = merged.map((w, i) => formatWork(w, i + 1)).join('\n\n');

        return {
          content: [{ type: 'text', text: header + body }],
          structuredContent: { query: args.query, sources, count: merged.length, results: merged.map(toWorkOut) },
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          isError: true,
          content: [{ type: 'text', text: `Literature search failed: ${message}` }],
          structuredContent: { query: args.query, sources: [], count: 0, results: [] },
        };
      }
    },
  );
}
