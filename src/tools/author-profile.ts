/**
 * Tool: author-profile
 *
 * Looks up a researcher on OpenAlex and returns their metrics, affiliation,
 * and most-cited works — useful for gauging expertise and provenance.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { getAuthorWorks, searchAuthor, type Work } from '../lib/connectors/openalex.js';

const inputSchema = {
  name: z
    .string()
    .min(2)
    .describe('The researcher\'s name (or ORCID) to look up.'),
  works_limit: z.number().int().min(1).max(25).default(10).describe('How many top works to list (1-25).'),
};

function workLine(w: Work, i: number): string {
  return `${i}. **${w.title}**${w.year ? ` (${w.year})` : ''}${w.venue ? ` — *${w.venue}*` : ''} · cited by ${w.citedByCount}${w.doi ? ` · DOI: ${w.doi}` : ''}`;
}

export function registerAuthorProfileTool(server: McpServer): void {
  server.registerTool(
    'author-profile',
    {
      title: 'Author Profile',
      description:
        'Look up a researcher on OpenAlex and return their profile: works count, total citations, h-index, last-known affiliation, ORCID, and their most-cited works. Use to gauge a source author\'s expertise and track record, or to find a researcher\'s key papers.',
      inputSchema,
      annotations: {
        title: 'Author Profile',
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const author = await searchAuthor(args.name);
        if (!author) {
          return { content: [{ type: 'text', text: `No author found matching "${args.name}".` }] };
        }

        const works = await getAuthorWorks(author.id, args.works_limit);

        const text = [
          `# ${author.name}`,
          '',
          `- **Affiliation:** ${author.affiliation ?? 'n/a'}`,
          `- **Works:** ${author.worksCount.toLocaleString()} · **Cited by:** ${author.citedByCount.toLocaleString()} · **h-index:** ${author.hIndex ?? 'n/a'}`,
          `- **ORCID:** ${author.orcid ?? 'n/a'} · **OpenAlex:** ${author.id}`,
          '',
          `## Most-cited works (top ${works.works.length})`,
          works.works.length ? works.works.map((w, i) => workLine(w, i + 1)).join('\n') : '*None found.*',
        ].join('\n');

        return { content: [{ type: 'text', text }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { isError: true, content: [{ type: 'text', text: `Author lookup failed: ${message}` }] };
      }
    },
  );
}
