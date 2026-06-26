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

export function registerCitationGraphTool(server: McpServer): void {
  server.registerTool(
    'citation-graph',
    {
      title: 'Citation Graph',
      description:
        'Map the citation neighbourhood of a seed paper using OpenAlex: its backward citations (the works it references) and/or its forward citations (the works that cite it), each ranked by citation count. Use to snowball a literature search, trace a finding to its origins, or surface the most influential follow-on work. Resolve the seed by DOI, OpenAlex ID, URL, or title.',
      inputSchema,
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

        if (args.direction === 'both' || args.direction === 'cited-by') {
          const citing = await getCitingWorks(seed.id, args.limit);
          sections.push(
            '',
            `## Cited by (forward) — ${citing.total.toLocaleString()} total, top ${citing.works.length}`,
            citing.works.length ? citing.works.map((w, i) => line(w, i + 1)).join('\n') : '*None found.*',
          );
        }

        if (args.direction === 'both' || args.direction === 'references') {
          const refs = await getReferencedWorks(seed.id, args.limit);
          sections.push(
            '',
            `## References (backward) — top ${refs.length}`,
            refs.length ? refs.map((w, i) => line(w, i + 1)).join('\n') : '*No resolvable references.*',
          );
        }

        return { content: [{ type: 'text', text: sections.join('\n') }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { isError: true, content: [{ type: 'text', text: `Citation graph failed: ${message}` }] };
      }
    },
  );
}
