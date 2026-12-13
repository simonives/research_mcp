/**
 * Gateway entry point. Configuration comes from the environment only, and a
 * missing or invalid value stops the process before anything listens.
 */

import { logger } from '../logger.js';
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

  createProxy({ allowHosts }).listen(proxyPort, () => logger.info('Egress proxy listening', { allowHosts }));
  createForwarder(target).listen(listenPort, () => logger.info('Forwarder listening'));
}

try {
  main();
} catch (error) {
  logger.error('Gateway failed to start', error instanceof Error ? error.message : String(error));
  process.exit(1);
}
