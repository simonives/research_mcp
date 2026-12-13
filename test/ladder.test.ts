import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, readdir, rm, truncate, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { chromiumLaunchOptions, fetchUrl, type Rungs } from '../src/lib/fetch.js';
import { evictCache, withBrowserSlot } from '../src/lib/limits.js';
import { runScrapling } from '../src/lib/scrapling.js';
import { createServer as createMcpServer } from '../src/server.js';
import type { RetrievalMethod } from '../src/lib/types.js';

// Nothing here leaves the machine: hosts are .invalid and every request goes to
// a loopback proxy, a closed port or an injected rung. No browser is launched.
const MiB = 1024 * 1024;
const URL_UNDER_TEST = 'http://nonexistent.invalid/page';
const LONG_PAGE = `<html><body><article><p>${'Readable sentence of page text. '.repeat(60)}</p></article></body></html>`;
const CHALLENGE = '<html><head><title>Just a moment...</title></head><body>checking</body></html>';

let cache = '';
let proxyUrl = '';
let closedProxy = '';
const proxied: string[] = [];

const proxy = createServer((req, res) => {
  proxied.push(req.url ?? '');
  if (req.url?.endsWith('/huge')) {
    res.writeHead(200, { 'content-type': 'text/plain', 'content-length': String(25 * MiB + 1) });
    res.write('x');
    return;
  }
  if (req.url?.endsWith('.pdf')) {
    res.writeHead(200, { 'content-type': 'application/pdf' }).end('%PDF-1.4\n');
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html' }).end(LONG_PAGE);
});

before(async () => {
  cache = await mkdtemp(join(tmpdir(), 'ladder-test-'));
  process.env['RESEARCH_MCP_CACHE_DIR'] = cache;
  await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  proxyUrl = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`;
  const spare = createServer();
  await new Promise<void>((resolve) => spare.listen(0, '127.0.0.1', resolve));
  closedProxy = `http://127.0.0.1:${(spare.address() as AddressInfo).port}`;
  await new Promise((resolve) => spare.close(resolve));
});

after(async () => {
  proxy.closeAllConnections();
  proxy.close();
  await rm(cache, { recursive: true, force: true });
});

beforeEach(() => {
  proxied.length = 0;
  delete process.env['RESEARCH_MCP_PROXY'];
});

interface Reply {
  body?: string;
  status?: number;
  contentType?: string;
  size?: number;
  fail?: string;
}

/** Injected rungs that write their reply to a body file, as the real ones do. */
function fakeRungs(replies: Partial<Record<RetrievalMethod, Reply>>): { rungs: Rungs; calls: RetrievalMethod[] } {
  const calls: RetrievalMethod[] = [];
  const rungs = Object.fromEntries(
    (['curl', 'wget', 'scrapling', 'chrome'] as const).map((method) => [
      method,
      async (url: string) => {
        calls.push(method);
        const reply = replies[method] ?? { fail: `${method} not expected` };
        if (reply.fail) throw new Error(reply.fail);
        const bodyPath = join(cache, `body-${randomUUID()}`);
        await writeFile(bodyPath, reply.body ?? LONG_PAGE);
        if (reply.size) await truncate(bodyPath, reply.size);
        return {
          method,
          finalUrl: url,
          status: reply.status ?? 200,
          contentType: reply.contentType ?? 'text/html',
          bodyPath,
          bytes: 0,
        };
      },
    ]),
  ) as Rungs;
  return { rungs, calls };
}

const bodyFiles = async (): Promise<string[]> => (await readdir(cache)).filter((n) => n.startsWith('body-'));

for (const status of [403, 429, 503]) {
  test(`a curl ${status} goes to scrapling`, async () => {
    const { rungs, calls } = fakeRungs({ curl: { status, body: 'denied' }, scrapling: { status: 0 } });
    const result = await fetchUrl(URL_UNDER_TEST, { rungs });
    assert.deepEqual(calls, ['curl', 'scrapling']);
    assert.equal(result.method, 'scrapling');
    assert.deepEqual(await bodyFiles(), []);
  });
}

test('a challenge page goes to scrapling', async () => {
  const { rungs, calls } = fakeRungs({ curl: { body: CHALLENGE }, scrapling: {} });
  const result = await fetchUrl(URL_UNDER_TEST, { rungs });
  assert.deepEqual(calls, ['curl', 'scrapling']);
  assert.equal(result.method, 'scrapling');
});

test('a curl failure then a blocked wget body still reaches scrapling', async () => {
  const { rungs, calls } = fakeRungs({ curl: { fail: 'reset' }, wget: { body: CHALLENGE, status: 0 }, scrapling: {} });
  const result = await fetchUrl(URL_UNDER_TEST, { rungs });
  assert.deepEqual(calls, ['curl', 'wget', 'scrapling']);
  assert.equal(result.method, 'scrapling');
});

for (const [name, scrapling] of [
  ['errors', { fail: 'boom' }],
  ['returns the challenge again', { body: CHALLENGE }],
] as const) {
  test(`when scrapling ${name} the earlier response is kept with a note`, async () => {
    const { rungs } = fakeRungs({ curl: { status: 403 }, scrapling });
    const result = await fetchUrl(URL_UNDER_TEST, { rungs });
    assert.equal(result.method, 'curl');
    assert.equal(result.status, 403);
    assert.match(result.notes.join('\n'), /Scrapling failed/);
    assert.deepEqual(await bodyFiles(), []);
  });
}

for (const [method, replies] of [
  ['curl', { curl: { size: 25 * MiB + 1 } }],
  ['wget', { curl: { fail: 'reset' }, wget: { size: 25 * MiB + 1 } }],
] as const) {
  test(`an oversize ${method} body is rejected with a note`, async () => {
    const { rungs, calls } = fakeRungs(replies);
    await assert.rejects(fetchUrl(URL_UNDER_TEST, { rungs }), new RegExp(`${method}.*25 MiB.*rejected`));
    assert.equal(calls.at(-1), method);
    assert.deepEqual(await bodyFiles(), []);
  });
}

test('an oversize scrapling body is rejected with a note', async () => {
  const { rungs } = fakeRungs({ curl: { status: 403 }, scrapling: { size: 25 * MiB + 1 } });
  const result = await fetchUrl(URL_UNDER_TEST, { rungs });
  assert.equal(result.method, 'curl');
  assert.match(result.notes.join('\n'), /scrapling.*25 MiB.*rejected/);
  assert.deepEqual(await bodyFiles(), []);
});

test('an oversize chrome body is rejected with a note', async () => {
  const thin = '<html><body><p>app</p></body></html>';
  const { rungs } = fakeRungs({ curl: { body: thin }, chrome: { size: 25 * MiB + 1 } });
  const result = await fetchUrl(URL_UNDER_TEST, { rungs });
  assert.equal(result.method, 'curl');
  assert.match(result.notes.join('\n'), /chrome.*25 MiB.*rejected/);
  assert.deepEqual(await bodyFiles(), []);
});

test('a forced method runs only that rung', async () => {
  const { rungs, calls } = fakeRungs({ scrapling: {} });
  await fetchUrl(URL_UNDER_TEST, { rungs, method: 'scrapling' });
  assert.deepEqual(calls, ['scrapling']);
});

for (const method of ['curl', 'wget'] as const) {
  test(`${method} goes through RESEARCH_MCP_PROXY even when NO_PROXY covers the host`, async () => {
    process.env['RESEARCH_MCP_PROXY'] = proxyUrl;
    process.env['NO_PROXY'] = process.env['no_proxy'] = '*';
    try {
      const result = await fetchUrl(URL_UNDER_TEST, { method, timeoutMs: 5_000 });
      assert.deepEqual(proxied, [URL_UNDER_TEST]);
      assert.match(result.content, /Readable sentence/);
      assert.deepEqual(await bodyFiles(), []);
    } finally {
      delete process.env['NO_PROXY'];
      delete process.env['no_proxy'];
    }
  });

  test(`${method} rejects an oversize download`, async () => {
    process.env['RESEARCH_MCP_PROXY'] = proxyUrl;
    const url = method === 'curl' ? 'http://nonexistent.invalid/huge' : URL_UNDER_TEST;
    const options = method === 'curl' ? {} : { maxBytes: 100 };
    await assert.rejects(fetchUrl(url, { method, timeoutMs: 5_000, ...options }), /MiB.*rejected|limit.*rejected/);
    assert.deepEqual(await bodyFiles(), []);
  });
}

test('with the proxy port closed, fetchUrl rejects within the timeout', async () => {
  process.env['RESEARCH_MCP_PROXY'] = closedProxy;
  const started = Date.now();
  await assert.rejects(fetchUrl(URL_UNDER_TEST, { timeoutMs: 5_000 }), /Both curl and wget failed/);
  assert.ok(Date.now() - started < 10_000);
  assert.deepEqual(await bodyFiles(), []);
});

test('runScrapling solves Cloudflare challenges and passes the proxy only when set', async () => {
  const calls: { binary: string; args: string[]; timeoutMs: number }[] = [];
  const exec = async (binary: string, args: string[], options?: { timeoutMs?: number }) => {
    calls.push({ binary, args, timeoutMs: options?.timeoutMs ?? 0 });
    return { stdout: '', stderr: '', code: 0 };
  };
  await runScrapling(URL_UNDER_TEST, 'out.html', { timeoutMs: 30_000, proxy: 'http://proxy.invalid:1' }, exec);
  await runScrapling(URL_UNDER_TEST, 'out.html', { timeoutMs: 30_000 }, exec);
  assert.deepEqual(calls[0]?.args, [
    'extract', 'stealthy-fetch', URL_UNDER_TEST, 'out.html',
    '--solve-cloudflare', '--timeout', '30000', '--proxy', 'http://proxy.invalid:1',
  ]);
  assert.equal(calls[0]?.binary, 'scrapling');
  // Scrapling raises its own timeout to 60s when solving challenges.
  assert.ok((calls[0]?.timeoutMs ?? 0) > 60_000);
  assert.ok(calls[1]?.args.includes('--solve-cloudflare'));
  assert.ok(!calls[1]?.args.includes('--proxy'));
});

test('a scrapling failure does not echo its command line or output', async () => {
  const exec = async (): Promise<never> => {
    throw new Error("'scrapling' failed (code 1): http://user:secret@proxy.invalid/ /tmp/body-x.html");
  };
  await assert.rejects(runScrapling(URL_UNDER_TEST, 'out.html', { timeoutMs: 1_000 }, exec), {
    message: "'scrapling' failed (code 1)",
  });
});

test('chromium uses the bundled browser and the proxy', () => {
  assert.deepEqual(chromiumLaunchOptions(undefined), { headless: true });
  assert.deepEqual(chromiumLaunchOptions('http://proxy.invalid:1'), {
    headless: true,
    proxy: { server: 'http://proxy.invalid:1' },
  });
  assert.deepEqual(chromiumLaunchOptions('http://u:p%40ss@proxy.invalid:1'), {
    headless: true,
    proxy: { server: 'http://proxy.invalid:1', username: 'u', password: 'p@ss' },
  });
});

test('three withBrowserSlot calls never run more than two at once', async () => {
  let running = 0;
  let peak = 0;
  const job = (fails: boolean) => async (): Promise<string> => {
    peak = Math.max(peak, ++running);
    await new Promise((resolve) => setTimeout(resolve, 20));
    running -= 1;
    if (fails) throw new Error('job failed');
    return 'done';
  };
  const results = await Promise.allSettled([true, false, false].map((f) => withBrowserSlot(job(f))));
  assert.equal(peak, 2);
  assert.deepEqual(results.map((r) => r.status), ['rejected', 'fulfilled', 'fulfilled']);
  // A failed job gives its slot back.
  peak = 0;
  await Promise.all([1, 2, 3, 4].map(() => withBrowserSlot(job(false))));
  assert.equal(peak, 2);
});

test('evictCache removes the oldest cache files first and leaves other files alone', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ladder-evict-'));
  try {
    const names = ['newest', 'oldest', 'middle'].map((label) => `${label}-${randomUUID()}.pdf`);
    const ages = [10, 300, 100];
    for (const [i, name] of names.entries()) {
      await writeFile(join(dir, name), Buffer.alloc(100));
      const then = new Date(Date.now() - ages[i]! * 1000);
      await utimes(join(dir, name), then, then);
    }
    await writeFile(join(dir, 'not-ours.txt'), Buffer.alloc(1000));

    await evictCache(dir, 200);
    assert.deepEqual((await readdir(dir)).sort(), [names[0]!, names[2]!, 'not-ours.txt'].sort());
    await evictCache(dir, 100);
    assert.deepEqual((await readdir(dir)).sort(), [names[0]!, 'not-ours.txt'].sort());
    await evictCache(join(dir, 'missing'), 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the server tools claim no user access and never report where a file was saved', async () => {
  process.env['RESEARCH_MCP_PROXY'] = proxyUrl;
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createMcpServer('server').connect(serverSide);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(clientSide);
  try {
    const { tools } = await client.listTools();
    for (const name of ['fetch-url', 'extract-from-pdf']) {
      const tool = tools.find((t) => t.name === name);
      assert.doesNotMatch(tool?.description ?? '', /your|user|entitled|cookie|VPN/i);
      assert.match(tool?.description ?? '', /research server/);
    }
    assert.match(JSON.stringify(tools.find((t) => t.name === 'fetch-url')?.inputSchema), /"scrapling"/);

    const result = await client.callTool({
      name: 'fetch-url',
      arguments: { url: 'http://nonexistent.invalid/paper.pdf', method: 'curl' },
    });
    const text = (result.content as { text: string }[])[0]!.text;
    assert.match(text, /application\/pdf/);
    assert.ok(!text.includes(cache), text);
    assert.doesNotMatch(text, /Saved to|savedPath/);
  } finally {
    await client.close();
  }
});
