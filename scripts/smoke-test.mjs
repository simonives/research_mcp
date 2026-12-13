#!/usr/bin/env node
/**
 * Smoke / regression harness for research_mcp.
 *
 * Spawns the built server once per profile (server over HTTP on loopback with a
 * throwaway key, local over stdio), exercises the MCP protocol, and asserts each tool's contract. Offline (deterministic, no network) cases always run;
 * networked cases run only with `--online`.
 *
 *   node scripts/smoke-test.mjs           # offline suite (CI-safe)
 *   node scripts/smoke-test.mjs --online  # + live connector checks
 *
 * Exits non-zero if any case fails.
 */

import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const SERVER = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const ONLINE = process.argv.includes('--online');

function stdioClient(profile) {
  const child = spawn(process.execPath, [SERVER], {
    stdio: ['pipe', 'pipe', 'ignore'],
    env: { ...process.env, RESEARCH_MCP_PROFILE: profile },
  });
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

// Starts the server profile on a free loopback port and talks to it over HTTP.
async function httpClient() {
  const apiKey = randomBytes(24).toString('hex');
  const child = spawn(process.execPath, [SERVER], {
    stdio: ['ignore', 'ignore', 'pipe'],
    env: {
      ...process.env,
      RESEARCH_MCP_PROFILE: 'server',
      RESEARCH_MCP_API_KEY: apiKey,
      RESEARCH_MCP_HOST: '127.0.0.1',
      RESEARCH_MCP_PORT: '0',
    },
  });
  let stderr = '';
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server did not start: ${stderr}`)), 15000);
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      const match = /listening for HTTP on 127\.0\.0\.1:(\d+)/.exec(stderr);
      if (!match) return;
      clearTimeout(timer);
      resolve(Number(match[1]));
    });
    child.once('exit', (code) => reject(new Error(`server exited ${code}: ${stderr}`)));
  });
  let id = 0;

  async function post(message) {
    const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'x-api-key': apiKey,
      },
      body: JSON.stringify({ jsonrpc: '2.0', ...message }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text}`);
    return text;
  }

  return {
    async send(method, params) {
      const myId = ++id;
      const text = await post({ id: myId, method, params });
      // The reply arrives as server-sent events, one JSON-RPC message per data line.
      for (const line of text.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        const msg = JSON.parse(line.slice(6));
        if (msg.id === myId) return msg;
      }
      throw new Error(`no reply to ${method}`);
    },
    async notify(method, params) {
      await post({ method, params });
    },
    close() {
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
  ['check-reporting', { document: 'We randomised 200 staff to a four-day week or usual hours.', study_type: 'rct' }, /CONSORT 2025/],
  ['check-reporting', { document: 'We developed a model predicting voluntary attrition from HRIS data.', study_type: 'prediction-model' }, /TRIPOD\+AI/],
  ['check-reporting', { document: 'We mapped the literature on AI use in performance management.', study_type: 'scoping-review' }, /PRISMA-ScR/],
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

const LOCAL_TOOLS = ['extract-from-pdf', 'vault-read', 'vault-search', 'vault-write-note', 'zotero-save', 'zotero-search'];

async function connect(profile) {
  const client = profile === 'server' ? await httpClient() : stdioClient(profile);
  const init = await client.send('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'smoke', version: '0' },
  });
  await client.notify('notifications/initialized', {});
  check('initialize', init.result?.serverInfo?.name === 'research-mcp-server');
  const tools = (await client.send('tools/list')).result.tools;
  return { client, capabilities: init.result?.capabilities ?? {}, tools };
}

async function serverProfile() {
  console.log('\nserver profile');
  const { client, capabilities, tools } = await connect('server');
  check('tools/list = 22', tools.length === 22, `(got ${tools.length})`);
  check('no vault or zotero tools', !tools.some((t) => /^(vault|zotero)-/.test(t.name)));
  check('no prompts capability', capabilities.prompts === undefined);
  const resources = (await client.send('resources/list')).result.resources;
  check('resources/list = 11', resources.length === 11, `(got ${resources.length})`);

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
}

async function localProfile() {
  console.log('\nlocal profile');
  const { client, capabilities, tools } = await connect('local');
  const names = tools.map((t) => t.name).sort();
  check('tools/list = 6 local tools', names.join() === LOCAL_TOOLS.join(), `(got ${names.join()})`);
  check('no resources capability', capabilities.resources === undefined);
  check('no prompts capability', capabilities.prompts === undefined);
  const r = await callText(client, 'extract-from-pdf', { source: 'https://example.com/a.pdf' });
  check('extract-from-pdf refuses a URL', r.isError && /server/.test(r.text));
  client.close();
}

async function main() {
  await serverProfile();
  await localProfile();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error('Harness error:', e);
  process.exit(1);
});
