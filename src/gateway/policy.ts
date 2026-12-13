/**
 * Where the gateway may connect.
 *
 * A name is resolved here, once, and every address it has is checked. Callers
 * connect to the returned address and never to the name, so a second DNS answer
 * cannot redirect the connection (DNS rebinding).
 */

import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { isBlockedAddress } from '../lib/url-policy.js';

export type Lookup = (host: string) => Promise<{ address: string; family: number }[]>;

export const systemLookup: Lookup = (host) => dnsLookup(host, { all: true, verbatim: true });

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
 * Refuses a host with any non-public address, unless the host itself is
 * allow-listed. Rejects with EgressRefused for a refusal, and with the lookup's
 * own error for a name that does not resolve.
 */
export async function resolveAllowed(host: string, opts: { allowHosts: string[]; lookup: Lookup }): Promise<string> {
  const name = normaliseHost(host);
  if (!name) throw new EgressRefused('empty host');

  const family = isIP(name);
  const found = family ? [{ address: name, family }] : await opts.lookup(name);
  // IPv4 first: only one address is tried, and container networks often lack IPv6.
  const chosen = found.find((a) => a.family === 4) ?? found[0];
  if (!chosen) throw new EgressRefused('no address');

  if (!isAllowListed(name, opts.allowHosts) && found.some((a) => isBlockedAddress(a.address))) {
    throw new EgressRefused('local or private address');
  }
  return chosen.address;
}
