import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { connect, createServer as createTcpServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { createLookup, isAllowListed, parseDnsServers, type DnsResolver } from '../src/gateway/policy.js';
import { createForwarder } from '../src/gateway/proxy.js';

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

test('a bare allow-listed host is reachable on 80 and 443 only', () => {
  const allow = ['searx.test'];
  assert.equal(isAllowListed('searx.test', allow, 80), true);
  assert.equal(isAllowListed('SEARX.test.', allow, 443), true);
  assert.equal(isAllowListed('searx.test', allow, 8888), false);
  assert.equal(isAllowListed('searx.test', allow, 22), false);
  assert.equal(isAllowListed('other.test', allow, 80), false);
  // No port given: a name check only, as the address policy makes it.
  assert.equal(isAllowListed('searx.test', allow), true);
});

test('an allow-listed host:port is reachable on that port only', () => {
  const allow = ['searx.test:8888', '[fd00::1]:9000'];
  assert.equal(isAllowListed('searx.test', allow, 8888), true);
  assert.equal(isAllowListed('searx.test', allow, 80), false);
  assert.equal(isAllowListed('searx.test', allow, 22), false);
  assert.equal(isAllowListed('fd00::1', allow, 9000), true);
  assert.equal(isAllowListed('fd00::1', allow, 9001), false);
});

function fakeResolver(v4: Record<string, string[]>, v6: Record<string, string[]> = {}): DnsResolver {
  const answer = (table: Record<string, string[]>, host: string): Promise<string[]> => {
    const found = table[host];
    return found
      ? Promise.resolve(found)
      : Promise.reject(Object.assign(new Error(`queryA ENODATA ${host}`), { code: 'ENODATA' }));
  };
  return { resolve4: (h) => answer(v4, h), resolve6: (h) => answer(v6, h), cancel: () => {} };
}

test('the DNS lookup merges A and AAAA answers and keeps the family', async () => {
  const lookup = createLookup(fakeResolver({ 'dual.test': ['93.184.215.14'] }, { 'dual.test': ['2606:4700:4700::1111'] }));
  assert.deepEqual(await lookup('dual.test'), [
    { address: '93.184.215.14', family: 4 },
    { address: '2606:4700:4700::1111', family: 6 },
  ]);
  assert.deepEqual(await createLookup(fakeResolver({ 'a.test': ['1.1.1.1'] }))('a.test'), [{ address: '1.1.1.1', family: 4 }]);
});

test('the DNS lookup rejects a name with no address', async () => {
  await assert.rejects(createLookup(fakeResolver({}))('none.test'), /ENODATA/);
});

test('the DNS lookup caps how many lookups run at once, and frees the slot afterwards', async () => {
  let release: () => void = () => {};
  const held = new Promise<string[]>((done) => (release = () => done(['1.1.1.1'])));
  const slow: DnsResolver = { resolve4: () => held, resolve6: () => Promise.resolve([]), cancel: () => {} };
  const lookup = createLookup(slow, { maxInFlight: 2 });
  const first = lookup('a.test');
  const second = lookup('b.test');
  await assert.rejects(lookup('c.test'), /busy/i);
  release();
  await Promise.all([first, second]);
  assert.equal((await lookup('d.test')).length, 1);
});

test('the forwarder refuses a peer that holds more connections than its share', async (t) => {
  const targetPort = await listen(t, createTcpServer((s) => s.on('data', (c) => s.write(c))));
  const port = await listen(t, createForwarder({ host: '127.0.0.1', port: targetPort }, { maxPerPeer: 2 }));

  const open = (): Promise<Socket> =>
    new Promise((done) => {
      const socket = connect(port, '127.0.0.1', () => done(socket));
      socket.on('error', () => {});
      t.after(() => socket.destroy());
    });
  const [a, b, c] = [await open(), await open(), await open()];
  const echoes = async (socket: Socket): Promise<boolean> =>
    new Promise((done) => {
      const timer = setTimeout(() => done(false), 500);
      socket.once('data', () => (clearTimeout(timer), done(true)));
      socket.once('close', () => (clearTimeout(timer), done(false)));
      socket.write('x');
    });

  assert.equal(await echoes(a), true);
  assert.equal(await echoes(b), true);
  assert.equal(await echoes(c), false, 'the third connection is dropped');

  // A slot frees when a connection ends.
  a.destroy();
  await new Promise((done) => setTimeout(done, 50));
  assert.equal(await echoes(await open()), true);
});

test('DNS servers default to public resolvers and are validated', () => {
  assert.deepEqual(parseDnsServers(undefined), ['1.1.1.1', '9.9.9.9']);
  assert.deepEqual(parseDnsServers(''), ['1.1.1.1', '9.9.9.9']);
  assert.deepEqual(parseDnsServers('8.8.8.8, 2606:4700:4700::1111'), ['8.8.8.8', '2606:4700:4700::1111']);
  for (const bad of ['dns.example', '1.1.1.1:53', '999.1.1.1', ',']) {
    assert.throws(() => parseDnsServers(bad), /EGRESS_DNS_SERVERS/, bad);
  }
});
