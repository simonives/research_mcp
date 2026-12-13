import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer, parseProfile, type Profile } from '../src/server.js';

async function connect(profile: Profile): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await createServer(profile).connect(serverTransport);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(clientTransport);
  return client;
}

async function extract(profile: Profile, source: string): Promise<{ isError: boolean; text: string }> {
  const client = await connect(profile);
  const result = await client.callTool({ name: 'extract-from-pdf', arguments: { source } });
  await client.close();
  const content = result.content as { text?: string }[];
  return { isError: result.isError === true, text: content[0]?.text ?? '' };
}

test('parseProfile accepts only server and local', () => {
  assert.equal(parseProfile('server'), 'server');
  assert.equal(parseProfile('local'), 'local');
  assert.throws(() => parseProfile(undefined), /RESEARCH_MCP_PROFILE/);
  assert.throws(() => parseProfile('both'), /RESEARCH_MCP_PROFILE/);
});

test('server profile: 22 tools, 11 resources, no prompts, no local integrations', async () => {
  const client = await connect('server');
  const { tools } = await client.listTools();
  assert.equal(tools.length, 22);
  assert.deepEqual(tools.filter((t) => /^(vault|zotero)-/.test(t.name)), []);
  assert.equal((await client.listResources()).resources.length, 11);
  assert.equal(client.getServerCapabilities()?.prompts, undefined);
  await client.close();
});

test('local profile: exactly the six local tools and no resources or prompts', async () => {
  const client = await connect('local');
  const { tools } = await client.listTools();
  assert.deepEqual(
    tools.map((t) => t.name).sort(),
    ['extract-from-pdf', 'vault-read', 'vault-search', 'vault-write-note', 'zotero-save', 'zotero-search'],
  );
  assert.equal(client.getServerCapabilities()?.resources, undefined);
  assert.equal(client.getServerCapabilities()?.prompts, undefined);
  await client.close();
});

for (const source of ['/etc/hosts', 'file:///etc/hosts']) {
  test(`server extract-from-pdf refuses ${source}`, async () => {
    const result = await extract('server', source);
    assert.equal(result.isError, true);
    assert.match(result.text, /research-local/);
  });
}

for (const source of ['https://example.com/a.pdf', ' HTTP://example.com/a.pdf', 'file:///etc/hosts']) {
  test(`local extract-from-pdf refuses ${source.trim()}`, async () => {
    const result = await extract('local', source);
    assert.equal(result.isError, true);
    assert.match(result.text, /server/);
  });
}

test('local extract-from-pdf reads regular files only', async () => {
  const result = await extract('local', '/dev/null');
  assert.equal(result.isError, true);
  assert.match(result.text, /not a regular file/);
});

test('local extract-from-pdf reads a real file path', async () => {
  // Not a PDF, so reaching the parser's complaint shows the path was opened.
  const result = await extract('local', new URL(import.meta.url).pathname);
  assert.equal(result.isError, true);
  assert.match(result.text, /Invalid PDF/i);
});

// The .env read is faked, so no real file is ever opened.
for (const [profile, reads] of [['server', 0], ['local', 1]] as const) {
  test(`load-env reads .env ${reads} time(s) in the ${profile} profile`, async () => {
    const realRead = fs.readFileSync;
    let envReads = 0;
    mock.method(fs, 'readFileSync', ((path: fs.PathOrFileDescriptor, options?: BufferEncoding) => {
      if (!String(path).endsWith('.env')) return realRead(path, options);
      envReads += 1;
      return 'PROFILE_TEST_MARKER=1\n';
    }) as typeof fs.readFileSync);
    syncBuiltinESMExports();
    process.env['RESEARCH_MCP_PROFILE'] = profile;
    delete process.env['PROFILE_TEST_MARKER'];
    try {
      const module = pathToFileURL('src/lib/load-env.ts').href;
      await import(`${module}?${profile}`);
      assert.equal(envReads, reads);
      assert.equal(process.env['PROFILE_TEST_MARKER'], reads ? '1' : undefined);
    } finally {
      mock.restoreAll();
      syncBuiltinESMExports();
      delete process.env['RESEARCH_MCP_PROFILE'];
      delete process.env['PROFILE_TEST_MARKER'];
    }
  });
}

test('load-env never takes RESEARCH_MCP_PROFILE from .env', async () => {
  const realRead = fs.readFileSync;
  mock.method(fs, 'readFileSync', ((path: fs.PathOrFileDescriptor, options?: BufferEncoding) => {
    if (!String(path).endsWith('.env')) return realRead(path, options);
    return 'RESEARCH_MCP_PROFILE=server\nPROFILE_TEST_MARKER=1\n';
  }) as typeof fs.readFileSync);
  syncBuiltinESMExports();
  delete process.env['RESEARCH_MCP_PROFILE'];
  delete process.env['PROFILE_TEST_MARKER'];
  try {
    await import(`${pathToFileURL('src/lib/load-env.ts').href}?profile-key`);
    assert.equal(process.env['PROFILE_TEST_MARKER'], '1');
    assert.equal(process.env['RESEARCH_MCP_PROFILE'], undefined);
    assert.throws(() => parseProfile(process.env['RESEARCH_MCP_PROFILE']), /RESEARCH_MCP_PROFILE/);
  } finally {
    mock.restoreAll();
    syncBuiltinESMExports();
    delete process.env['RESEARCH_MCP_PROFILE'];
    delete process.env['PROFILE_TEST_MARKER'];
  }
});
