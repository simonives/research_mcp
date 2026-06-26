/**
 * Tool: zotero-save
 *
 * Resolves a paper (DOI / OpenAlex ID / URL / title) and saves it to the
 * user's local Zotero library.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { getWork, searchWorks, type Work } from '../lib/connectors/openalex.js';
import { addItem, type ZoteroCreator, type ZoteroItemData } from '../lib/integrations/zotero.js';

const inputSchema = {
  identifier: z.string().min(2).describe('The paper to save: a DOI, OpenAlex ID, URL, or title.'),
};

function looksLikeId(s: string): boolean {
  return /^10\.\d{4,}/.test(s) || /^https?:\/\//i.test(s) || /^W\d+$/.test(s) || s.startsWith('https://openalex.org/');
}

function toZoteroItem(work: Work): ZoteroItemData {
  const creators: ZoteroCreator[] = work.authors.map((name) => {
    const parts = name.split(/\s+/);
    const lastName = parts.pop() ?? name;
    const firstName = parts.join(' ');
    return firstName
      ? { creatorType: 'author', firstName, lastName }
      : { creatorType: 'author', lastName };
  });
  const data: ZoteroItemData = { itemType: 'journalArticle', title: work.title, creators };
  if (work.year !== undefined) data.date = String(work.year);
  if (work.doi) data.DOI = work.doi;
  if (work.venue) data.publicationTitle = work.venue;
  if (work.oaUrl) data.url = work.oaUrl;
  return data;
}

export function registerZoteroSaveTool(server: McpServer): void {
  server.registerTool(
    'zotero-save',
    {
      title: 'Zotero Save',
      description:
        "Resolve a paper by DOI, OpenAlex ID, URL, or title and save it to the user's local Zotero library as a journal-article item (title, authors, year, venue, DOI). Requires Zotero running with the local API enabled (Zotero 7+ for writes). Pair with search-literature or fetch-paper to capture a source you want to keep.",
      inputSchema,
      annotations: {
        title: 'Zotero Save',
        readOnlyHint: false,
        destructiveHint: false,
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
        await addItem(toZoteroItem(work));
        return {
          content: [{ type: 'text', text: `Saved to your Zotero library: **${work.title}**${work.year ? ` (${work.year})` : ''}${work.doi ? ` · DOI: ${work.doi}` : ''} (in the currently selected collection).` }],
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { isError: true, content: [{ type: 'text', text: message }] };
      }
    },
  );
}
