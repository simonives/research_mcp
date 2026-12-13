import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer as createHttpServer, request, type IncomingHttpHeaders, type OutgoingHttpHeaders, type RequestListener } from 'node:http';
import { connect, createServer as createTcpServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { fileURLToPath } from 'node:url';
import { parseDenyCidrs, resolveAllowed, type Lookup } from '../src/gateway/policy.js';
import { createForwarder, createProxy } from '../src/gateway/proxy.js';
import { isBlockedAddress } from '../src/lib/url-policy.js';

// Loopback only: no test may resolve a real name or connect to a public address.
const names: Record<string, string[]> = {
  'private.test': ['10.0.0.1'],
  'mixed.test': ['93.184.215.14', '10.0.0.1'],
  'public.test': ['93.184.215.14'],
  'dual.test': ['2606:4700:4700::1111', '93.184.215.14'],
  'empty.test': [],
  'origin.test': ['127.0.0.1'],
};

function fakeLookup(calls: string[] = []): Lookup {
  return async (host) => {
    calls.push(host);
    const found = names[host];
    if (!found) throw Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: 'ENOTFOUND' });
    return found.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
  };
}

/** Listen on a loopback port and tear everything down, open sockets included, after the test. */
async function listen(t: TestContext, server: Server): Promise<number> {
  const sockets = new Set<Socket>();
  server.on('connection', (s: Socket) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => {
    for (const s of sockets) s.destroy();
    server.close();
  });
  return (server.address() as AddressInfo).port;
}

function origin(t: TestContext, handler: RequestListener): Promise<number> {
  return listen(t, createHttpServer(handler));
}

function proxy(t: TestContext, opts: { allowHosts?: string[]; calls?: string[] } = {}): Promise<number> {
  return listen(t, createProxy({ allowHosts: opts.allowHosts ?? [], lookup: fakeLookup(opts.calls) }));
}

interface Reply {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

function via(
  port: number,
  target: string,
  opts: { method?: string; headers?: OutgoingHttpHeaders; body?: string } = {},
): Promise<Reply> {
  return new Promise((done, fail) => {
    const req = request(
      { host: '127.0.0.1', port, path: target, method: opts.method ?? 'GET', headers: opts.headers ?? {}, agent: false },
      (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => done({ status: res.statusCode ?? 0, headers: res.headers, body }));
        res.on('error', fail);
      },
    );
    req.on('error', fail);
    req.end(opts.body);
  });
}

function tunnel(port: number, target: string): Promise<{ status: number; socket: Socket }> {
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port, method: 'CONNECT', path: target, agent: false });
    req.on('connect', (res, socket) => done({ status: res.statusCode ?? 0, socket: socket as Socket }));
    req.on('error', fail);
    req.end();
  });
}

function readAll(socket: Socket): Promise<string> {
  return new Promise((done, fail) => {
    let data = '';
    socket.on('data', (chunk) => (data += chunk));
    socket.on('end', () => done(data));
    socket.on('error', fail);
  });
}

test('an IPv4 address with a zone suffix is blocked', () => {
  assert.equal(isBlockedAddress('1.1.1.1%x'), true);
  assert.equal(isBlockedAddress('1.1.1.1%'), true);
  assert.equal(isBlockedAddress('2606:4700:4700::1111%en0'), false);
});

test('resolveAllowed rejects private, mixed, empty and literal private hosts', async () => {
  const opts = { allowHosts: [], lookup: fakeLookup() };
  for (const host of ['private.test', 'mixed.test', 'empty.test', '']) {
    await assert.rejects(resolveAllowed(host, opts), { name: 'EgressRefused' }, host);
  }
  for (const host of ['127.0.0.1', '10.0.0.1', '[::1]', '::ffff:127.0.0.1']) {
    await assert.rejects(resolveAllowed(host, opts), { name: 'EgressRefused' }, host);
  }
});

test('resolveAllowed returns the address of a public host', async () => {
  const opts = { allowHosts: [], lookup: fakeLookup() };
  assert.equal(await resolveAllowed('public.test', opts), '93.184.215.14');
  assert.equal(await resolveAllowed('PUBLIC.test.', opts), '93.184.215.14');
  assert.equal(await resolveAllowed('dual.test', opts), '93.184.215.14', 'IPv4 preferred');
  assert.equal(await resolveAllowed('1.1.1.1', opts), '1.1.1.1');
});

