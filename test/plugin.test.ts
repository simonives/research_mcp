import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

test('assertCleanDestination allows clean paths and refuses uncommitted edits or git errors', async () => {
  // @ts-expect-error: plain JavaScript script, no type declarations
  const { assertCleanDestination } = (await import('../scripts/sync-skills.mjs')) as {
    assertCleanDestination: (repoRoot: string, relDest: string) => void;
  };
  const dir = mkdtempSync(join(tmpdir(), 'sync-clean-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    assert.doesNotThrow(() => assertCleanDestination(dir, 'plugin/skills/sample'));
    mkdirSync(join(dir, 'plugin/skills/sample'), { recursive: true });
    writeFileSync(join(dir, 'plugin/skills/sample/SKILL.md'), 'edited\n');
    assert.throws(() => assertCleanDestination(dir, 'plugin/skills/sample'), /uncommitted edits/);
    assert.throws(() => assertCleanDestination(join(dir, 'missing-dir'), 'plugin/skills/sample'), /git status failed/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('diffDirs reports sanitised diffs and throws when git diff fails', async () => {
  // @ts-expect-error: plain JavaScript script, no type declarations
  const { diffDirs } = (await import('../scripts/sync-skills.mjs')) as {
    diffDirs: (cwd: string, oldDir: string, newDir: string) => string;
  };
  const dir = mkdtempSync(join(tmpdir(), 'sync-diff-'));
  try {
    mkdirSync(join(dir, 'old'));
    mkdirSync(join(dir, 'new'));
    writeFileSync(join(dir, 'old/SKILL.md'), 'same\n');
    writeFileSync(join(dir, 'new/SKILL.md'), 'same\n');
    assert.equal(diffDirs(dir, 'old', 'new'), '');

    writeFileSync(join(dir, 'new/SKILL.md'), '\x1b[31mchanged\x1b[0m\n');
    const out = diffDirs(dir, 'old', 'new');
    assert.match(out, /changed/);
    assert.doesNotMatch(out, /\x1b/);

    assert.throws(() => diffDirs(dir, 'old', 'does-not-exist'), /git diff failed/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('workflow skills pass optional Decision and Venue inputs to their tools', () => {
  assert.match(read('plugin/skills/evidence-brief/SKILL.md'), /translate-to-practice.*decision/i);
  assert.match(read('plugin/skills/peer-review-pass/SKILL.md'), /peer-review.*venue/i);
});
