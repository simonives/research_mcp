import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string): string => readFileSync(`${root}/${path}`, 'utf8');
const json = (path: string): Record<string, unknown> => JSON.parse(read(path)) as Record<string, unknown>;

const COPIED = ['playwright-cli', 'scrapling-official'];
const AUTHORED = ['evidence-brief', 'peer-review-pass', 'research-retrieval', 'study-design-sprint', 'systematic-review'];
const SKILLS = [...COPIED, ...AUTHORED].sort();

function frontmatter(skill: string): string {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(read(`plugin/skills/${skill}/SKILL.md`));
  assert.ok(match?.[1], `${skill}: SKILL.md has no frontmatter`);
  return match[1];
}

for (const manifest of ['plugin/.claude-plugin/plugin.json', 'plugin/plugin.json']) {
  test(`${manifest} names the plugin research`, () => {
    assert.equal(json(manifest)['name'], 'research');
  });
}

test('the marketplace lists the research plugin', () => {
  const plugins = json('.claude-plugin/marketplace.json')['plugins'] as { name: string; source: string }[];
  assert.deepEqual(plugins.map((p) => [p.name, p.source]), [['research', './plugin']]);
});

test('the plugin has exactly the seven skills', () => {
  const folders = readdirSync(`${root}/plugin/skills`, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name);
  assert.deepEqual(folders.sort(), SKILLS);
});

for (const skill of SKILLS) {
  test(`${skill}: name matches the folder, has a description, grants no tools`, () => {
    const head = frontmatter(skill);
    assert.equal(/^name:\s*["']?([^"'\r\n]+?)["']?\s*$/m.exec(head)?.[1], skill);
    assert.match(head, /^description:[ \t]*\S/m);
    assert.doesNotMatch(head, /allowed-tools/i);
  });
}

test('neither the plugin nor the repository root registers an MCP server', () => {
  const files = readdirSync(`${root}/plugin`, { recursive: true, encoding: 'utf8' });
  assert.deepEqual(files.filter((f) => /(^|\/)(\.mcp|mcp_config)\.json$/.test(f)), []);
  assert.equal(existsSync(`${root}/.mcp.json`), false);
  assert.equal(existsSync(`${root}/mcp_config.json`), false);
  for (const manifest of ['plugin/.claude-plugin/plugin.json', 'plugin/plugin.json']) {
    assert.equal(json(manifest)['mcpServers'], undefined);
  }
});

for (const skill of COPIED) {
  test(`${skill}: carries its licence and pinned upstream commit`, () => {
    const files = readdirSync(`${root}/plugin/skills/${skill}`);
    assert.ok(files.some((f) => /^LICEN[CS]E(\.txt|\.md)?$/i.test(f)), 'no licence file');
    assert.match(read(`plugin/skills/${skill}/UPSTREAM`), /\b[0-9a-f]{40}\b/);
  });
}

test('stripAllowedTools removes the grant from frontmatter and nothing else', async () => {
  // @ts-expect-error: plain JavaScript script, no type declarations
  const { stripAllowedTools } = (await import('../scripts/sync-skills.mjs')) as {
    stripAllowedTools: (text: string) => string;
  };
  const body = '\n# Title\n\nallowed-tools: mentioned in prose stays\n';
  assert.equal(stripAllowedTools(`---\nname: x\nallowed-tools: Bash(x:*)\ndescription: d\n---\n${body}`), `---\nname: x\ndescription: d\n---\n${body}`);
  assert.equal(stripAllowedTools(`---\nname: x\nallowed-tools:\n  - Bash\n- Read\n---\n${body}`), `---\nname: x\n---\n${body}`);
  assert.equal(stripAllowedTools(body), body);
});