test('resolveAllowed lets an allow-listed name, and only that name, be private', async () => {
  const opts = { allowHosts: ['Private.Test'], lookup: fakeLookup() };
  assert.equal(await resolveAllowed('private.test', opts), '10.0.0.1');
  await assert.rejects(resolveAllowed('mixed.test', opts), { name: 'EgressRefused' });
});

test('CONNECT and absolute-form GET to a blocked target answer 403', async (t) => {
  const port = await proxy(t);
  for (const target of ['private.test', 'mixed.test', '127.0.0.1', '[::1]', '169.254.169.254']) {
    assert.equal((await via(port, `http://${target}/`)).status, 403, `GET ${target}`);
    const { status, socket } = await tunnel(port, `${target}:443`);
    socket.destroy();
    assert.equal(status, 403, `CONNECT ${target}`);
  }
});

test('only ports 80 and 443 are allowed for hosts that are not allow-listed', async (t) => {
  const calls: string[] = [];
  const port = await proxy(t, { calls });
  assert.equal((await via(port, 'http://public.test:22/')).status, 403);
  for (const target of ['public.test:22', 'public.test:8080']) {
    const { status, socket } = await tunnel(port, target);
    socket.destroy();
    assert.equal(status, 403, target);
  }
  assert.deepEqual(calls, []);
});

test('malformed targets are refused without a lookup', async (t) => {
  const calls: string[] = [];
  const port = await proxy(t, { calls });
  for (const target of ['/relative', 'https://public.test/', 'ftp://public.test/', 'http://']) {
    assert.equal((await via(port, target)).status, 400, target);
  }
  for (const target of ['public.test', 'public.test:0', 'public.test:65536', 'user@public.test:443', 'a/b:443']) {
    const { status, socket } = await tunnel(port, target);
    socket.destroy();
    assert.equal(status, 400, target);
  }
  assert.deepEqual(calls, []);
});

test('a name that does not resolve answers 502', async (t) => {
  const port = await proxy(t);
  assert.equal((await via(port, 'http://missing.test/')).status, 502);
  const { status, socket } = await tunnel(port, 'missing.test:443');
  socket.destroy();
  assert.equal(status, 502);
});

test('GET through an allow-listed name connects to the resolved address, resolved once', async (t) => {
  const seen: { url: string; headers: IncomingHttpHeaders }[] = [];
  const originPort = await origin(t, (req, res) => {
    seen.push({ url: req.url ?? '', headers: req.headers });
    res.writeHead(200, { 'x-origin': 'yes', connection: 'close, x-hop', 'x-hop': '1' }).end('hello');
  });
  const calls: string[] = [];
  const port = await proxy(t, { allowHosts: [`origin.test:${originPort}`], calls });
  const reply = await via(port, `http://origin.test:${originPort}/a?b=1`, {
    headers: { host: 'spoofed.test', 'proxy-authorization': 'x', connection: 'x-secret', 'x-secret': '1', 'x-keep': '2' },
  });
  assert.equal(reply.status, 200);
  assert.equal(reply.body, 'hello');
  assert.equal(reply.headers['x-origin'], 'yes');
  assert.equal(reply.headers['x-hop'], undefined);
  assert.equal(seen[0]?.url, '/a?b=1');
  assert.equal(seen[0]?.headers.host, `origin.test:${originPort}`);
  assert.equal(seen[0]?.headers['proxy-authorization'], undefined);
  assert.equal(seen[0]?.headers['x-secret'], undefined);
  assert.equal(seen[0]?.headers['x-keep'], '2');
  assert.deepEqual(calls, ['origin.test']);
});

test('request bodies keep their framing', async (t) => {
  const bodies: string[] = [];
  const originPort = await origin(t, (req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      bodies.push(body);
      res.end();
    });
  });
  const port = await proxy(t, { allowHosts: [`origin.test:${originPort}`] });
  const target = `http://origin.test:${originPort}/`;
  await via(port, target, { method: 'POST', body: 'posted' });
  await via(port, target, { headers: { 'transfer-encoding': 'chunked' }, body: 'chunked' });
  await via(port, target, { headers: { 'content-length': '6', connection: 'content-length' }, body: 'listed' });
  assert.deepEqual(bodies, ['posted', 'chunked', 'listed']);
});

