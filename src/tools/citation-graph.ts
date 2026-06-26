/**
 * Tool: citation-graph
 *
 * Maps the citation neighbourhood of a seed paper — the works it cites
 * (backward) and the works that cite it (forward) — via OpenAlex. Useful for
 * snowballing a literature search and finding seminal or emerging work.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { getCitingWorks, getReferencedWorks, getWork, type Work } from '../lib/connectors/openalex.js';

const inputSchema = {
  identifier: z
    .string()
    .min(2)
    .describe('The seed paper: a DOI, OpenAlex ID, URL, or title.'),
  direction: z
    .enum(['both', 'cited-by', 'references'])
    .default('both')
    .describe('"cited-by" = forward (who cites this), "references" = backward (what this cites), "both" = both.'),
  limit: z.number().int().min(1).max(25).default(10).describe('Max works per direction (1-25).'),
};

function line(w: Work, i: number): string {
  const authors = w.authors.length ? w.authors.slice(0, 2).join(', ') + (w.authors.length > 2 ? ' et al.' : '') : 'Unknown';
  return `${i}. **${w.title}** — ${authors}${w.year ? ` (${w.year})` : ''} · cited by ${w.citedByCount}${w.doi ? ` · DOI: ${w.doi}` : ''} · ${w.id}`;
}

const refShape = {
  id: z.string(),
  title: z.string(),
  authors: z.array(z.string()),
  citedByCount: z.number(),
  year: z.number().optional(),
  doi: z.string().optional(),
};

const outputSchema = {
  seed: z.object({ id: z.string(), title: z.string(), citedByCount: z.number(), doi: z.string().optional() }).optional(),
  citedBy: z.array(z.object(refShape)),
  references: z.array(z.object(refShape)),
};

interface RefOut {
  id: string;
  title: string;
  authors: string[];
  citedByCount: number;
  year?: number;
  doi?: string;
}

function toRefOut(w: Work): RefOut {
  const o: RefOut = { id: w.id, title: w.title, authors: w.authors, citedByCount: w.citedByCount };
  if (w.year !== undefined) o.year = w.year;
  if (w.doi !== undefined) o.doi = w.doi;
  return o;
}

export function registerCitationGraphTool(server: McpServer): void {
  server.registerTool(
    'citation-graph',
    {
      title: 'Citation Graph',
      description:
        'Map the citation neighbourhood of a seed paper using OpenAlex: its backward citations (the works it references) and/or its forward citations (the works that cite it), each ranked by citation count. Use to snowball a literature search, trace a finding to its origins, or surface the most influential follow-on work. Resolve the seed by DOI, OpenAlex ID, URL, or title.',
      inputSchema,
      outputSchema,
      annotations: {
        title: 'Citation Graph',
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const seed = await getWork(args.identifier);
        const sections: string[] = [
          `# Citation graph — ${seed.title}`,
          `Seed: ${seed.id}${seed.doi ? ` · DOI: ${seed.doi}` : ''} · cited by ${seed.citedByCount}`,
        ];

        let citedByOut: RefOut[] = [];
        let referencesOut: RefOut[] = [];

        if (args.direction === 'both' || args.direction === 'cited-by') {
          const citing = await getCitingWorks(seed.id, args.limit);
          citedByOut = citing.works.map(toRefOut);
          sections.push(
            '',
            `## Cited by (forward) — ${citing.total.toLocaleString()} total, top ${citing.works.length}`,
            citing.works.length ? citing.works.map((w, i) => line(w, i + 1)).join('\n') : '*None found.*',
          );
        }

        if (args.direction === 'both' || args.direction === 'references') {
          const refs = await getReferencedWorks(seed.id, args.limit);
          referencesOut = refs.map(toRefOut);
          sections.push(
            '',
            `## References (backward) — top ${refs.length}`,
            refs.length ? refs.map((w, i) => line(w, i + 1)).join('\n') : '*No resolvable references.*',
          );
        }

        const seedOut = seed.doi !== undefined
          ? { id: seed.id, title: seed.title, citedByCount: seed.citedByCount, doi: seed.doi }
          : { id: seed.id, title: seed.title, citedByCount: seed.citedByCount };

        return {
          content: [{ type: 'text', text: sections.join('\n') }],
          structuredContent: { seed: seedOut, citedBy: citedByOut, references: referencesOut },
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          isError: true,
          content: [{ type: 'text', text: `Citation graph failed: ${message}` }],
          structuredContent: { citedBy: [], references: [] },
        };
      }
    },
  );
}
