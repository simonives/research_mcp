/**
 * Tool: extract-from-pdf
 *
 * Pulls text from a PDF using in-process parsing (no pandoc/pdftotext needed).
 * The server profile takes only URLs (retrieved via the fetch-url ladder); the
 * local profile takes only local file paths.
 */

import { rm, stat } from 'node:fs/promises';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { fetchUrl, CONTENT_CHAR_LIMIT } from '../lib/fetch.js';
import { extractPdfText } from '../lib/pdf.js';
import type { Profile } from '../server.js';

const PROFILES = {
  server: {
    source: 'An http(s) URL to a PDF. The research server retrieves it first.',
    description:
      'Extract text from a PDF for appraisal or data extraction. Accepts an http(s) URL, retrieved from the research server via the fetch-url ladder; for a local file use the research-local server. Returns the extracted text in-process — no external converters required. Pair with appraise-evidence to critically appraise a retrieved paper.',
  },
  local: {
    source: 'A local file path to a PDF.',
    description:
      "Extract text from a PDF on this machine for appraisal or data extraction. Accepts a local file path only; for a URL use the research-server server. Returns the extracted text in-process — no external converters required.",
  },
};

const maxPages = z
  .number()
  .int()
  .min(1)
  .max(500)
  .default(60)
  .describe('Maximum number of pages to extract (default 60).');

function isUrl(s: string): boolean {
  return /^https?:\/\//i.test(s);
}

/** Anything with a URI scheme, `file:` included. */
function hasScheme(s: string): boolean {
  return /^\s*[a-z][a-z0-9+.-]+:/i.test(s);
}

export function registerExtractFromPdfTool(server: McpServer, profile: Profile): void {
  server.registerTool(
    'extract-from-pdf',
    {
      title: 'Extract from PDF',
      description: PROFILES[profile].description,
      inputSchema: {
        source: z.string().min(1).describe(PROFILES[profile].source),
        max_pages: maxPages,
      },
      annotations: {
        title: 'Extract from PDF',
        readOnlyHint: true,
        openWorldHint: profile === 'server',
      },
    },
    async (args) => {
      // Set only for a file this call downloaded, never for a caller's own.
      let downloaded: string | undefined;
      try {
        let pdfPath = args.source;
        let provenance = `local file: ${args.source}`;

        if (profile === 'server') {
          if (!isUrl(args.source)) {
            throw new Error(
              'The server profile accepts only http(s) URLs. For a local file, use extract-from-pdf on the research-local server.',
            );
          }
          const fetched = await fetchUrl(args.source);
          downloaded = fetched.savedPath;
          if (!fetched.savedPath || fetched.kind !== 'pdf') {
            return {
              content: [
                {
                  type: 'text',
                  text:
                    `The research server did not get a PDF from that URL (got ${fetched.contentType} → ${fetched.kind}). ` +
                    'For HTML pages use fetch-url instead.',
                },
              ],
            };
          }
          pdfPath = fetched.savedPath;
          provenance = `URL: ${fetched.finalUrl} (via ${fetched.method})`;
        } else if (hasScheme(args.source)) {
          throw new Error(
            'The local profile reads local file paths only. For a URL, use extract-from-pdf on the research-server server.',
          );
        } else if (!(await stat(args.source)).isFile()) {
          // A device or pipe would hang or exhaust memory when read.
          throw new Error(`${args.source} is not a regular file`);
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
      } finally {
        if (downloaded) await rm(downloaded, { force: true });
      }
    },
  );
}
