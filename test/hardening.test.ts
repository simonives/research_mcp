import test from 'node:test';
import assert from 'node:assert/strict';
import { chromiumLaunchOptions, curlArgs, wgetArgs, type RungOptions } from '../src/lib/fetch.js';
import { childEnv } from '../src/lib/shell.js';

const SECRETS = {
  RESEARCH_MCP_API_KEY: 'k'.repeat(40),
  RESEARCH_MCP_BRAVE_KEY: 'brave',
  RESEARCH_MCP_CONTACT: 'someone@example.invalid',
  AWS_SECRET_ACCESS_KEY: 'aws',
};

const BASE_ENV = {
  PATH: '/usr/bin',
  HOME: '/tmp',
  LANG: 'C.UTF-8',
  PLAYWRIGHT_BROWSERS_PATH: '/opt/ms-playwright',
  HTTPS_PROXY: 'http://research-gateway:3128',
};

function opts(proxy?: string): RungOptions {
  return {
    timeoutMs: 30_000,
    userAgent: 'test',
    maxBytes: 1024,
    deadlineAt: Date.now() + 60_000,
    ...(proxy ? { proxy } : {}),
  };
}

test('childEnv keeps the allow-listed variables and drops every secret', () => {
  const env = childEnv({ ...BASE_ENV, ...SECRETS });
  assert.deepEqual(env, BASE_ENV);
  for (const name of Object.keys(SECRETS)) assert.equal(env[name], undefined, name);
});

test('chromium is launched with the filtered environment and WebRTC held to the proxy', () => {
  const launch = chromiumLaunchOptions('http://research-gateway:3128');
  assert.ok(launch.env, 'an explicit env is passed');
  for (const name of Object.keys(SECRETS)) assert.equal(launch.env[name], undefined, name);
  assert.ok(launch.args?.includes('--force-webrtc-ip-handling-policy=disable_non_proxied_udp'));
  assert.ok(launch.args?.some((a) => a.startsWith('--js-flags=') && a.includes('--max-old-space-size=')));
  // The same holds with no proxy.
  assert.ok(chromiumLaunchOptions(undefined).args?.includes('--force-webrtc-ip-handling-policy=disable_non_proxied_udp'));
});

test('curl does not ask for compressed bodies, which would bypass its size limit', () => {
  const args = curlArgs('http://example.invalid/', '/tmp/body', opts());
  assert.ok(!args.includes('--compressed'));
  assert.ok(args.includes('--max-filesize'));
});

test('wget routes ftp through the proxy, limits redirects and does not decompress', () => {
  const proxy = 'http://research-gateway:3128';
  const args = wgetArgs('http://example.invalid/', '/tmp/body', opts(proxy));
  assert.ok(args.includes(`ftp_proxy=${proxy}`));
  assert.ok(args.includes('--max-redirect=10'));
  assert.ok(!args.some((a) => a.startsWith('--compression')));
  assert.ok(args.includes('--no-config'));
  // Without a proxy there is nothing to point ftp at.
  assert.ok(!wgetArgs('http://example.invalid/', '/tmp/body', opts()).some((a) => a.startsWith('ftp_proxy')));
});
