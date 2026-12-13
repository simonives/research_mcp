import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fetchUrl } from '../src/lib/fetch.js';
import { ALLOWED_BINARIES, run } from '../src/lib/shell.js';

// Loopback stands in for any address a caller must not reach. No proxy, so a
// request that gets through arrives here and is counted.
process.env['NO_PROXY'] = process.env['no_proxy'] = '*';
let hits = 0;
const server = createServer((_req, res) => {
  hits += 1;
  res.end('reached');
});
let port = 0;
before(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});
after(() => server.close());

test('only curl, wget and scrapling may be run', () => {
  assert.deepEqual([...ALLOWED_BINARIES], ['curl', 'wget', 'scrapling']);
});

test('curl refuses file URLs', async () => {
  const result = await run('curl', ['--silent', '--', import.meta.url], { allowNonZeroExit: true });
  assert.equal(result.stdout, '');
  assert.notEqual(result.code, 0);
});

test('curl does not expand URL globs', async () => {
  hits = 0;
  await run('curl', ['--silent', '--', `http://{127.0.0.1}:${port}/`], { allowNonZeroExit: true });
  assert.equal(hits, 0);
});

test('fetchUrl refuses a literal private address', async () => {
  hits = 0;
  await assert.rejects(fetchUrl(`http://127.0.0.1:${port}/`, { method: 'curl' }), /private address/);
  assert.equal(hits, 0);
});

for (const method of ['curl', 'wget'] as const) {
  test(`${method} is given the URL as it was checked`, async () => {
    hits = 0;
    // new URL() reads the host as nonexistent.invalid; a raw curl would read 127.0.0.1.
    await assert.rejects(fetchUrl(`http://nonexistent.invalid\\@127.0.0.1:${port}/`, { method, timeoutMs: 5_000 }));
    assert.equal(hits, 0);
  });
}
