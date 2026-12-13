/**
 * Shared type definitions for research_mcp.
 */

/** Which retrieval strategy successfully returned content. */
export type RetrievalMethod = 'curl' | 'wget' | 'scrapling' | 'chrome';

/** The kind of content that was retrieved, after sniffing. */
export type ContentKind = 'html' | 'markdown' | 'text' | 'json' | 'pdf' | 'binary';

/** Raw result of a single fetch attempt, before extraction. */
export interface RawFetch {
  /** Strategy that produced this result. */
  method: RetrievalMethod;
  /** Final URL after redirects (best-effort; equals request URL for some methods). */
  finalUrl: string;
  /** HTTP status code, when the method exposes one (0 if unknown). */
  status: number;
  /** Reported MIME type, lowercased, parameters stripped (e.g. "text/html"). */
  contentType: string;
  /** Absolute path to the file holding the response body on disk. */
  bodyPath: string;
  /** Size of the body in bytes. */
  bytes: number;
}

/** Fully processed retrieval result returned to the caller. */
export interface FetchResult {
  url: string;
  finalUrl: string;
  method: RetrievalMethod;
  status: number;
  contentType: string;
  kind: ContentKind;
  /** Extracted, model-ready content (Markdown for HTML, text for text, etc.). */
  content: string;
  /** Document title where one could be extracted. */
  title?: string;
  /** Path on disk for binary payloads (e.g. PDFs) that were saved but not parsed. */
  savedPath?: string;
  bytes: number;
  /** Non-fatal notes about how retrieval proceeded (escalations, truncation, etc.). */
  notes: string[];
}
