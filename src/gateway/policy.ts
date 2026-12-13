/**
 * Where the gateway may connect.
 *
 * A name is resolved here, once, and every address it has is checked. Callers
 * connect to the returned address and never to the name, so a second DNS answer
 * cannot redirect the connection (DNS rebinding).
 */

import { Resolver } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { embeddedIpv4, isBlockedAddress } from '../lib/url-policy.js';

export type Lookup = (host: string) => Promise<{ address: string; family: number }[]>;

/** The part of a DNS resolver the lookup uses. */
export interface DnsResolver {
  resolve4(host: string): Promise<string[]>;
  resolve6(host: string): Promise<string[]>;
  cancel(): void;
}

/**
 * A lookup over c-ares, not getaddrinfo. getaddrinfo runs on Node's small thread pool, where
 * names whose servers never answer could pin every thread; c-ares is asynchronous and gives
 * up after its own timeout. The number of lookups in flight is capped as well.
 */
export function createLookup(resolver: DnsResolver, opts: { maxInFlight?: number } = {}): Lookup {
  const maxInFlight = opts.maxInFlight ?? 64;
  let inFlight = 0;
  return async (host) => {
    if (inFlight >= maxInFlight) throw new Error('DNS is busy; try again shortly');
    inFlight += 1;
    try {
      const [v4, v6] = await Promise.allSettled([resolver.resolve4(host), resolver.resolve6(host)]);
      const found = [
        ...(v4.status === 'fulfilled' ? v4.value.map((address) => ({ address, family: 4 })) : []),
        ...(v6.status === 'fulfilled' ? v6.value.map((address) => ({ address, family: 6 })) : []),
      ];
      if (found.length) return found;
      const reason = v4.status === 'rejected' ? v4.reason : v6.status === 'rejected' ? v6.reason : undefined;
      throw reason instanceof Error ? reason : new Error(`no address for ${host}`);
    } finally {
      inFlight -= 1;
    }
  };
}

const DEFAULT_DNS_SERVERS = ['1.1.1.1', '9.9.9.9'];

/**
 * The resolvers the gateway asks, from EGRESS_DNS_SERVERS (comma-separated addresses).
 * Unset, they are public ones: a page must not be able to learn which names the host's own
 * resolver (the LAN's, or the tailnet's) answers. Throws on anything that is not an address.
 */
export function parseDnsServers(value: string | undefined): string[] {
  const entries = (value ?? '').split(',').map((e) => e.trim()).filter(Boolean);
  if (!entries.length) {
    if ((value ?? '').trim()) throw new Error('EGRESS_DNS_SERVERS: no address given');
    return [...DEFAULT_DNS_SERVERS];
  }
  for (const entry of entries) {
    if (!isIP(entry)) throw new Error(`EGRESS_DNS_SERVERS: not an IP address: ${entry}`);
  }
  return entries;
}

function createSystemLookup(): Lookup {
  const resolver = new Resolver({ timeout: 3_000, tries: 2 });
  resolver.setServers(parseDnsServers(process.env['EGRESS_DNS_SERVERS']));
  return createLookup(resolver);
}

export const systemLookup: Lookup = createSystemLookup();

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

/** An allow-list entry: `host`, `host:port`, or `[ipv6]:port`. Without a port, 80 and 443. */
function parseAllowEntry(entry: string): { host: string; port?: number } {
  const bracketed = /^\[(.+)\]:(\d{1,5})$/.exec(entry);
  if (bracketed) return { host: normaliseHost(bracketed[1]!), port: Number(bracketed[2]) };
  // More than one colon and no brackets is a bare IPv6 address.
  const named = /^([^:]+):(\d{1,5})$/.exec(entry);
  if (named) return { host: normaliseHost(named[1]!), port: Number(named[2]) };
  return { host: normaliseHost(entry) };
}

/**
 * Whether `host` (on `port`, if given) is on the allow-list. A bare entry covers ports 80 and
 * 443; `host:port` covers that port alone. With no port the check is on the name.
 */
export function isAllowListed(host: string, allowHosts: string[], port?: number): boolean {
  const name = normaliseHost(host);
  return allowHosts.some((entry) => {
    const allowed = parseAllowEntry(entry);
    if (allowed.host !== name) return false;
    if (port === undefined) return true;
    return allowed.port === undefined ? port === 80 || port === 443 : allowed.port === port;
  });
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
  opts: { allowHosts: string[]; lookup: Lookup; deny?: BlockList; lookupTimeoutMs?: number; port?: number },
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

  if (!isAllowListed(name, opts.allowHosts, opts.port)) {
    if (found.some((a) => isBlockedAddress(a.address))) throw new EgressRefused('local or private address');
    const { deny } = opts;
    if (deny && found.some((a) => isDenied(a.address, deny))) throw new EgressRefused('denied address');
  }
  return chosen.address;
}
