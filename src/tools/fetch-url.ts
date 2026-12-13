/**
 * Tool: fetch-url
 *
 * Retrieves web content from the research server, using a progressive retrieval
 * ladder:
 *
 *   curl  →  wget  →  Scrapling  →  headless Chrome (Playwright, optional)
 *
 * HTML is returned as clean Markdown; JSON and text pass through; PDFs and
 * other binaries are identified, not returned.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { fetchUrl, type FetchOptions } from '../lib/fetch.js';
import { logger } from '../logger.js';

const inputSchema = {
  url: z
    .string()
    .url()
    .describe('The absolute http(s) URL to retrieve.'),
  method: z
    .enum(['auto', 'curl', 'wget', 'scrapling', 'chrome'])
    .default('auto')
    .describe(
      "Retrieval strategy. 'auto' (default) runs the full ladder, escalating to a browser only if a page is blocked or JS-rendered. Force 'scrapling' for bot-protected pages or 'chrome' for JavaScript-heavy ones.",
    ),
  timeout_seconds: z
    .number()
    .int()
    .min(1)
    .max(120)
    .default(30)
    .describe('Maximum time to wait for each retrieval attempt, in seconds (1-120). Scrapling allows at least 60.'),
};

export function registerFetchUrlTool(server: McpServer): void {
  server.registerTool(
    'fetch-url',
    {
      title: 'Fetch URL',
      description:
        'Retrieve a web page or file from the research server. Runs a retrieval ladder (curl → wget → Scrapling → headless Chrome) and returns HTML as clean Markdown and JSON/text as-is; for a PDF, use extract-from-pdf. Bodies over 25 MiB are refused. Pair it with web search, which finds the URLs to fetch.',
      inputSchema,
      annotations: {
        title: 'Fetch URL',
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const options: FetchOptions = {
          method: args.method,
          timeoutMs: args.timeout_seconds * 1000,
        };

        const result = await fetchUrl(args.url, options);

        const header = [
          `# Retrieved: ${result.title ?? result.finalUrl}`,
          '',
          `- **URL:** ${result.finalUrl}`,
          `- **Method:** ${result.method}${result.status ? ` (HTTP ${result.status})` : ''}`,
          `- **Type:** ${result.contentType} → ${result.kind}`,
          `- **Size:** ${(result.bytes / 1024).toFixed(1)} KiB`,
          ...(result.notes.length ? ['', '> ' + result.notes.join('\n> ')] : []),
          '',
          '---',
          '',
        ].join('\n');

        return {
          content: [{ type: 'text', text: header + result.content }],
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.error('fetch-url failed', { url: args.url, message });
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text:
                `The research server could not fetch ${args.url}: ${message}\n\n` +
                'Suggestions: check the URL is publicly reachable; for bot-protected pages try method="scrapling", for JavaScript-heavy ones method="chrome".',
            },
          ],
        };
      }
    },
  );
}
