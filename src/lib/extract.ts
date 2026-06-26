/**
 * In-process content extraction.
 *
 * Converts retrieved bodies into model-ready text WITHOUT requiring external
 * converters (pandoc/pdftotext are not assumed to be installed):
 *
 *   - text/html         → readable Markdown (Readability + Turndown)
 *   - application/json  → pretty-printed JSON
 *   - text/*            → passthrough text
 *
 * PDF and other binary payloads are not parsed here in Phase 1; the caller
 * saves them to disk and reports the path. PDF text extraction arrives with
 * the `extract-from-pdf` tool in Phase 2.
 */

import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import TurndownService from 'turndown';
import type { ContentKind } from './types.js';

export interface Extracted {
  kind: ContentKind;
  content: string;
  title?: string;
}

const turndown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-',
});

/** Strip MIME parameters and lowercase: "text/html; charset=utf-8" → "text/html". */
export function normaliseContentType(raw: string): string {
  return (raw.split(';')[0] ?? '').trim().toLowerCase();
}

function htmlToMarkdown(html: string, url: string): Extracted {
  const dom = new JSDOM(html, { url });
  const doc = dom.window.document;
  const pageTitle = doc.title?.trim() || undefined;

  // Readability mutates the document, so clone first.
  const reader = new Readability(doc.cloneNode(true) as Document);
  const article = reader.parse();

  const sourceHtml = article?.content ?? doc.body?.innerHTML ?? html;
  const markdown = turndown.turndown(sourceHtml).trim();

  const title = article?.title?.trim() || pageTitle;
  return title ? { kind: 'html', content: markdown, title } : { kind: 'html', content: markdown };
}

/**
 * Extract model-ready content from a body on disk.
 *
 * Returns `null` for payloads that should not be parsed in-process (PDF /
 * binary); the caller is responsible for saving those and reporting a path.
 */
export async function extractFromFile(
  bodyPath: string,
  contentType: string,
  url: string,
): Promise<Extracted | null> {
  const ct = normaliseContentType(contentType);

  if (ct === 'application/pdf' || ct === 'application/octet-stream') {
    return null;
  }

  if (ct === 'text/html' || ct === 'application/xhtml+xml') {
    const html = await readFile(bodyPath, 'utf8');
    return htmlToMarkdown(html, url);
  }

  if (ct === 'application/json' || ct.endsWith('+json')) {
    const raw = await readFile(bodyPath, 'utf8');
    try {
      return { kind: 'json', content: JSON.stringify(JSON.parse(raw), null, 2) };
    } catch {
      return { kind: 'json', content: raw };
    }
  }

  if (ct.startsWith('text/') || ct === '' || ct === 'application/xml') {
    const text = await readFile(bodyPath, 'utf8');
    // If it smells like HTML despite the content-type, treat it as HTML.
    if (/<html[\s>]/i.test(text.slice(0, 2000))) {
      return htmlToMarkdown(text, url);
    }
    return { kind: 'text', content: text };
  }

  // Unknown / binary: let the caller persist it.
  return null;
}
