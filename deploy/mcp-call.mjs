// Helper for verify.sh. It is piped into `node --input-type=module -` inside the
// server container, so it has no files of its own to import.
//
//   fetch URL METHOD    call the server's fetch-url tool and print its answer
//   timeout-check URL   force a Scrapling timeout and count what is left running

import { readdirSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

// Node may or may not keep the '-' that stood for standard input.
const [command, url, method] = process.argv.slice(1).filter((arg) => arg !== '-');

async function fetchUrl() {
  const port = process.env.RESEARCH_MCP_PORT || '8080';
  const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'x-api-key': process.env.RESEARCH_MCP_API_KEY ?? '',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'fetch-url', arguments: { url, method } },
    }),
    signal: AbortSignal.timeout(180_000),
  });
  const text = await res.text();
  const line = text.split('\n').find((l) => l.startsWith('data: '));
  const reply = line ? JSON.parse(line.slice(6)) : undefined;
  if (!res.ok || !reply?.result) throw new Error(`HTTP ${res.status}, no tool result`);
  console.log(reply.result.isError ? 'TOOL ERROR' : 'TOOL OK');
  console.log(reply.result.content?.[0]?.text ?? '');
}

/** Browser, driver and Scrapling processes, and any process left unreaped. */
function processes() {
  let browsers = 0;
  let zombies = 0;
  for (const pid of readdirSync('/proc').filter((name) => /^\d+$/.test(name))) {
    if (Number(pid) === process.pid) continue;
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
      if (stat.slice(stat.lastIndexOf(')') + 2).startsWith('Z')) zombies += 1;
      if (/chrom|headless|scrapling|patchright|playwright/i.test(readFileSync(`/proc/${pid}/cmdline`, 'utf8'))) browsers += 1;
    } catch {
      // It exited while being read.
    }
  }
  return { browsers, zombies };
}

async function timeoutCheck() {
  const { run } = await import(`${process.env.VERIFY_APP_DIR || '/app'}/dist/lib/shell.js`);
  const args = ['extract', 'stealthy-fetch', url, '/tmp/verify-timeout.html', '--solve-cloudflare', '--timeout', '60000'];
  if (process.env.RESEARCH_MCP_PROXY) args.push('--proxy', process.env.RESEARCH_MCP_PROXY);

  let during = 0;
  const sample = setTimeout(() => (during = processes().browsers), 8_000);
  let timedOut = false;
  try {
    await run('scrapling', args, { timeoutMs: 9_000, killGroup: true });
  } catch (error) {
    timedOut = /timed out/.test(error.message);
  }
  clearTimeout(sample);
  await sleep(5_000);
  const { browsers, zombies } = processes();
  console.log(JSON.stringify({ timedOut, during, after: browsers, zombies }));
}

if (command === 'fetch') await fetchUrl();
else if (command === 'timeout-check') await timeoutCheck();
else throw new Error(`unknown command: ${command}`);
