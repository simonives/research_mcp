/**
 * Streamable HTTP transport for the server profile.
 *
 * Stateless: every POST /mcp gets its own McpServer and transport, so clients
 * share no session state. Every request needs the API key in `x-api-key`.
 */

import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer as createHttpServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { logger } from './logger.js';
import { createServer } from './server.js';

const MAX_BODY_BYTES = 1024 * 1024;

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

/** An error response. The connection closes, so any unread body is dropped with it. */
function reject(res: ServerResponse, status: number, message: string, headers: Record<string, string> = {}): void {
  res.writeHead(status, { 'content-type': 'application/json', connection: 'close', ...headers });
  res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: status === 400 ? -32700 : -32000, message }, id: null }));
}

/** The request body, or undefined if it is over the limit. An oversized body is drained, not kept. */
async function readBody(req: IncomingMessage): Promise<string | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
  }
  return size > MAX_BODY_BYTES ? undefined : Buffer.concat(chunks).toString('utf8');
}

async function handle(req: IncomingMessage, res: ServerResponse, expected: Buffer): Promise<void> {
  if (req.url?.split('?')[0] !== '/mcp') return reject(res, 404, 'Not found');

  const key = req.headers['x-api-key'];
  if (typeof key !== 'string' || !timingSafeEqual(digest(key), expected)) return reject(res, 401, 'Unauthorised');

  // Stateless: there is no session to stream from or to delete.
  if (req.method !== 'POST') return reject(res, 405, 'Method not allowed', { allow: 'POST' });

  const raw = await readBody(req);
  if (raw === undefined) return reject(res, 413, 'Request body too large');

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reject(res, 400, 'Parse error');
  }

  const server = createServer('server');
  // No session ID generator: stateless mode.
  const transport = new StreamableHTTPServerTransport();
  res.on('close', () => {
    void transport.close();
    void server.close();
  });
  // The SDK's optional callbacks do not satisfy exactOptionalPropertyTypes.
  await server.connect(transport as Transport);
  await transport.handleRequest(req, res, body);
}

export async function startHttp(opts: { apiKey: string; port: number; host: string }): Promise<Server> {
  if (!opts.apiKey.trim()) throw new Error('An API key is required to serve over HTTP (set RESEARCH_MCP_API_KEY)');
  const expected = digest(opts.apiKey);

  const http = createHttpServer((req, res) => {
    handle(req, res, expected).catch((error: unknown) => {
      logger.error('HTTP request failed', error instanceof Error ? error.message : String(error));
      if (res.headersSent) res.destroy();
      else reject(res, 500, 'Internal server error');
    });
  });

  await new Promise<void>((resolve, fail) => {
    http.once('error', fail);
    http.listen(opts.port, opts.host, () => {
      http.off('error', fail);
      resolve();
    });
  });
  return http;
}
