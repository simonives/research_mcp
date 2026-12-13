/**
 * Where the gateway may connect.
 *
 * A name is resolved here, once, and every address it has is checked. Callers
 * connect to the returned address and never to the name, so a second DNS answer
 * cannot redirect the connection (DNS rebinding).
 */

import { lookup as dnsLookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { embeddedIpv4, isBlockedAddress } from '../lib/url-policy.js';

export type Lookup = (host: string) => Promise<{ address: string; family: number }[]>;

export const systemLookup: Lookup = (host) => dnsLookup(host, { all: true, verbatim: true });

export const LOOKUP_TIMEOUT_MS = 5_000;

/**
 * The operator's extra refusals, for public addresses that are still not to be
 * reached (the host's own, for one). Comma-separated `address/prefix` entries.
 * Throws on any malformed entry, so a typo never silently opens a range.
 */
export function parseDenyCidrs(value: string): BlockList {
  const list = new BlockList();
  for (const entry of value.split(',').map((e) => e.trim()).filter(Boolean)) {
    const [, address = '', bits = ''] = /^([0-9a-fA-F:.]+)\/(\d{1,3})$/.exec(entry) ?? [];
    const family = isIP(address);
    if (!family || Number(bits) > (family === 4 ? 32 : 128)) {
      throw new Error(`EGRESS_DENY_CIDRS: not a CIDR: ${entry}`);
    }
    list.addSubnet(address, Number(bits), family === 4 ? 'ipv4' : 'ipv6');
  }
  return list;
}

/** Whether `ip`, or the IPv4 destination embedded in it, is in `deny`. */
function isDenied(ip: string, deny: BlockList): boolean {
  const bare = ip.split('%')[0] ?? '';
  if (isIP(bare) === 4) return deny.check(bare, 'ipv4');
  const v4 = embeddedIpv4(bare);
  return deny.check(bare, 'ipv6') || (v4 !== undefined && deny.check(v4, 'ipv4'));
}

/** `promise`, or a rejection after `ms`. The lookup itself cannot be cancelled. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error('DNS lookup timed out')), ms);
    promise.then(done, fail).finally(() => clearTimeout(timer));
  });
}

export class EgressRefused extends Error {
  override name = 'EgressRefused';
}

/** Lower case, without IPv6 brackets or trailing dots. */
export function normaliseHost(host: string): string {
  return host.toLowerCase().replace(/^\[(.*)\]$/, '$1').replace(/\.+$/, '');
}

export function isAllowListed(host: string, allowHosts: string[]): boolean {
  const name = normaliseHost(host);
  return allowHosts.some((allowed) => normaliseHost(allowed) === name);
}

/**
 * The address to connect to for `host`.
 *
 * Refuses a host with any non-public or denied address, unless the host itself is
 * allow-listed. Rejects with EgressRefused for a refusal, and with another error
 * for a name that does not resolve in time.
 */
export async function resolveAllowed(
  host: string,
  opts: { allowHosts: string[]; lookup: Lookup; deny?: BlockList; lookupTimeoutMs?: number },
): Promise<string> {
  const name = normaliseHost(host);
  if (!name) throw new EgressRefused('empty host');

  const family = isIP(name);
  const found = family
    ? [{ address: name, family }]
    : await withTimeout(opts.lookup(name), opts.lookupTimeoutMs ?? LOOKUP_TIMEOUT_MS);
  // IPv4 first: only one address is tried, and container networks often lack IPv6.
  const chosen = found.find((a) => a.family === 4) ?? found[0];
  if (!chosen) throw new EgressRefused('no address');

  if (!isAllowListed(name, opts.allowHosts)) {
    if (found.some((a) => isBlockedAddress(a.address))) throw new EgressRefused('local or private address');
    const { deny } = opts;
    if (deny && found.some((a) => isDenied(a.address, deny))) throw new EgressRefused('denied address');
  }
  return chosen.address;
}
