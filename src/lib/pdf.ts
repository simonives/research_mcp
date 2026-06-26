/**
 * In-process PDF text extraction (pdfjs-dist).
 *
 * Text-only extraction — no rendering, so no native canvas dependency.
 * pdfjs is imported dynamically with a localised type so the rest of the
 * build never depends on its declaration resolution.
 */

import { readFile } from 'node:fs/promises';

interface PdfTextItem {
  str?: string;
}
interface PdfPage {
  getTextContent(): Promise<{ items: PdfTextItem[] }>;
}
interface PdfDoc {
  numPages: number;
  getPage(n: number): Promise<PdfPage>;
}
interface PdfModule {
  getDocument(src: { data: Uint8Array; useSystemFonts?: boolean; verbosity?: number }): {
    promise: Promise<PdfDoc>;
  };
}

export interface PdfText {
  text: string;
  pages: number;
  pagesExtracted: number;
}

const DEFAULT_MAX_PAGES = 60;

export async function extractPdfText(filePath: string, maxPages: number = DEFAULT_MAX_PAGES): Promise<PdfText> {
  let mod: PdfModule;
  try {
    mod = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfModule;
  } catch {
    throw new Error('PDF parsing needs pdfjs-dist. Install it with: npm install pdfjs-dist');
  }

  const data = new Uint8Array(await readFile(filePath));
  const doc = await mod.getDocument({ data, useSystemFonts: true, verbosity: 0 }).promise;

  const pagesToRead = Math.min(doc.numPages, maxPages);
  const parts: string[] = [];
  for (let i = 1; i <= pagesToRead; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    parts.push(content.items.map((it) => it.str ?? '').join(' '));
  }

  return {
    text: parts.join('\n\n').replace(/[ \t]+\n/g, '\n').trim(),
    pages: doc.numPages,
    pagesExtracted: pagesToRead,
  };
}
