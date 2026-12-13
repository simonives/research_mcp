import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import { connect as tcpConnect, type AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { startHttp } from '../src/http.js';

const apiKey = randomBytes(24).toString('hex');
let server: Server;
let base: string;

before(async () => {
  server = await startHttp({ apiKey, port: 0, host: '127.0.0.1' });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server?.closeAllConnections();
  server?.close();
});

const initialize = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '0' } },
});

function post(body: BodyInit, key: string | undefined = apiKey): Promise<Response> {
  return fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(key === undefined ? {} : { 'x-api-key': key }),
    },
    body,
    duplex: 'half',
  } as RequestInit);
}

async function connect(): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
    requestInit: { headers: { 'x-api-key': apiKey } },
  });
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(transport as Transport);
  return client;
}

test('startHttp refuses an empty or blank API key', async () => {
  for (const key of ['', '   ']) {
    await assert.rejects(startHttp({ apiKey: key, port: 0, host: '127.0.0.1' }), /API key/);
  }
});

test('POST /mcp without a key, or with a wrong one, is 401', async () => {
  for (const key of [null, '', 'wrong', `${apiKey}x`, apiKey.slice(0, -1)]) {
    const response = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(key === null ? {} : { 'x-api-key': key }) },
      body: initialize,
    });
    assert.equal(response.status, 401, `key ${String(key)}`);
    await response.arrayBuffer();
  }
});

test('a client with the key lists 22 tools', async () => {
  const client = await connect();
  assert.equal((await client.listTools()).tools.length, 22);
  await client.close();
});

test('two clients can call a tool at the same time', async () => {
  const clients = await Promise.all([connect(), connect()]);
  const results = await Promise.all(
    clients.map((c) => c.callTool({ name: 'scope-question', arguments: { idea: 'do four-day weeks reduce burnout' } })),
  );
  for (const result of results) {
    assert.notEqual(result.isError, true);
    assert.match((result.content as { text: string }[])[0]!.text, /FINER/);
  }
  await Promise.all(clients.map((c) => c.close()));
});

test('other paths are 404', async () => {
  const response = await fetch(`${base}/other`);
  assert.equal(response.status, 404);
});

test('stateless: GET and DELETE on /mcp are 405', async () => {
  for (const method of ['GET', 'DELETE']) {
    const response = await fetch(`${base}/mcp`, { method, headers: { 'x-api-key': apiKey } });
    assert.equal(response.status, 405, method);
    await response.arrayBuffer();
  }
});

test('a body over 1 MiB is 413, declared or chunked', async () => {
  const big = 'x'.repeat(1024 * 1024 + 1);
  assert.equal((await post(big)).status, 413);
  const chunked = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(big));
      controller.close();
    },
  });
  assert.equal((await post(chunked)).status, 413);
});

test('an oversized chunked body gets 413 without draining to EOF', { timeout: 5_000 }, async () => {
  const chunk = new Uint8Array(64 * 1024);
  const cap = 32 * 1024 * 1024;
  let pulled = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (pulled >= cap) {
        controller.close();
        return;
      }
      pulled += chunk.length;
      controller.enqueue(chunk);
    },
  });
  const response = await post(stream);
  assert.equal(response.status, 413);
  await response.arrayBuffer();
  assert.ok(pulled < cap, `expected server to stop before draining ${cap} bytes (pulled ${pulled})`);
});

test('a body that is not JSON is 400', async () => {
  assert.equal((await post('{nope')).status, 400);
});

// --- the entry point ---

const ENTRY = fileURLToPath(new URL('../src/index.ts', import.meta.url));
// Reports any attempt to open a listening socket, on stderr.
const LISTEN_SPY = `data:text/javascript,${encodeURIComponent(
  "import net from 'node:net'; const listen = net.Server.prototype.listen;" +
    "net.Server.prototype.listen = function (...args) { process.stderr.write('LISTEN-CALLED\\n'); return listen.apply(this, args); };",
)}`;

function start(env: Record<string, string>): { child: ChildProcessWithoutNullStreams; stderr: () => string } {
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('RESEARCH_MCP_')));
  const child = spawn(process.execPath, ['--import', 'tsx', '--import', LISTEN_SPY, ENTRY], {
    env: { ...inherited, ...env },
  });
  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
  return { child, stderr: () => stderr };
}

function exitCode(child: ChildProcessWithoutNullStreams): Promise<number | null> {
  const timer = setTimeout(() => child.kill(), 15_000);
  return new Promise((resolve) =>
    child.once('close', (code) => {
      clearTimeout(timer);
      resolve(code);
    }),
  );
}

