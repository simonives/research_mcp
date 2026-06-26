/**
 * Tool: extract-from-pdf
 *
 * Pulls text from a PDF — either a local file or a URL (retrieved via the
 * fetch-url ladder) — using in-process parsing (no pandoc/pdftotext needed).
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { fetchUrl, CONTENT_CHAR_LIMIT } from '../lib/fetch.js';
import { extractPdfText } from '../lib/pdf.js';

const inputSchema = {
  source: z
    .string()
    .min(1)
    .describe('A local file path to a PDF, or an http(s) URL to one. URLs are retrieved server-side first.'),
  max_pages: z
    .number()
    .int()
    .min(1)
    .max(500)
    .default(60)
    .describe('Maximum number of pages to extract (default 60).'),
};

function isUrl(s: string): boolean {
  return /^https?:\/\//i.test(s);
}

export function registerExtractFromPdfTool(server: McpServer): void {
  server.registerTool(
    'extract-from-pdf',
    {
      title: 'Extract from PDF',
      description:
        'Extract text from a PDF for appraisal or data extraction. Accepts a local file path or an http(s) URL (retrieved server-side via the fetch-url ladder, so paywalled-but-entitled or bot-protected PDFs work). Returns the extracted text in-process — no external converters required. Pair with appraise-evidence to critically appraise a retrieved paper.',
      inputSchema,
      annotations: {
        title: 'Extract from PDF',
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        let pdfPath = args.source;
        let provenance = `local file: ${args.source}`;

        if (isUrl(args.source)) {
          const fetched = await fetchUrl(args.source);
          if (!fetched.savedPath || fetched.kind !== 'pdf') {
            return {
              content: [
                {
                  type: 'text',
                  text:
                    `The URL did not return a PDF (got ${fetched.contentType} → ${fetched.kind}). ` +
                    'For HTML pages use fetch-url instead.',
                },
              ],
            };
          }
          pdfPath = fetched.savedPath;
          provenance = `URL: ${fetched.finalUrl} (via ${fetched.method})`;
        }

        const result = await extractPdfText(pdfPath, args.max_pages);
        let text = result.text;
        const notes: string[] = [];
        if (result.pagesExtracted < result.pages) {
          notes.push(`Extracted ${result.pagesExtracted} of ${result.pages} pages (raise max_pages for more).`);
        }
        if (text.length > CONTENT_CHAR_LIMIT) {
          notes.push(`Text truncated to ${CONTENT_CHAR_LIMIT} characters.`);
          text = text.slice(0, CONTENT_CHAR_LIMIT);
        }

        const header = [
          `# PDF text — ${provenance}`,
          `Pages: ${result.pages} · extracted: ${result.pagesExtracted}`,
          ...(notes.length ? ['', '> ' + notes.join('\n> ')] : []),
          '',
          '---',
          '',
        ].join('\n');

        return { content: [{ type: 'text', text: header + text }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          isError: true,
          content: [{ type: 'text', text: `Could not extract PDF text: ${message}` }],
        };
      }
    },
  );
}
