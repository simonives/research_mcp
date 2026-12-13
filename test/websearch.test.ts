import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server.js';
import { webSearchWithInfo } from '../src/lib/connectors/websearch.js';

const DDG_HTML = `<html><body><div class="result"><a class="result__a" href="https://example.org/page">Duck result</a><div class="result__snippet">From DuckDuckGo</div></div></body></html>`;
const realFetch = globalThis.fetch;
const realPath = process.env['PATH'] ?? '';
let bin = '';
let braveCalls: number[] = [];
let braveReply: () => Response | Promise<Response> = () => new Response('{}');

before(async () => {
  bin = await mkdtemp(join(tmpdir(), 'websearch-test-'));
  const fake = join(bin, 'curl');
  await writeFile(fake, `#!/bin/sh\ncat <<'HTML'\n${DDG_HTML}\nHTML\n`);
  await chmod(fake, 0o755);
});
after(() => rm(bin, { recursive: true, force: true }));

beforeEach(() => {
  process.env['PATH'] = `${bin}${delimiter}${realPath}`;
  process.env['RESEARCH_MCP_BRAVE_KEY'] = 'test-key';
  process.env['RESEARCH_MCP_BRAVE_MIN_INTERVAL_MS'] = '0';
  braveCalls = [];
  braveReply = () => new Response('{}');
  globalThis.fetch = (async () => {
    braveCalls.push(Date.now());
    return braveReply();
  }) as typeof fetch;
});
afterEach(() => {
  process.env['PATH'] = realPath;
  delete process.env['RESEARCH_MCP_BRAVE_KEY'];
  delete process.env['RESEARCH_MCP_BRAVE_MIN_INTERVAL_MS'];
  delete process.env['RESEARCH_MCP_SEARCH_BACKEND'];
  globalThis.fetch = realFetch;
});

const braveOk = () =>
  new Response(JSON.stringify({ web: { results: [{ title: 'Brave result', url: 'https://example.com/b', description: 'From Brave' }] } }), {
    status: 200,
  });

test('Brave results are returned unchanged with no fallback marker', async () => {
  braveReply = braveOk;
  const out = await webSearchWithInfo('workforce analytics');
  assert.equal(out.backend, 'brave');
  assert.equal(out.fallbackFrom, undefined);
  assert.equal(out.results[0]?.title, 'Brave result');
});

for (const status of [402, 429, 500, 503]) {
  test(`Brave HTTP ${status} falls back to DuckDuckGo and says so`, async () => {
    braveReply = () => new Response('nope', { status });
    const out = await webSearchWithInfo('workforce analytics');
    assert.equal(out.backend, 'duckduckgo');
    assert.equal(out.fallbackFrom, 'brave');
    assert.match(out.fallbackReason ?? '', new RegExp(`HTTP ${status}`));
    assert.equal(out.results[0]?.title, 'Duck result');
  });
}

test('a network failure or timeout from Brave falls back', async () => {
  braveReply = () => {
    throw new TypeError('fetch failed');
  };
  const out = await webSearchWithInfo('workforce analytics');
  assert.equal(out.backend, 'duckduckgo');
  assert.match(out.fallbackReason ?? '', /fetch failed/);
});

for (const status of [400, 401, 403]) {
  test(`Brave HTTP ${status} is a configuration error and stays an error`, async () => {
    braveReply = () => new Response('bad', { status });
    await assert.rejects(webSearchWithInfo('workforce analytics'), new RegExp(`HTTP ${status}`));
  });
}

test('Brave selected without a key throws instead of falling back', async () => {
  delete process.env['RESEARCH_MCP_BRAVE_KEY'];
  process.env['RESEARCH_MCP_SEARCH_BACKEND'] = 'brave';
  await assert.rejects(webSearchWithInfo('workforce analytics'), /RESEARCH_MCP_BRAVE_KEY is not set/);
});

test('an explicit DuckDuckGo setting is unchanged and never touches Brave', async () => {
  process.env['RESEARCH_MCP_SEARCH_BACKEND'] = 'duckduckgo';
  const out = await webSearchWithInfo('workforce analytics');
  assert.equal(out.backend, 'duckduckgo');
  assert.equal(out.fallbackFrom, undefined);
  assert.equal(braveCalls.length, 0);
});

test('Brave calls are spaced by the minimum interval', async () => {
  process.env['RESEARCH_MCP_BRAVE_MIN_INTERVAL_MS'] = '300';
  braveReply = braveOk;
  await webSearchWithInfo('first query');
  await webSearchWithInfo('second query');
  const gap = (braveCalls[1] ?? 0) - (braveCalls[0] ?? 0);
  assert.ok(gap >= 280, `gap was ${gap} ms`);
});

async function callWebSearch(): Promise<{ text: string; structured: Record<string, unknown> }> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer('server').connect(serverSide);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(clientSide);
  const res = await client.callTool({ name: 'web-search', arguments: { query: 'workforce analytics' } });
  await client.close();
  const content = res.content as { text: string }[];
  return { text: content[0]?.text ?? '', structured: (res.structuredContent ?? {}) as Record<string, unknown> };
}

test('the web-search tool reports the backend that answered and why', async () => {
  braveReply = () => new Response('slow down', { status: 429 });
  const { text, structured } = await callWebSearch();
  assert.equal(structured['backend'], 'duckduckgo');
  assert.equal(structured['fallbackFrom'], 'brave');
  assert.match(String(structured['fallbackReason']), /HTTP 429/);
  assert.match(text, /Brave Search API failed \(HTTP 429\); these results are from DuckDuckGo\./);
  assert.match(text, /Duck result/);
});

test('the web-search tool leaves the output plain when Brave answers', async () => {
  braveReply = braveOk;
  const { text, structured } = await callWebSearch();
  assert.equal(structured['backend'], 'brave');
  assert.equal(structured['fallbackFrom'], undefined);
  assert.doesNotMatch(text, /these results are from/);
});
