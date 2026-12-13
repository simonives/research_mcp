import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, truncate, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { chromiumLaunchOptions, fetchUrl, type RungOptions, type Rungs } from '../src/lib/fetch.js';
import { cacheDir, evictCache, withBrowserSlot } from '../src/lib/limits.js';
import { fetchWithScrapling, runScrapling } from '../src/lib/scrapling.js';
import { run } from '../src/lib/shell.js';
import { webSearch } from '../src/lib/connectors/websearch.js';
import { createServer as createMcpServer } from '../src/server.js';
import type { RetrievalMethod } from '../src/lib/types.js';

// Nothing here leaves the machine: hosts are .invalid and every request goes to
// a loopback proxy, a closed port or an injected rung. No browser is launched.
const MiB = 1024 * 1024;
const URL_UNDER_TEST = 'http://nonexistent.invalid/page';
const LONG_PAGE = `<html><body><article><p>${'Readable sentence of page text. '.repeat(60)}</p></article></body></html>`;
const CHALLENGE = '<html><head><title>Just a moment...</title></head><body>checking</body></html>';

let base = '';
/** Where fetch bodies go. */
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
  if (req.url?.endsWith('/endless')) {
    res.writeHead(200, { 'content-type': 'text/plain' });
    const timer = setInterval(() => res.write(Buffer.alloc(64 * 1024, 'x')), 10);
    res.on('close', () => clearInterval(timer));
    return;
  }
  if (req.url?.endsWith('.bin')) {
    res.writeHead(200, { 'content-type': 'application/octet-stream' }).end(Buffer.alloc(64));
    return;
  }
  if (req.url?.includes('/search?')) {
    res
      .writeHead(200, { 'content-type': 'application/json' })
      .end(JSON.stringify({ results: [{ title: 'Result', url: 'https://example.com', content: 'Snippet' }] }));
    return;
  }
  if (req.url?.endsWith('.pdf')) {
    res.writeHead(200, { 'content-type': 'application/pdf' }).end('%PDF-1.4\n');
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html' }).end(LONG_PAGE);
});

