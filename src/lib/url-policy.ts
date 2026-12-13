/**
 * Which URLs and addresses the server may retrieve.
 *
 * This is the application-level check: scheme and literal host only. A hostname
 * that resolves (or redirects) to a private address passes here and must be
 * stopped where the connection is made, using isBlockedAddress on the resolved
 * address.
 */

import { BlockList, isIP } from 'node:net';

const blockedV4 = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT, also used by overlay VPNs
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // 6to4 relay
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, broadcast
] as const) {
  blockedV4.addSubnet(net, prefix, 'ipv4');
}

// IPv6 is allow-first: only global unicast is reachable, which refuses loopback,
// unspecified, link-local, unique-local, multicast and local-use NAT64.
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

const blockedGlobalV6 = new BlockList();
for (const [net, prefix] of [
  ['2001::', 23], // IETF protocol assignments, including Teredo
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4 (embeds an IPv4 address)
  ['3fff::', 20], // documentation
] as const) {
  blockedGlobalV6.addSubnet(net, prefix, 'ipv6');
}

/** IPv6 forms that carry an IPv4 destination in their last 32 bits. */
const embeddedV4 = new BlockList();
embeddedV4.addSubnet('::ffff:0:0', 96, 'ipv6'); // IPv4-mapped
embeddedV4.addSubnet('64:ff9b::', 96, 'ipv6'); // NAT64

/** The last 32 bits of an IPv6 address, as a dotted quad. */
function lowIpv4(ip: string): string {
  // The URL parser canonicalises to hex groups with at most one '::'.
  const canonical = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  const [head = '', tail] = canonical.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = new Array<string>(8 - left.length - right.length).fill('0');
  const [high = 0, low = 0] = [...left, ...zeros, ...right].slice(6).map((g) => Number.parseInt(g, 16));
  return [high >> 8, high & 0xff, low >> 8, low & 0xff].join('.');
}

/** The IPv4 destination carried by a mapped or NAT64 IPv6 address (without a zone), if any. */
export function embeddedIpv4(ip: string): string | undefined {
  return isIP(ip) === 6 && embeddedV4.check(ip, 'ipv6') ? lowIpv4(ip) : undefined;
}

/** True unless `ip` is a public unicast address. Anything that is not an IP is blocked. */
export function isBlockedAddress(ip: string): boolean {
  if (isIP(ip) === 0) return true; // the whole string, so a malformed zone cannot be stripped away
  const bare = ip.split('%')[0] ?? ''; // drop any IPv6 zone id
  const family = isIP(bare);
  if (family === 4 && bare !== ip) return true; // only IPv6 has zones
  if (family === 4) return blockedV4.check(bare, 'ipv4');
  if (family !== 6) return true;
  const v4 = embeddedIpv4(bare);
  if (v4 !== undefined) return blockedV4.check(v4, 'ipv4');
  return !globalV6.check(bare, 'ipv6') || blockedGlobalV6.check(bare, 'ipv6');
}

/**
 * Parse `raw` and refuse anything that is not a public http(s) URL.
 *
 * Callers must fetch the returned URL's `href`, not `raw`: other clients parse
 * some inputs (backslashes, for one) differently and reach another host.
 */
export function assertPublicWebUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`Invalid URL: ${raw}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Unsupported URL scheme '${url.protocol}' (allowed: http, https)`);
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (host === 'localhost' || host.endsWith('.localhost') || (isIP(host) !== 0 && isBlockedAddress(host))) {
    throw new Error(`Refusing to retrieve a local or private address: ${url.hostname}`);
  }
  return url;
}
