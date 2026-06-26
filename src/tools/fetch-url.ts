/**
 * Tool: fetch-url
 *
 * Retrieves web content server-side, from the user's own machine, reproducing
 * the access the user would have in their own browser rather than that of a
 * blockable crawler. Uses a progressive retrieval ladder:
 *
 *   curl  →  wget  →  headless Chrome (Playwright, optional)
 *
 * HTML is returned as clean Markdown; JSON and text pass through; PDFs and
 * other binaries are saved to disk and their path is reported.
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
    .enum(['auto', 'curl', 'wget', 'chrome'])
    .default('auto')
    .describe(
      "Retrieval strategy. 'auto' (default) runs the full ladder, escalating to a headless browser only if a page is blocked or JS-rendered. Force 'chrome' for known JavaScript-heavy or bot-protected pages.",
    ),
  timeout_seconds: z
    .number()
    .int()
    .min(1)
    .max(120)
    .default(30)
    .describe('Maximum time to wait for the retrieval, in seconds (1-120).'),
  cookie_file: z
    .string()
    .optional()
    .describe(
      'Optional path to a Netscape-format cookie jar, to retrieve session-gated content the user is logged into.',
    ),
};

export function registerFetchUrlTool(server: McpServer): void {
  server.registerTool(
    'fetch-url',
    {
      title: 'Fetch URL',
      description:
        'Retrieve a web page or file from the user\'s own machine, reproducing the user\'s access (their IP/VPN and a real browser User-Agent) so resources that block generic crawlers still work. Runs a retrieval ladder (curl → wget → headless Chrome) and returns HTML as clean Markdown, JSON/text as-is, and saves PDFs/binaries to disk with a reported path. Use this to read sources that a direct client cannot reach; pair it with web search, which finds the URLs to fetch.',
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
        if (args.cookie_file) options.cookieFile = args.cookie_file;

        const result = await fetchUrl(args.url, options);

        const header = [
          `# Retrieved: ${result.title ?? result.finalUrl}`,
          '',
          `- **URL:** ${result.finalUrl}`,
          `- **Method:** ${result.method}${result.status ? ` (HTTP ${result.status})` : ''}`,
          `- **Type:** ${result.contentType} → ${result.kind}`,
          `- **Size:** ${(result.bytes / 1024).toFixed(1)} KiB`,
          ...(result.savedPath ? [`- **Saved to:** ${result.savedPath}`] : []),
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
                `Error fetching ${args.url}: ${message}\n\n` +
                'Suggestions: verify the URL is reachable; for JavaScript-heavy or bot-protected pages try method="chrome" (requires Playwright: `npm install playwright`); for login-gated content supply a cookie_file.',
            },
          ],
        };
      }
    },
  );
}
