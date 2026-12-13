/**
 * The gateway's two listeners: a filtering HTTP proxy (the only way out) and a
 * TCP forwarder (the only way in).
 */

import {
  createServer as createHttpServer,
  request as httpRequest,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type OutgoingHttpHeaders,
  type Server as HttpServer,
  type ServerResponse,
} from 'node:http';
import { connect, createServer as createTcpServer, type BlockList, type Server, type Socket } from 'node:net';
import { pipeline, type Duplex } from 'node:stream';
import { logger } from '../logger.js';
import { EgressRefused, isAllowListed, resolveAllowed, systemLookup, type Lookup } from './policy.js';

const CONNECT_TIMEOUT_MS = 30_000;
/** The proxy's connections carry one page load at a time, bounded by the 150 s retrieval limit. */
const PROXY_IDLE_TIMEOUT_MS = 2 * 60_000;
/** A tool call can be silent for as long as the retrieval limit before it answers. */
const FORWARD_IDLE_TIMEOUT_MS = 5 * 60_000;
/** The wait for the far side to take the last bytes once the near side has closed. */
const DRAIN_TIMEOUT_MS = 2_000;
const MAX_CONNECTIONS = 256; // per listener
/** One peer's share of the forwarder, so that no single address can fill it. */
const MAX_CONNECTIONS_PER_PEER = 64;

/** host:port, with IPv6 in brackets. Nothing else: no userinfo, path or zone id. */
const AUTHORITY = /^(\[[0-9a-fA-F:.]+\]|[A-Za-z0-9._-]+):(\d{1,5})$/;

export function parseAuthority(value: string): { host: string; port: number } | undefined {
  const match = AUTHORITY.exec(value);
  if (!match) return undefined;
  const port = Number(match[2]);
  if (port < 1 || port > 65535) return undefined;
  return { host: match[1]!.replace(/^\[|\]$/g, ''), port };
}

/** Pass bytes both ways between two sockets until both are done or either fails. */
function splice(a: Duplex, b: Duplex): void {
  for (const [from, to] of [[a, b], [b, a]] as const) {
    from.on('error', () => to.destroy());
    // Flush what is already queued for the other side, then drop it. A far side that has stopped
    // reading must not keep the connection for ever.
    from.on('close', () => {
      const drain = setTimeout(() => to.destroy(), DRAIN_TIMEOUT_MS);
      drain.unref();
      to.end(() => {
        clearTimeout(drain);
        to.destroy();
      });
    });
    from.pipe(to);
  }
}

/** Connect to a socket address, failing after CONNECT_TIMEOUT_MS. */
function dial(host: string, port: number, idleMs: number): Promise<Socket> {
  return new Promise((done, fail) => {
    const socket = connect({ host, port, allowHalfOpen: true });
    const timer = setTimeout(() => socket.destroy(new Error('connect timeout')), CONNECT_TIMEOUT_MS);
    socket.on('error', (error) => {
      clearTimeout(timer);
      fail(error);
    });
    socket.once('connect', () => {
      clearTimeout(timer);
      socket.setTimeout(idleMs, () => socket.destroy());
      done(socket);
    });
  });
}

export interface ProxyOptions {
  allowHosts: string[];
  lookup?: Lookup;
  deny?: BlockList;
  lookupTimeoutMs?: number;
}

type Options = ProxyOptions & { lookup: Lookup };

/** Ports 80 and 443 only, unless the host is allow-listed. Returns the address to connect to. */
async function admit(host: string, port: number, opts: Options): Promise<string> {
  if (port !== 80 && port !== 443 && !isAllowListed(host, opts.allowHosts, port)) {
    throw new EgressRefused(`port ${port} not allowed`);
  }
  return resolveAllowed(host, { ...opts, port });
}

/** The status for a request that was not admitted. Logs the host and reason, nothing else. */
function failureStatus(host: string, error: unknown): number {
  if (!(error instanceof EgressRefused)) return 502;
  logger.warn('Egress refused', { host, reason: error.message });
  return 403;
}

const REASONS: Record<number, string> = {
  400: 'Bad Request',
  403: 'Forbidden',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
};

function replyRaw(socket: Duplex, status: number): void {
  socket.end(`HTTP/1.1 ${status} ${REASONS[status]}\r\ncontent-length: 0\r\nconnection: close\r\n\r\n`, () =>
    socket.destroy(),
  );
}

function reply(res: ServerResponse, status: number): void {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  res.writeHead(status, { 'content-type': 'text/plain', connection: 'close' }).end(`${REASONS[status]}\n`);
}

const HOP_BY_HOP = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
];

/** Headers that may cross the proxy. Content-Length stays even if Connection names it: it frames the body. */
function endToEnd(headers: IncomingHttpHeaders): OutgoingHttpHeaders {
  const listed = String(headers.connection ?? '')
    .split(',')
    .map((name) => name.trim().toLowerCase())
    .filter((name) => name !== 'content-length');
  const drop = new Set([...HOP_BY_HOP, ...listed]);
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !drop.has(name)));
}