test('a redirect reaches the client, and following it answers 403', async (t) => {
  const originPort = await origin(t, (_req, res) => {
    res.writeHead(302, { location: 'http://127.0.0.1/' }).end();
  });
  const port = await proxy(t, { allowHosts: [`origin.test:${originPort}`] });
  const first = await via(port, `http://origin.test:${originPort}/`);
  assert.equal(first.status, 302);
  assert.equal(first.headers.location, 'http://127.0.0.1/');
  assert.equal((await via(port, first.headers.location!)).status, 403);
});

test('CONNECT to an allow-listed name passes bytes both ways', async (t) => {
  const echoPort = await listen(t, createTcpServer((s) => s.pipe(s)));
  const calls: string[] = [];
  const port = await proxy(t, { allowHosts: [`origin.test:${echoPort}`], calls });
  const { status, socket } = await tunnel(port, `origin.test:${echoPort}`);
  assert.equal(status, 200);
  const received = readAll(socket);
  socket.end('ping');
  assert.equal(await received, 'ping');
  assert.deepEqual(calls, ['origin.test']);
});

test('an unreachable or invalid origin answers 502 and the proxy survives', async (t) => {
  const closed = createTcpServer();
  await new Promise<void>((done) => closed.listen(0, '127.0.0.1', done));
  const deadPort = (closed.address() as AddressInfo).port;
  await new Promise((done) => closed.close(done));
  const badPort = await listen(t, createTcpServer((s) => {
    s.once('data', () => s.end('HTTP/1.1 099 Nope\r\ncontent-length: 0\r\n\r\n'));
  }));
  const port = await proxy(t, { allowHosts: [`origin.test:${deadPort}`, `origin.test:${badPort}`] });
  assert.equal((await via(port, `http://origin.test:${deadPort}/`)).status, 502);
  const { status, socket } = await tunnel(port, `origin.test:${deadPort}`);
  socket.destroy();
  assert.equal(status, 502);
  assert.equal((await via(port, `http://origin.test:${badPort}/`)).status, 502);
  assert.equal((await via(port, 'http://private.test/')).status, 403);
});

test('refusals are logged with host and reason, never the path, query or credentials', async (t) => {
  const port = await proxy(t);
  let log = '';
  t.mock.method(process.stderr, 'write', (chunk: string | Uint8Array) => {
    log += String(chunk);
    return true;
  });
  await via(port, 'http://user:hunter2@private.test/secret-path?token=abc');
  await via(port, 'https://public.test/secret-path?token=abc');
  t.mock.restoreAll();
  assert.match(log, /private\.test/);
  assert.match(log, /reason/);
  assert.doesNotMatch(log, /secret-path|token|abc|hunter2/);
});

test('the forwarder passes bytes both ways', async (t) => {
  const targetPort = await listen(t, createTcpServer((s) => {
    s.on('data', (chunk) => s.end(`got ${String(chunk)}`));
  }));
  const port = await listen(t, createForwarder({ host: '127.0.0.1', port: targetPort }));
  const socket = connect(port, '127.0.0.1');
  const received = readAll(socket);
  socket.write('hello');
  assert.equal(await received, 'got hello');
});

test('the forwarder closes the client when the target is down, and survives', async (t) => {
  const closed = createTcpServer();
  await new Promise<void>((done) => closed.listen(0, '127.0.0.1', done));
  const deadPort = (closed.address() as AddressInfo).port;
  await new Promise((done) => closed.close(done));
  const port = await listen(t, createForwarder({ host: '127.0.0.1', port: deadPort }));
  for (let i = 0; i < 2; i++) {
    const socket = connect(port, '127.0.0.1');
    socket.on('error', () => {});
    socket.resume();
    await new Promise((done) => socket.on('close', done));
  }
});

test('isBlockedAddress blocks anything that is not an IP address', () => {
  for (const ip of ['2606:4700::1%a%b', '2606:4700::1%a b', '2606:4700::1%']) {
    assert.equal(isBlockedAddress(ip), true, ip);
  }
});

