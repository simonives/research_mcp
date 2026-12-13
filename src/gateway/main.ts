/**
 * Gateway entry point. Configuration comes from the environment only, and a
 * missing or invalid value stops the process before anything listens.
 */

import { logger } from '../logger.js';
import { parseDenyCidrs } from './policy.js';
import { createForwarder, createProxy, parseAuthority } from './proxy.js';

function port(name: string, fallback?: number): number {
  const raw = process.env[name]?.trim() || String(fallback ?? '');
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || value < 1 || value > 65535) throw new Error(`${name} must be a port number`);
  return value;
}

function main(): void {
  const listenPort = port('GATEWAY_LISTEN_PORT');
  const target = parseAuthority(process.env['GATEWAY_TARGET']?.trim() ?? '');
  if (!target) throw new Error('GATEWAY_TARGET must be host:port');
  const proxyPort = port('GATEWAY_PROXY_PORT', 3128);
  const allowHosts = (process.env['EGRESS_ALLOW_HOSTS'] ?? '')
    .split(',')
    .map((host) => host.trim())
    .filter(Boolean);
  const deny = parseDenyCidrs(process.env['EGRESS_DENY_CIDRS'] ?? '');
  // Binds the proxy alone, so it can be kept off the gateway's outward network. Unset: every interface.
  const proxyHost = process.env['GATEWAY_PROXY_HOST']?.trim() || undefined;

  const onListenError = (label: string) => (error: Error): void => {
    logger.error(`${label} failed to listen`, error.message);
    process.exit(1);
  };

  const proxy = createProxy({ allowHosts, deny });
  proxy.on('error', onListenError('Egress proxy'));
  proxy.listen(proxyPort, proxyHost, () =>
    logger.info('Egress proxy listening', { allowHosts, denyRules: deny.rules.length }),
  );

  const forwarder = createForwarder(target);
  forwarder.on('error', onListenError('Forwarder'));
  forwarder.listen(listenPort, () => logger.info('Forwarder listening'));
}

try {
  main();
} catch (error) {
  logger.error('Gateway failed to start', error instanceof Error ? error.message : String(error));
  process.exit(1);
}