/** An absolute-form request: `GET http://host/path`. Redirects go back to the client unfollowed. */
async function forwardRequest(req: IncomingMessage, res: ServerResponse, opts: Options): Promise<void> {
  const url = URL.canParse(req.url ?? '') ? new URL(req.url!) : undefined;
  // HTTPS goes through CONNECT, never absolute-form.
  if (url?.protocol !== 'http:') return reply(res, 400);

  const host = url.hostname.replace(/^\[|\]$/g, '');
  const port = Number(url.port || 80);
  let address: string;
  try {
    address = await admit(host, port, opts);
  } catch (error) {
    return reply(res, failureStatus(host, error));
  }
  if (res.destroyed) return;

  const headers = endToEnd(req.headers);
  headers.host = url.host; // from the target, never the client's Host header
  // Without this a chunked GET body would be written unframed.
  if (req.headers['transfer-encoding']) headers['transfer-encoding'] = 'chunked';

  const upstream = httpRequest({
    host: address,
    port,
    method: req.method,
    path: url.pathname + url.search,
    headers,
    setHost: false,
    agent: false,
  });
  upstream.setTimeout(PROXY_IDLE_TIMEOUT_MS, () => upstream.destroy(new Error('idle timeout')));
  // The idle timeout above starts only once a socket exists; this one bounds the connection itself.
  const connectTimer = setTimeout(() => upstream.destroy(new Error('connect timeout')), CONNECT_TIMEOUT_MS);
  upstream.once('socket', (socket) => {
    if (!socket.connecting) clearTimeout(connectTimer);
    else socket.once('connect', () => clearTimeout(connectTimer));
  });
  upstream.once('close', () => clearTimeout(connectTimer));
  upstream.on('response', (from) => {
    try {
      res.writeHead(from.statusCode ?? 502, endToEnd(from.headers));
    } catch {
      // A status or header that cannot be relayed.
      upstream.destroy();
      return reply(res, 502);
    }
    pipeline(from, res, () => {});
  });
  upstream.on('error', () => reply(res, 502));
  upstream.on('close', () => {
    if (!res.headersSent && !res.destroyed) reply(res, 502); // e.g. an unrequested protocol upgrade
  });
  res.on('close', () => upstream.destroy());
  req.pipe(upstream);
}

/** `CONNECT host:port`: an opaque tunnel, admitted by host and port. */
async function tunnel(req: IncomingMessage, client: Duplex, head: Buffer, opts: Options): Promise<void> {
  const target = parseAuthority(req.url ?? '');
  if (!target) return replyRaw(client, 400);

  let upstream: Socket;
  try {
    upstream = await dial(await admit(target.host, target.port, opts), target.port, PROXY_IDLE_TIMEOUT_MS);
  } catch (error) {
    return replyRaw(client, failureStatus(target.host, error));
  }
  if (client.destroyed) {
    upstream.destroy();
    return;
  }
  client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
  if (head.length) upstream.write(head);
  splice(client, upstream);
}

export function createProxy(options: ProxyOptions): HttpServer {
  const opts: Options = { lookup: systemLookup, ...options };

  const server = createHttpServer((req, res) => {
    forwardRequest(req, res, opts).catch((error: unknown) => {
      logger.error('Proxy request failed', error instanceof Error ? error.name : 'unknown');
      reply(res, 500);
    });
  });

  server.on('connect', (req: IncomingMessage, client: Duplex, head: Buffer) => {
    // A reset during the lookup must not take the process down.
    client.on('error', () => client.destroy());
    tunnel(req, client, head, opts).catch((error: unknown) => {
      logger.error('Proxy tunnel failed', error instanceof Error ? error.name : 'unknown');
      client.destroy();
    });
  });

  server.maxConnections = MAX_CONNECTIONS;
  return server;
}

/** Forward every connection to one fixed target. No policy: the target is configuration. */
export function createForwarder(target: { host: string; port: number }, limits: { maxPerPeer?: number } = {}): Server {
  const maxPerPeer = limits.maxPerPeer ?? MAX_CONNECTIONS_PER_PEER;
  const perPeer = new Map<string, number>();

  const server = createTcpServer({ allowHalfOpen: true }, (client) => {
    const peer = client.remoteAddress ?? 'unknown';
    const held = perPeer.get(peer) ?? 0;
    if (held >= maxPerPeer) {
      logger.warn('Forward refused', { reason: 'too many connections from one peer' });
      client.destroy();
      return;
    }
    perPeer.set(peer, held + 1);
    client.once('close', () => {
      const left = (perPeer.get(peer) ?? 1) - 1;
      if (left <= 0) perPeer.delete(peer);
      else perPeer.set(peer, left);
    });

    const early = (): void => void client.destroy();
    client.on('error', early);
    client.setTimeout(FORWARD_IDLE_TIMEOUT_MS, early);
    dial(target.host, target.port, FORWARD_IDLE_TIMEOUT_MS).then(
      (upstream) => {
        if (client.destroyed) upstream.destroy();
        else splice(client, upstream);
      },
      (error: unknown) => {
        logger.warn('Forward failed', { reason: (error as NodeJS.ErrnoException).code ?? 'connect failed' });
        client.destroy();
      },
    );
  });
  server.maxConnections = MAX_CONNECTIONS;
  return server;
}