const DENY = '93.184.215.0/24, 2606:4700::/32';

test('resolveAllowed refuses any answer inside a denied range', async () => {
  const answers: Record<string, string[]> = {
    'v4.test': ['93.184.215.14'],
    'v6.test': ['2606:4700:4700::1111'],
    'mixed.test': ['1.1.1.1', '93.184.215.14'],
    'mapped.test': ['::ffff:93.184.215.14'],
    'nat64.test': ['64:ff9b::5db8:d70e'],
    'zoned.test': ['2606:4700:4700::1111%eth0'],
    'other.test': ['1.1.1.1'],
  };
  const lookup: Lookup = async (host) => (answers[host] ?? []).map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
  const deny = parseDenyCidrs(DENY);
  for (const host of ['v4.test', 'v6.test', 'mixed.test', 'mapped.test', 'nat64.test', 'zoned.test', '93.184.215.14']) {
    await assert.rejects(resolveAllowed(host, { allowHosts: [], lookup, deny }), { name: 'EgressRefused' }, host);
  }
  assert.equal(await resolveAllowed('other.test', { allowHosts: [], lookup, deny }), '1.1.1.1');
  assert.equal(await resolveAllowed('v4.test', { allowHosts: ['v4.test'], lookup, deny }), '93.184.215.14');
});

test('parseDenyCidrs accepts an empty list and rejects malformed entries', () => {
  assert.equal(parseDenyCidrs('').rules.length, 0);
  assert.equal(parseDenyCidrs(' 93.184.215.0/24 , ').rules.length, 1);
  for (const entry of ['93.184.215.14', '93.184.215.0/33', '2606:4700::/129', '93.184.215.0/', '/24', 'host.test/24',
    '93.184.215.0/24/1', '93.184.215.0/-1', '93.184.215.0/2x', 'fe80::%eth0/64', '93.184.215.0/24;1.1.1.0/24']) {
    assert.throws(() => parseDenyCidrs(`1.1.1.0/24,${entry}`), /EGRESS_DENY_CIDRS/, entry);
  }
});

test('a lookup that hangs is abandoned after 5 seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let state = 'pending';
  const result = resolveAllowed('slow.test', { allowHosts: [], lookup: () => new Promise(() => {}) }).then(
    () => (state = 'resolved'),
    (error: Error) => (state = error.message),
  );
  t.mock.timers.tick(4999);
  await new Promise(setImmediate);
  assert.equal(state, 'pending');
  t.mock.timers.tick(1);
  await new Promise(setImmediate);
  assert.equal(state, 'DNS lookup timed out');
  await result;
});

test('the proxy answers 502 when the lookup times out', { timeout: 5000 }, async (t) => {
  const port = await listen(t, createProxy({ allowHosts: [], lookup: () => new Promise(() => {}), lookupTimeoutMs: 20 }));
  assert.equal((await via(port, 'http://slow.test/')).status, 502);
  const { status, socket } = await tunnel(port, 'slow.test:443');
  socket.destroy();
  assert.equal(status, 502);
});

test('both listeners cap concurrent connections', () => {
  assert.equal(createProxy({ allowHosts: [] }).maxConnections, 256);
  assert.equal(createForwarder({ host: '127.0.0.1', port: 1 }).maxConnections, 256);
});

/**
 * Loaded into a spawned gateway: every listener binds 127.0.0.1 whatever was asked
 * (the request is reported on stderr), and nothing may connect off this machine.
 */
const LOOPBACK_ONLY = `data:text/javascript,${encodeURIComponent(`
  import { Server, Socket } from 'node:net';
  const listen = Server.prototype.listen;
  Server.prototype.listen = function (port, ...rest) {
    const host = typeof rest[0] === 'string' ? rest[0] : undefined;
    process.stderr.write('LISTEN ' + port + ' ' + (host ?? '*') + '\\n');
    if (typeof rest[0] !== 'function') rest.shift();
    return listen.call(this, port, '127.0.0.1', ...rest);
  };
  const connect = Socket.prototype.connect;
  Socket.prototype.connect = function (...args) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const host = typeof first === 'object' ? first.host : args[1];
    if (host && host !== '127.0.0.1') {
      process.nextTick(() => this.destroy(new Error('non-loopback connect refused by the test')));
      return this;
    }
    return connect.apply(this, args);
  };
