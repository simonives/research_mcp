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
const CLOSE_GRACE_MS = 1_000;
/** A key shorter than this can be guessed; 32 characters is 128 bits even if typed as hex. */
export const MIN_API_KEY_LENGTH = 32;
/** The time a client has to send its headers, and its whole request. MCP requests are small. */
const HEADERS_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 30_000;
/** Failed attempts are logged at once, then summarised no more than this often. */
const AUTH_LOG_INTERVAL_MS = 10_000;

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

/** Records failed authentications for one server, without the key that was sent. */
function createAuthLog(): (req: IncomingMessage) => void {
  let lastLog = 0;
  let failuresSinceLog = 0;
  return (req) => {
    failuresSinceLog += 1;
    const now = Date.now();
    if (now - lastLog < AUTH_LOG_INTERVAL_MS) return;
    lastLog = now;
    // The peer is the gateway's address, not the client's, because the gateway forwards raw TCP.
    logger.warn('Authentication failed', { attempts: failuresSinceLog, peer: req.socket.remoteAddress });
    failuresSinceLog = 0;
  };
}

/** An error response. Closes the connection and drops any unread body after a brief flush window. */
function sendError(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  message: string,
  headers: Record<string, string> = {},
): void {
  // `connection: close` makes Node close the socket as soon as the response is written. With body
  // still unread that resets the connection and the client can lose the response, so in that case
  // the header is left off and the socket is destroyed after the grace period below.
  res.writeHead(status, {
    'content-type': 'application/json',
    ...(req.complete ? { connection: 'close' } : {}),
    ...headers,
  });
  // Taken from the request: Node detaches `res.socket` before the `end` callback runs.
  const { socket } = req;
  res.end(
    JSON.stringify({ jsonrpc: '2.0', error: { code: status === 400 ? -32700 : -32000, message }, id: null }),
    () => {
      if (req.complete || socket.destroyed) return;
      const timer = setTimeout(() => socket.destroy(), CLOSE_GRACE_MS);
      timer.unref();
      socket.once('close', () => clearTimeout(timer));
    },
  );
}

/** The request body, or undefined if it exceeds MAX_BODY_BYTES. Stops reading as soon as the limit is passed. */
function readBody(req: IncomingMessage): Promise<string | undefined> {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    req.pause();
    return Promise.resolve(undefined);
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const finish = (action: () => void): void => {
      if (settled) return;
      settled = true;
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('close', onClose);
      action();
    };
    const onData = (chunk: Buffer | string): void => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      size += buf.length;
      if (size > MAX_BODY_BYTES) {
        req.pause();
        finish(() => resolve(undefined));
        return;
      }
      chunks.push(buf);
    };
    const onEnd = (): void => finish(() => resolve(Buffer.concat(chunks).toString('utf8')));
    const onError = (error: Error): void => finish(() => reject(error));
    const onClose = (): void => {
      if (!req.complete) finish(() => reject(new Error('Request aborted')));
    };
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('close', onClose);
  });
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  expected: Buffer,
  recordAuthFailure: (req: IncomingMessage) => void,
): Promise<void> {
  if (req.url?.split('?')[0] !== '/mcp') return sendError(req, res, 404, 'Not found');

  const key = req.headers['x-api-key'];
  if (typeof key !== 'string' || !timingSafeEqual(digest(key), expected)) {
    recordAuthFailure(req);
    return sendError(req, res, 401, 'Unauthorised');
  }

  // Stateless: there is no session to stream from or to delete.
  if (req.method !== 'POST') return sendError(req, res, 405, 'Method not allowed', { allow: 'POST' });

  const raw = await readBody(req);
  if (raw === undefined) return sendError(req, res, 413, 'Request body too large');

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return sendError(req, res, 400, 'Parse error');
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
  if (opts.apiKey.length < MIN_API_KEY_LENGTH) {
    throw new Error(`The API key must be at least ${MIN_API_KEY_LENGTH} characters long`);
  }
  const expected = digest(opts.apiKey);

  const recordAuthFailure = createAuthLog();
  const http = createHttpServer((req, res) => {
    handle(req, res, expected, recordAuthFailure).catch((error: unknown) => {
      logger.error('HTTP request failed', error instanceof Error ? error.message : String(error));
      if (res.headersSent) res.destroy();
      else sendError(req, res, 500, 'Internal server error');
    });
  });

  http.headersTimeout = HEADERS_TIMEOUT_MS;
  http.requestTimeout = REQUEST_TIMEOUT_MS;

  await new Promise<void>((resolve, fail) => {
    http.once('error', fail);
    http.listen(opts.port, opts.host, () => {
      http.off('error', fail);
      resolve();
    });
  });
  return http;
}
