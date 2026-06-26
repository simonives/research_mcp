/**
 * Tool: fetch-paper
 *
 * Resolves a paper (by DOI, OpenAlex ID, or title query) to its metadata and,
 * where open access, its full text. Composes OpenAlex (metadata + OA URL) with
 * the fetch-url retrieval ladder and in-process PDF parsing.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { getWork, searchWorks, type Work } from '../lib/connectors/openalex.js';
import { fetchUrl, CONTENT_CHAR_LIMIT } from '../lib/fetch.js';
import { extractPdfText } from '../lib/pdf.js';

const inputSchema = {
  identifier: z
    .string()
    .min(2)
    .describe('A DOI (e.g. "10.7717/peerj.4375"), an OpenAlex ID (e.g. "W2741809807"), a paper URL, or a title to search.'),
  include_full_text: z
    .boolean()
    .default(true)
    .describe('Retrieve the full text when the paper is open access (default true). Set false for metadata only.'),
};

function looksLikeId(s: string): boolean {
  return /^10\.\d{4,}/.test(s) || /^https?:\/\//i.test(s) || /^W\d+$/.test(s) || s.startsWith('https://openalex.org/');
}

function metadataBlock(w: Work): string {
  return [
    `# ${w.title}`,
    '',
    `- **Authors:** ${w.authors.length ? w.authors.join(', ') : 'Unknown'}`,
    `- **Year:** ${w.year ?? 'n/a'}${w.venue ? ` · **Venue:** ${w.venue}` : ''}`,
    `- **Type:** ${w.type ?? 'n/a'} · **Cited by:** ${w.citedByCount}`,
    `- **DOI:** ${w.doi ?? 'n/a'} · **OpenAlex:** ${w.id}`,
    `- **Open access:** ${w.isOpenAccess ? `yes${w.oaUrl ? ` (${w.oaUrl})` : ''}` : 'no'}`,
  ].join('\n');
}

export function registerFetchPaperTool(server: McpServer): void {
  server.registerTool(
    'fetch-paper',
    {
      title: 'Fetch Paper',
      description:
        'Resolve a paper by DOI, OpenAlex ID, URL, or title and return its metadata plus, where open access, its full text. Looks up OpenAlex for metadata and the open-access URL, retrieves the full text via the fetch-url ladder, and parses PDFs in-process. For paywalled papers it returns metadata and the best available link. Feed the result to appraise-evidence or export-bibliography.',
      inputSchema,
      annotations: {
        title: 'Fetch Paper',
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const work = looksLikeId(args.identifier)
          ? await getWork(args.identifier)
          : (await searchWorks(args.identifier, { perPage: 1 })).works[0];

        if (!work) {
          return { content: [{ type: 'text', text: `No paper found for "${args.identifier}".` }] };
        }

        const sections = [metadataBlock(work)];

        if (args.include_full_text) {
          if (!work.oaUrl) {
            sections.push('\n---\n\n*Full text not openly available. Use the DOI/links above, or supply a cookie_file to fetch-url for entitled access.*');
          } else {
            try {
              const fetched = await fetchUrl(work.oaUrl);
              if (fetched.kind === 'pdf' && fetched.savedPath) {
                const pdf = await extractPdfText(fetched.savedPath);
                let text = pdf.text;
                if (text.length > CONTENT_CHAR_LIMIT) text = text.slice(0, CONTENT_CHAR_LIMIT) + '\n…[truncated]';
                sections.push(`\n---\n\n## Full text (PDF, ${pdf.pagesExtracted}/${pdf.pages} pages, via ${fetched.method})\n\n${text}`);
              } else {
                let text = fetched.content;
                if (text.length > CONTENT_CHAR_LIMIT) text = text.slice(0, CONTENT_CHAR_LIMIT) + '\n…[truncated]';
                sections.push(`\n---\n\n## Full text (${fetched.kind}, via ${fetched.method})\n\n${text}`);
              }
            } catch (e) {
              sections.push(`\n---\n\n*Could not retrieve full text: ${(e as Error).message}. The metadata and OA link above still apply.*`);
            }
          }
        }

        return { content: [{ type: 'text', text: sections.join('\n') }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          isError: true,
          content: [{ type: 'text', text: `Could not fetch paper: ${message}` }],
        };
      }
    },
  );
}