`)}`;

function gatewayArgs(env: Record<string, string>) {
  return {
    args: ['--import', 'tsx', '--import', LOOPBACK_ONLY, fileURLToPath(new URL('../src/gateway/main.ts', import.meta.url))],
    options: {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { PATH: process.env['PATH'], TMPDIR: process.env['TMPDIR'], ...env },
    },
  };
}

test('the gateway refuses to start with a missing or invalid configuration', () => {
  const valid = { GATEWAY_LISTEN_PORT: '1', GATEWAY_TARGET: 'research:80' };
  for (const [env, expected] of [
    [{}, /GATEWAY_LISTEN_PORT/],
    [{ GATEWAY_LISTEN_PORT: '70000' }, /GATEWAY_LISTEN_PORT/],
    [{ GATEWAY_LISTEN_PORT: '1' }, /GATEWAY_TARGET/],
    [{ GATEWAY_LISTEN_PORT: '1', GATEWAY_TARGET: 'research' }, /GATEWAY_TARGET/],
    [{ ...valid, GATEWAY_PROXY_PORT: 'x' }, /GATEWAY_PROXY_PORT/],
    [{ ...valid, EGRESS_DENY_CIDRS: '1.1.1.0/24,nonsense' }, /EGRESS_DENY_CIDRS/],
  ] as [Record<string, string>, RegExp][]) {
    const { args, options } = gatewayArgs(env);
    const run = spawnSync(process.execPath, args, { ...options, encoding: 'utf8', timeout: 5000 });
    assert.equal(run.status, 1, `${JSON.stringify(env)}: ${run.stderr}`);
    assert.match(run.stderr, expected);
    assert.doesNotMatch(run.stderr, /LISTEN /);
  }
});

async function freePort(): Promise<number> {
  const server = createTcpServer();
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  await new Promise((done) => server.close(done));
  return port;
}

/** Start the real entry point and wait until both listeners are up. Returns its stderr. */
async function startGatewayProcess(t: TestContext, env: Record<string, string>): Promise<string> {
  const { args, options } = gatewayArgs(env);
  const child = spawn(process.execPath, args, { ...options, stdio: ['ignore', 'ignore', 'pipe'] });
  t.after(() => void child.kill());
  let log = '';
  return new Promise((done, fail) => {
    child.stderr.on('data', (chunk) => {
      log += String(chunk);
      if (log.includes('Egress proxy listening') && log.includes('Forwarder listening')) done(log);
    });
    child.on('exit', (code) => fail(new Error(`gateway exited ${code}: ${log}`)));
  });
}

test('GATEWAY_PROXY_HOST binds the proxy only, and the deny list reaches it', { timeout: 15_000 }, async (t) => {
  const [proxyPort, listenPort] = [await freePort(), await freePort()];
  const log = await startGatewayProcess(t, {
    GATEWAY_PROXY_HOST: '127.0.0.1',
    GATEWAY_PROXY_PORT: String(proxyPort),
    GATEWAY_LISTEN_PORT: String(listenPort),
    GATEWAY_TARGET: 'research:80',
    EGRESS_DENY_CIDRS: '1.1.1.0/24',
  });
  assert.match(log, new RegExp(`LISTEN ${proxyPort} 127\\.0\\.0\\.1\n`));
  assert.match(log, new RegExp(`LISTEN ${listenPort} \\*\n`));
  assert.equal((await via(proxyPort, 'http://1.1.1.1/')).status, 403);
});

test('without GATEWAY_PROXY_HOST the proxy listens on every interface', { timeout: 15_000 }, async (t) => {
  const [proxyPort, listenPort] = [await freePort(), await freePort()];
  const log = await startGatewayProcess(t, {
    GATEWAY_PROXY_PORT: String(proxyPort),
    GATEWAY_LISTEN_PORT: String(listenPort),
    GATEWAY_TARGET: 'research:80',
  });
  assert.match(log, new RegExp(`LISTEN ${proxyPort} \\*\n`));
});
