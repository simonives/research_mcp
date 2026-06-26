/**
 * Tool: export-bibliography
 *
 * Turns a set of papers (DOIs, OpenAlex IDs, URLs, or titles) into a
 * bibliography in BibTeX, RIS, or CSL-JSON — ready for a reference manager
 * (Zotero, EndNote, Mendeley) or a LaTeX/Pandoc workflow.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { getWork, searchWorks } from '../lib/connectors/openalex.js';
import { fallbackBibtex, formatByDoi, type CiteFormat } from '../lib/connectors/citation.js';

const inputSchema = {
  identifiers: z
    .array(z.string().min(2))
    .min(1)
    .max(50)
    .describe('Papers to export: DOIs, OpenAlex IDs, URLs, or titles (1-50).'),
  format: z
    .enum(['bibtex', 'ris', 'csl-json'])
    .default('bibtex')
    .describe('Output format: bibtex (LaTeX), ris (EndNote/Mendeley/Zotero), or csl-json (Pandoc/CSL).'),
};

function looksLikeId(s: string): boolean {
  return /^10\.\d{4,}/.test(s) || /^https?:\/\//i.test(s) || /^W\d+$/.test(s) || s.startsWith('https://openalex.org/');
}

export function registerExportBibliographyTool(server: McpServer): void {
  server.registerTool(
    'export-bibliography',
    {
      title: 'Export Bibliography',
      description:
        'Build a bibliography from a list of papers (DOIs, OpenAlex IDs, URLs, or titles) in BibTeX, RIS, or CSL-JSON. Uses DOI content negotiation for publisher-grade entries and falls back to OpenAlex metadata when a work has no DOI. Output imports cleanly into Zotero, EndNote, or Mendeley, or drops into a LaTeX/Pandoc pipeline. Pair with search-literature to assemble a reference set.',
      inputSchema,
      annotations: {
        title: 'Export Bibliography',
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      const format = args.format as CiteFormat;
      const entries: string[] = [];
      const notes: string[] = [];

      for (const ident of args.identifiers) {
        try {
          const work = looksLikeId(ident) ? await getWork(ident) : (await searchWorks(ident, { perPage: 1 })).works[0];
          if (!work) {
            notes.push(`- Skipped "${ident}": no match found.`);
            continue;
          }
          if (work.doi) {
            try {
              entries.push(await formatByDoi(work.doi, format));
              continue;
            } catch (e) {
              notes.push(`- "${work.title}": DOI lookup failed (${(e as Error).message}); used OpenAlex fallback.`);
            }
          } else {
            notes.push(`- "${work.title}": no DOI; used OpenAlex fallback (BibTeX only).`);
          }
          entries.push(fallbackBibtex(work));
        } catch (e) {
          notes.push(`- Skipped "${ident}": ${(e as Error).message}`);
        }
      }

      if (!entries.length) {
        return { isError: true, content: [{ type: 'text', text: `No entries produced.\n${notes.join('\n')}` }] };
      }

      // CSL-JSON entries are individual JSON objects — assemble into an array.
      const body =
        format === 'csl-json'
          ? '[\n' + entries.join(',\n') + '\n]'
          : entries.join('\n\n');

      const lang = format === 'csl-json' ? 'json' : format;
      const text = [
        `# Bibliography (${format}) — ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`,
        ...(notes.length ? ['', ...notes] : []),
        '',
        '```' + lang,
        body,
        '```',
      ].join('\n');

      return { content: [{ type: 'text', text }] };
    },
  );
}