before(async () => {
  base = await mkdtemp(join(tmpdir(), 'ladder-test-'));
  process.env['RESEARCH_MCP_CACHE_DIR'] = base;
  cache = join(base, 'fetch');
  await mkdir(cache);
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
  await rm(base, { recursive: true, force: true });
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
  delayMs?: number;
}

/** Injected rungs that write their reply to a body file, as the real ones do. */
function fakeRungs(replies: Partial<Record<RetrievalMethod, Reply>>): {
  rungs: Rungs;
  calls: RetrievalMethod[];
  given: Partial<Record<RetrievalMethod, RungOptions>>;
} {
  const calls: RetrievalMethod[] = [];
  const given: Partial<Record<RetrievalMethod, RungOptions>> = {};
  const rungs = Object.fromEntries(
    (['curl', 'wget', 'scrapling', 'chrome'] as const).map((method) => [
      method,
      async (url: string, opts: RungOptions) => {
        calls.push(method);
        given[method] = opts;
        const reply = replies[method] ?? { fail: `${method} not expected` };
        if (reply.delayMs) await new Promise((resolve) => setTimeout(resolve, reply.delayMs));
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
  return { rungs, calls, given };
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
  const calls: { binary: string; args: string[]; timeoutMs: number; killGroup: boolean }[] = [];
  const exec = async (binary: string, args: string[], options?: { timeoutMs?: number; killGroup?: boolean }) => {
    calls.push({ binary, args, timeoutMs: options?.timeoutMs ?? 0, killGroup: options?.killGroup ?? false });
    return { stdout: '', stderr: '', code: 0 };
  };
  await runScrapling(URL_UNDER_TEST, 'out.html', { timeoutMs: 30_000, proxy: 'http://proxy.invalid:1' }, exec);
  await runScrapling(URL_UNDER_TEST, 'out.html', { timeoutMs: 30_000 }, exec);
  assert.deepEqual(calls[0]?.args, [
    'extract', 'fetch', URL_UNDER_TEST, 'out.html',
    '--solve-cloudflare', '--timeout', '30000', '--proxy', 'http://proxy.invalid:1',
  ]);
  assert.equal(calls[0]?.binary, 'scrapling');
  assert.equal(calls[0]?.killGroup, true);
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
  const proxyOf = (value: string | undefined) => {
    const { headless, proxy } = chromiumLaunchOptions(value);
    return { headless, proxy };
  };
  assert.deepEqual(proxyOf(undefined), { headless: true, proxy: undefined });
  assert.deepEqual(proxyOf('http://proxy.invalid:1'), { headless: true, proxy: { server: 'http://proxy.invalid:1' } });
  assert.deepEqual(proxyOf('http://u:p%40ss@proxy.invalid:1'), {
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

async function connect(profile: 'server' | 'local'): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createMcpServer(profile).connect(serverSide);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(clientSide);
  return client;
}

/** Put a harmless node script on PATH under the name `scrapling` while `fn` runs. */
async function withFakeScrapling<T>(script: string, fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'ladder-bin-'));
  const path = process.env['PATH'] ?? '';
  try {
    await writeFile(join(dir, 'scrapling'), `#!${process.execPath}\n${script}`);
    await chmod(join(dir, 'scrapling'), 0o755);
    process.env['PATH'] = `${dir}${delimiter}${path}`;
    return await fn(dir);
  } finally {
    process.env['PATH'] = path;
    await rm(dir, { recursive: true, force: true });
  }
}

/** Starts a child of its own that shares its output, records both pids and hangs. */
const HANGING = `
const { spawn } = require('node:child_process');
const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: 'inherit' });
require('node:fs').writeFileSync(__dirname + '/pid', String(child.pid));
setTimeout(() => {}, 30000);
`;

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

test('a killGroup run that times out takes its grandchildren with it', async () => {
  await withFakeScrapling(HANGING, async (dir) => {
    const started = Date.now();
    await assert.rejects(run('scrapling', [], { timeoutMs: 2_000, killGroup: true }), /timed out/);
    assert.ok(Date.now() - started < 10_000);
    const pid = Number(await readFile(join(dir, 'pid'), 'utf8'));
    for (let i = 0; i < 100 && isAlive(pid); i++) await new Promise((r) => setTimeout(r, 20));
    const alive = isAlive(pid);
    if (alive) process.kill(pid, 'SIGKILL');
    assert.equal(alive, false, 'the grandchild outlived the timeout');
  });
});

test('a killGroup run collects output and exit codes as before', async () => {
  const script = `process.stdout.write('out'); process.stderr.write('err'); process.exit(Number(process.argv[2]));`;
  await withFakeScrapling(script, async () => {
    assert.deepEqual(await run('scrapling', ['0'], { killGroup: true }), { stdout: 'out', stderr: 'err', code: 0 });
    assert.deepEqual(await run('scrapling', ['3'], { killGroup: true, allowNonZeroExit: true }), {
      stdout: 'out',
      stderr: 'err',
      code: 3,
    });
    await assert.rejects(run('scrapling', ['3'], { killGroup: true }), /failed \(code 3\): err/);
  });
});

test('a killGroup run that overflows maxBuffer reports a buffer limit, not a timeout', async () => {
  const script = `process.stdout.write('x'.repeat(2048));`;
  await withFakeScrapling(script, async () => {
    await assert.rejects(run('scrapling', [], { killGroup: true, maxBuffer: 512, timeoutMs: 5_000 }), /buffer limit/);
  });
});

test('webSearch curl backend goes through RESEARCH_MCP_PROXY even when NO_PROXY is set', async () => {
  process.env['RESEARCH_MCP_PROXY'] = proxyUrl;
  process.env['RESEARCH_MCP_SEARCH_BACKEND'] = 'searxng';
  process.env['RESEARCH_MCP_SEARXNG_URL'] = 'http://nonexistent.invalid';
  process.env['NO_PROXY'] = process.env['no_proxy'] = '*';
  try {
    const results = await webSearch('test query');
    assert.equal(proxied.length, 1);
    assert.match(proxied[0] ?? '', /^http:\/\/nonexistent\.invalid\/search\?/);
    assert.equal(results.length, 1);
    assert.equal(results[0]?.url, 'https://example.com');
  } finally {
    delete process.env['RESEARCH_MCP_SEARCH_BACKEND'];
    delete process.env['RESEARCH_MCP_SEARXNG_URL'];
    delete process.env['NO_PROXY'];
    delete process.env['no_proxy'];
  }
});

test('fetchWithScrapling returns what the CLI wrote', async () => {
  const script = `require('node:fs').writeFileSync(process.argv[5], '<html><body>solved</body></html>');`;
  await withFakeScrapling(script, async () => {
    const raw = await fetchWithScrapling(URL_UNDER_TEST, { timeoutMs: 5_000 });
    assert.equal(raw.method, 'scrapling');
    assert.match(await readFile(raw.bodyPath, 'utf8'), /solved/);
    await rm(raw.bodyPath);
  });
});

test('wget is stopped as soon as the body passes the limit', async () => {
  process.env['RESEARCH_MCP_PROXY'] = proxyUrl;
  const started = Date.now();
  await assert.rejects(
    fetchUrl('http://nonexistent.invalid/endless', { method: 'wget', timeoutMs: 20_000, maxBytes: MiB }),
    /wget.*1 MiB.*rejected/,
  );
  assert.ok(Date.now() - started < 8_000);
  assert.deepEqual(await bodyFiles(), []);
});

const NOTE = /Scrapling reports no HTTP status or redirects; the content may be an error page\./;

for (const [name, replies, method] of [
  ['escalated', { curl: { status: 403 }, scrapling: {} }, 'auto'],
  ['forced', { scrapling: {} }, 'scrapling'],
] as const) {
  test(`an ${name} Scrapling result carries a warning about its status`, async () => {
    const { rungs } = fakeRungs(replies);
    const result = await fetchUrl(URL_UNDER_TEST, { rungs, method });
    assert.match(result.notes.join('\n'), NOTE);
  });
}

test('a forced Scrapling fetch that gets a challenge page fails', async () => {
  const { rungs } = fakeRungs({ scrapling: { body: CHALLENGE } });
  await assert.rejects(fetchUrl(URL_UNDER_TEST, { rungs, method: 'scrapling' }), /challenge page/);
  assert.deepEqual(await bodyFiles(), []);
});

test('each rung gets the smaller of its timeout and the time left', async () => {
  const plenty = fakeRungs({ curl: {} });
  await fetchUrl(URL_UNDER_TEST, { rungs: plenty.rungs, timeoutMs: 30_000 });
  assert.equal(plenty.given.curl?.timeoutMs, 30_000);
  const short = fakeRungs({ curl: {} });
  await fetchUrl(URL_UNDER_TEST, { rungs: short.rungs, timeoutMs: 30_000, deadlineMs: 5_000 });
  assert.ok((short.given.curl?.timeoutMs ?? Infinity) <= 5_000);
  // The default deadline is 150 s.
  const long = fakeRungs({ curl: {} });
  await fetchUrl(URL_UNDER_TEST, { rungs: long.rungs, timeoutMs: 500_000 });
  assert.ok((long.given.curl?.timeoutMs ?? 0) <= 150_000 && (long.given.curl?.timeoutMs ?? 0) > 149_000);
});

test('Scrapling is skipped when under 75 s remains', async () => {
  const { rungs, calls } = fakeRungs({ curl: { status: 403 } });
  const result = await fetchUrl(URL_UNDER_TEST, { rungs, deadlineMs: 74_000 });
  assert.deepEqual(calls, ['curl']);
  assert.equal(result.status, 403);
  assert.match(result.notes.join('\n'), /Scrapling skipped/);
});

test('Scrapling is given a timeout that leaves room to start the browser', async () => {
  const script = `require('node:fs').writeFileSync(process.argv[5], process.argv[8]);`;
  await withFakeScrapling(script, async () => {
    const raw = await fetchWithScrapling(URL_UNDER_TEST, { timeoutMs: 120_000, deadlineAt: Date.now() + 80_000 });
    const given = Number(await readFile(raw.bodyPath, 'utf8'));
    await rm(raw.bodyPath);
    assert.ok(given > 60_000 && given <= 65_000, String(given));
  });
});

test('Scrapling does not wait for a browser it would have no time to use', async () => {
  let release = (): void => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const busy = [1, 2].map(() => withBrowserSlot(() => held));
  try {
    await assert.rejects(
      fetchWithScrapling(URL_UNDER_TEST, { timeoutMs: 5_000, deadlineAt: Date.now() + 75_050 }),
      /no browser free/,
    );
  } finally {
    release();
    await Promise.all(busy);
  }
});

const THIN = '<html><body><p>app</p></body></html>';

test('no Chrome render for a thin page that came from Scrapling', async () => {
  const { rungs, calls } = fakeRungs({ curl: { status: 403 }, scrapling: { body: THIN }, chrome: {} });
  await fetchUrl(URL_UNDER_TEST, { rungs });
  assert.deepEqual(calls, ['curl', 'scrapling']);
});

test('no Chrome render when under 20 s remains', async () => {
  const { rungs, calls } = fakeRungs({ curl: { body: THIN }, chrome: {} });
  const result = await fetchUrl(URL_UNDER_TEST, { rungs, deadlineMs: 19_000 });
  assert.deepEqual(calls, ['curl']);
  assert.match(result.notes.join('\n'), /Chrome skipped/);
});

test('no rung starts after the deadline', async () => {
  const { rungs, calls } = fakeRungs({ curl: { delayMs: 50, fail: 'slow' }, wget: {} });
  await assert.rejects(fetchUrl(URL_UNDER_TEST, { rungs, deadlineMs: 20 }), /time limit/);
  assert.deepEqual(calls, ['curl']);
});

test('withBrowserSlot gives up waiting and keeps its count', async () => {
  let release = (): void => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const busy = [1, 2].map(() => withBrowserSlot(() => held));
  let ran = false;
  await assert.rejects(
    withBrowserSlot(async () => {
      ran = true;
    }, 30),
    /no browser free/,
  );
  release();
  await Promise.all(busy);
  assert.equal(ran, false);
  // Both slots are free again, so neither of these has to wait.
  await Promise.all([1, 2].map(() => withBrowserSlot(async () => {}, 0)));
});

test('fetch bodies are cached apart from the API cache', () => {
  assert.equal(cacheDir(), join(base, 'fetch'));
  const saved = process.env['RESEARCH_MCP_CACHE_DIR'];
  delete process.env['RESEARCH_MCP_CACHE_DIR'];
  assert.equal(cacheDir(), join(tmpdir(), 'research-mcp', 'fetch'));
  process.env['RESEARCH_MCP_CACHE_DIR'] = saved;
});

for (const file of ['paper.pdf', 'data.bin']) {
  test(`server extract-from-pdf deletes the downloaded ${file}`, async () => {
    process.env['RESEARCH_MCP_PROXY'] = proxyUrl;
    for (const name of await readdir(cache)) await rm(join(cache, name), { force: true });
    const client = await connect('server');
    try {
      await client.callTool({ name: 'extract-from-pdf', arguments: { source: `http://nonexistent.invalid/${file}` } });
      assert.equal(proxied.length, 1);
      assert.deepEqual(await readdir(cache), []);
    } finally {
      await client.close();
    }
  });
}

test('local extract-from-pdf never deletes the file it was given', async () => {
  const path = join(base, 'mine.pdf');
  await writeFile(path, '%PDF-1.4\n');
  const client = await connect('local');
  try {
    await client.callTool({ name: 'extract-from-pdf', arguments: { source: path } });
    assert.ok((await stat(path)).isFile());
  } finally {
    await client.close();
  }
});

test('the server tools claim no user access and never report where a file was saved', async () => {
  process.env['RESEARCH_MCP_PROXY'] = proxyUrl;
  const client = await connect('server');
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
