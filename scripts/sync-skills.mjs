#!/usr/bin/env node
/**
 * Vendors an official skill into plugin/skills at a pinned upstream commit.
 *
 *   node scripts/sync-skills.mjs <skill> <commit>
 *
 * Copies the upstream skill folder and its licence, records the commit, removes
 * any allowed-tools grant from the SKILL.md frontmatter and prints the diff.
 * The upstream text is otherwise untouched. Nothing downloaded is ever run.
 * Read the diff before committing it.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILLS = {
  'scrapling-official': { repo: 'D4Vinci/Scrapling', path: 'agent-skill/Scrapling-Skill' },
  'playwright-cli': { repo: 'microsoft/playwright-cli', path: 'skills/playwright-cli' },
};

const LICENCE = /^(LICEN[CS]E|NOTICE|COPYING)(\.txt|\.md)?$/i;

/** Removes the allowed-tools key, and any list under it, from the frontmatter only. */
export function stripAllowedTools(text) {
  return text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, (head) =>
    head.replace(/^allowed-tools[ \t]*:.*\r?\n(?:(?:[ \t]+|-[ \t]).*\r?\n)*/gim, ''),
  );
}

/** Removes ANSI escape sequences and C0/C1 control characters (keeping tab, LF and CR) from terminal output. */
export function sanitiseTerminal(text) {
  return text
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, '');
}

/** Refuses to overwrite a skill folder that has uncommitted changes in git. */
export function assertCleanDestination(repoRoot, relDest) {
  const status = spawnSync('git', ['status', '--porcelain', '--', relDest], { cwd: repoRoot, encoding: 'utf8' });
  if (status.error) throw new Error(`git status failed: ${status.error.message}`);
  if (status.status !== 0) {
    throw new Error(`git status failed (exit ${String(status.status)}): ${(status.stderr || '').trim()}`);
  }
  if (status.stdout.trim()) {
    throw new Error(`Refusing to overwrite uncommitted edits in ${relDest}. Commit or discard them first.`);
  }
}

/** Runs `git diff --no-index` between two directories, throwing on failure and returning sanitised output. */
export function diffDirs(cwd, oldDir, newDir) {
  // git diff --no-index also exits 1 when a path is missing, so check that first.
  for (const dir of [oldDir, newDir]) {
    if (!existsSync(resolve(cwd, dir))) throw new Error(`git diff failed: ${dir} does not exist`);
  }
  const diff = spawnSync(
    'git',
    ['--no-pager', 'diff', '--no-index', '--no-ext-diff', '--no-color', oldDir, newDir],
    { cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  if (diff.error) throw new Error(`git diff failed: ${diff.error.message}`);
  // git diff --no-index exits 0 when identical, 1 when differences exist, and >1 on error.
  if (diff.status !== 0 && diff.status !== 1) {
    throw new Error(`git diff failed (exit ${String(diff.status)}): ${(diff.stderr || '').trim()}`);
  }
  return sanitiseTerminal(diff.stdout || '');
}

// No redirects are followed, so every byte comes from the host named here.
function download(url) {
  const out = execFileSync('curl', ['-q', '-fsS', '--proto', '=https', '-w', '\n%{http_code}', url], {
    maxBuffer: 32 * 1024 * 1024,
  });
  const split = out.lastIndexOf(0x0a);
  const code = split === -1 ? '' : out.subarray(split + 1).toString('ascii');
  if (code !== '200') throw new Error(`Unexpected HTTP status ${code || '(none)'} for ${url}`);
  return out.subarray(0, split);
}

function sync(skill, commit) {
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  const relDest = `plugin/skills/${skill}`;
  assertCleanDestination(repoRoot, relDest);

  const { repo, path } = SKILLS[skill];
  const tree = JSON.parse(download(`https://api.github.com/repos/${repo}/git/trees/${commit}?recursive=1`));
  if (tree.truncated) throw new Error('GitHub truncated the file listing');

  const staging = mkdtempSync(join(tmpdir(), 'sync-skills-'));
  try {
    const fresh = join(staging, 'new');
    const save = (name, data) => {
      const target = join(fresh, name);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, data);
    };
    const fetchFile = (file) =>
      download(`https://raw.githubusercontent.com/${repo}/${commit}/${file.split('/').map(encodeURIComponent).join('/')}`);

    const names = [];
    for (const entry of tree.tree) {
      if (entry.type === 'tree' || !entry.path.startsWith(`${path}/`)) continue;
      const name = entry.path.slice(path.length + 1);
      // Symlinks and submodules are refused, as is any name that could leave the folder.
      if (!['100644', '100755'].includes(entry.mode) || name.split('/').some((part) => ['', '.', '..'].includes(part))) {
        throw new Error(`Refusing upstream entry ${entry.mode} ${entry.path}`);
      }
      save(name, fetchFile(entry.path));
      names.push(name);
    }
    if (!names.includes('SKILL.md')) throw new Error(`No SKILL.md under ${repo}/${path} at ${commit}`);

    const licences = tree.tree.filter((e) => e.type === 'blob' && LICENCE.test(e.path)).map((e) => e.path);
    if (!licences.length) throw new Error(`No licence file in ${repo} at ${commit}`);
    for (const file of licences) {
      if (!names.includes(file)) save(file, fetchFile(file));
    }

    const skillFile = join(fresh, 'SKILL.md');
    const original = readFileSync(skillFile, 'utf8');
    const stripped = stripAllowedTools(original);
    writeFileSync(skillFile, stripped);
    // Apache-2.0 asks for changed files to be marked; the note sits here, not in upstream text.
    const changes = stripped === original ? 'none' : 'allowed-tools removed from the SKILL.md frontmatter';
    save('UPSTREAM', `repository: https://github.com/${repo}\npath: ${path}\ncommit: ${commit}\nchanges: ${changes}\n`);

    const dest = join(repoRoot, relDest);
    const old = join(staging, 'old');
    mkdirSync(old);
    if (existsSync(dest)) cpSync(dest, old, { recursive: true });
    const output = diffDirs(staging, 'old', 'new');
    if (output) process.stdout.write(output);

    rmSync(dest, { recursive: true, force: true });
    cpSync(fresh, dest, { recursive: true });
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [skill, commit] = process.argv.slice(2);
  if (!Object.hasOwn(SKILLS, skill ?? '') || !/^[0-9a-f]{40}$/.test(commit ?? '')) {
    console.error(`Usage: node scripts/sync-skills.mjs <${Object.keys(SKILLS).join('|')}> <40-character commit>`);
    process.exit(2);
  }
  sync(skill, commit);
}