test('local profile speaks stdio and never listens', async () => {
  const { child, stderr } = start({ RESEARCH_MCP_PROFILE: 'local', RESEARCH_MCP_API_KEY: apiKey });
  let stdout = '';
  const answered = new Promise<void>((resolve) =>
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
      if (stdout.includes('\n')) resolve();
    }),
  );
  const exited = exitCode(child);
  child.stdin.write(`${initialize}\n`);
  await Promise.race([answered, exited]);
  child.stdin.end();
  await exited;
  assert.equal(JSON.parse(stdout.trim()).id, 1);
  assert.doesNotMatch(stderr(), /LISTEN-CALLED/);
});

test('server profile binds RESEARCH_MCP_HOST and does not log the key', async () => {
  const { child, stderr } = start({
    RESEARCH_MCP_PROFILE: 'server',
    RESEARCH_MCP_API_KEY: apiKey,
    RESEARCH_MCP_HOST: '127.0.0.1',
    RESEARCH_MCP_PORT: '0',
  });
  const exited = exitCode(child);
  const listening = new Promise<void>((resolve) =>
    child.stderr.on('data', () => {
      if (/listening for HTTP on \S+/.test(stderr())) resolve();
    }),
  );
  await Promise.race([listening, exited]);
  child.kill();
  await exited;
  assert.match(stderr(), /listening for HTTP on 127\.0\.0\.1:[1-9]\d*/);
  assert.ok(!stderr().includes(apiKey));
});

for (const [name, env, message] of [
  ['without an API key', {}, /RESEARCH_MCP_API_KEY|API key/],
  ['with a bad port', { RESEARCH_MCP_API_KEY: apiKey, RESEARCH_MCP_PORT: '80abc' }, /RESEARCH_MCP_PORT/],
] as const) {
  test(`server profile exits ${name}`, async () => {
    const { child, stderr } = start({ RESEARCH_MCP_PROFILE: 'server', RESEARCH_MCP_HOST: '127.0.0.1', ...env });
    assert.equal(await exitCode(child), 1);
    assert.match(stderr(), message);
    assert.doesNotMatch(stderr(), /LISTEN-CALLED/);
    assert.ok(!stderr().includes(apiKey));
  });
}

test('a rejected request with an unfinished body has its socket closed', { timeout: 5_000 }, async () => {
  const socket = tcpConnect((server.address() as AddressInfo).port, '127.0.0.1');
  let received = '';
  socket.on('data', (data) => (received += data.toString()));
  socket.on('error', () => {});
  const closed = new Promise((resolve) => socket.once('close', resolve));
  socket.write('POST /mcp HTTP/1.1\r\nHost: x\r\nContent-Length: 5000000\r\n\r\nabc');
  let timer: NodeJS.Timeout | undefined;
  const outcome = await Promise.race([
    closed.then(() => 'closed'),
    new Promise((resolve) => (timer = setTimeout(resolve, 3_000, 'still open'))),
  ]);
  clearTimeout(timer);
  socket.destroy();
  assert.match(received, /^HTTP\/1\.1 401/);
  assert.equal(outcome, 'closed');
});

test('startHttp refuses a key shorter than 32 characters', async () => {
  await assert.rejects(startHttp({ apiKey: 'x'.repeat(31), port: 0, host: '127.0.0.1' }), /32 characters/);
});

test('slow or unfinished requests are cut off sooner than Node would', () => {
  assert.ok(server.headersTimeout <= 10_000, `headersTimeout ${server.headersTimeout}`);
  assert.ok(server.requestTimeout > 0 && server.requestTimeout <= 30_000, `requestTimeout ${server.requestTimeout}`);
});

test('a failed authentication is logged without the key that was sent', async () => {
  const own = await startHttp({ apiKey, port: 0, host: '127.0.0.1' });
  const lines: string[] = [];
  const write = process.stderr.write.bind(process.stderr);
  process.stderr.write = ((chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stderr.write;
  const attempt = 'a-wrong-key-that-must-not-be-logged';
  try {
    const response = await fetch(`http://127.0.0.1:${(own.address() as AddressInfo).port}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': attempt },
      body: initialize,
    });
    assert.equal(response.status, 401);
    await response.arrayBuffer();
  } finally {
    process.stderr.write = write;
    own.closeAllConnections();
    own.close();
  }
  const logged = lines.join('');
  assert.match(logged, /Authentication failed/);
  assert.ok(!logged.includes(attempt));
});
