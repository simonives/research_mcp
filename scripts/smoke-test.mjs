#!/usr/bin/env node
/**
 * Smoke / regression harness for research_mcp.
 *
 * Spawns the built server over stdio, exercises the MCP protocol, and asserts
 * each tool's contract. Offline (deterministic, no network) cases always run;
 * networked cases run only with `--online`.
 *
 *   node scripts/smoke-test.mjs           # offline suite (CI-safe)
 *   node scripts/smoke-test.mjs --online  # + live connector checks
 *
 * Exits non-zero if any case fails.
 */

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SERVER = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const ONLINE = process.argv.includes('--online');

function rpcClient() {
  const child = spawn('node', [SERVER], { stdio: ['pipe', 'pipe', 'ignore'] });
  const pending = new Map();
  let buffer = '';
  let id = 0;

  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString();
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.id != null && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    }
  });

  return {
    send(method, params) {
      const myId = ++id;
      return new Promise((resolve) => {
        pending.set(myId, resolve);
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: myId, method, params }) + '\n');
      });
    },
    notify(method, params) {
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
    },
    close() {
      child.stdin.end();
      child.kill();
    },
  };
}

let passed = 0;
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name} ${detail}`);
  }
}

async function callText(client, name, args) {
  const res = await client.send('tools/call', { name, arguments: args });
  const r = res.result ?? {};
  return { isError: Boolean(r.isError), text: r.content?.[0]?.text ?? '', structured: r.structuredContent };
}

// Offline cases: [tool, args, /regex the text must match/]
const OFFLINE = [
  ['scope-question', { idea: 'do four-day weeks reduce burnout' }, /FINER/],
  ['design-study', { research_question: 'does a 4-day week cause lower burnout' }, /validity/i],
  ['develop-instrument', { construct: 'engagement', mode: 'survey-scale' }, /DeVellis|reliability/i],
  ['plan-analysis', { question: 'compare burnout across groups', paradigm: 'quantitative' }, /ASA|effect size/i],
  ['appraise-evidence', { study: 'A retrospective cohort of 1200 employees compared burnout before and after.' }, /risk of bias|GRADE/i],
  ['appraise-source', { source: 'A vendor press release claiming its product is the safest in the industry.' }, /Tier/],
  ['synthesise-evidence', { question: 'what reduces burnout', studies: 'Study A (RCT); Study B (cohort)' }, /heterogeneity|GRADE/i],
  ['check-reporting', { document: 'We conducted a systematic review of remote-work interventions.', study_type: 'systematic-review' }, /PRISMA/],
  ['peer-review', { manuscript: 'We ran an RCT of a 4-day week on burnout in 200 staff.', study_type: 'rct' }, /recommendation|Major revisions/i],
  ['assess-ethics', { study: 'A survey of 500 employees linked to HR records.', involves_humans: true }, /Belmont/],
  ['translate-to-practice', { findings: 'A 4-day week cut burnout 18%.', audience: 'hrlt' }, /BLUF|Bottom line/i],
  ['people-analytics-preset', { topic: 'attrition' }, /survival|Cox/],
  ['workforce-survey-template', { constructs: ['engagement', 'psychSafety'] }, /illustrative/i],
  ['governance-check', { use_case: 'An ML model scoring candidate flight-risk from HRIS data.' }, /high-risk/i],
];

// Online cases: [tool, args, fn(result)->bool]
const ONLINE_CASES = [
  ['fetch-url', { url: 'https://example.com' }, (r) => /Example Domain/.test(r.text)],
  ['web-search', { query: 'NIST AI risk management framework', limit: 2 }, (r) => (r.structured?.count ?? 0) >= 1],
  ['search-literature', { query: 'psychological safety teams', sources: ['openalex'], limit: 2 }, (r) => (r.structured?.count ?? 0) >= 1],
  ['author-profile', { name: 'Amy Edmondson', works_limit: 1 }, (r) => r.structured?.found === true],
  ['citation-graph', { identifier: '10.2307/2666999', direction: 'cited-by', limit: 2 }, (r) => (r.structured?.citedBy?.length ?? 0) >= 1],
  ['fetch-paper', { identifier: '10.7717/peerj.4375', include_full_text: false }, (r) => /Open access|DOI:/.test(r.text)],
  ['extract-from-pdf', { source: 'https://arxiv.org/pdf/1706.03762', max_pages: 1 }, (r) => /Attention/i.test(r.text)],
  ['export-bibliography', { identifiers: ['10.7717/peerj.4375'], format: 'bibtex' }, (r) => /@\w+\{/.test(r.text)],
];

// Prompt args by name (all prompts must return messages).
const PROMPT_ARGS = {
  'study-design-sprint': { idea: 'do four-day weeks reduce burnout' },
  'systematic-review': { question: 'does remote work affect productivity' },
  'evidence-brief': { question: 'should we pilot a four-day week', audience: 'hrlt' },
  'peer-review-pass': { manuscript: 'We ran an RCT of a 4-day week on burnout in 200 staff.' },
};

async function main() {
  const client = rpcClient();

  const init = await client.send('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'smoke', version: '0' },
  });
  client.notify('notifications/initialized', {});
  check('initialize', init.result?.serverInfo?.name === 'research-mcp-server');

  const tools = (await client.send('tools/list')).result.tools;
  check('tools/list ≥ 27', tools.length >= 27, `(got ${tools.length})`);
  const resources = (await client.send('resources/list')).result.resources;
  check('resources/list = 11', resources.length === 11, `(got ${resources.length})`);
  const prompts = (await client.send('prompts/list')).result.prompts;
  check('prompts/list = 4', prompts.length === 4, `(got ${prompts.length})`);

  console.log('\nResources (read + parse JSON):');
  for (const res of resources) {
    const read = (await client.send('resources/read', { uri: res.uri })).result;
    const body = read?.contents?.[0]?.text ?? '';
    let ok = false;
    try {
      ok = body.length > 0 && typeof JSON.parse(body) === 'object';
    } catch {
      ok = false;
    }
    check(res.uri, ok, '(unreadable or invalid JSON)');
  }

  console.log('\nWorkflow prompts (get + messages):');
  for (const p of prompts) {
    const args = PROMPT_ARGS[p.name] ?? {};
    const got = (await client.send('prompts/get', { name: p.name, arguments: args })).result;
    const text = got?.messages?.[0]?.content?.text ?? '';
    check(p.name, got?.messages?.length >= 1 && text.length > 50, '(no messages)');
  }

  console.log('\nOffline tools:');
  for (const [name, args, re] of OFFLINE) {
    const r = await callText(client, name, args);
    check(name, !r.isError && re.test(r.text), r.isError ? '(isError)' : '(content assert failed)');
  }

  if (ONLINE) {
    console.log('\nOnline tools (network):');
    for (const [name, args, fn] of ONLINE_CASES) {
      try {
        const r = await callText(client, name, args);
        check(name, !r.isError && fn(r), '(assert failed)');
      } catch (e) {
        check(name, false, `(${e.message})`);
      }
    }
  } else {
    console.log('\n(skipping online cases — pass --online to include them)');
  }

  client.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error('Harness error:', e);
  process.exit(1);
});
