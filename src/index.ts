/**
 * research_mcp — Entry Point
 *
 * Serves the profile named by RESEARCH_MCP_PROFILE: `local` over stdio only,
 * `server` over HTTP only.
 *
 * IMPORTANT: Nothing may write to stdout. The stdio transport uses stdout
 * exclusively for JSON-RPC communication. All diagnostic output must go to
 * stderr via the logger.
 */

// MUST be first: populates process.env from .env before other modules load.
import './lib/load-env.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { logger } from './logger.js';
import { createServer, parseProfile, SERVER_NAME, SERVER_VERSION } from './server.js';

async function main(): Promise<void> {
  const profile = parseProfile(process.env['RESEARCH_MCP_PROFILE']);
  logger.info(`Starting ${SERVER_NAME} v${SERVER_VERSION} (${profile} profile)`);

  if (profile === 'server') {
    await serveHttp();
    return;
  }

  const server = createServer(profile);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  logger.info('Server connected via stdio transport');
}

async function serveHttp(): Promise<void> {
  const value = process.env['RESEARCH_MCP_PORT'] || '8080';
  const port = Number(value);
  if (!/^\d+$/.test(value) || port > 65535) throw new Error(`RESEARCH_MCP_PORT is not a port number (got '${value}')`);
  const host = process.env['RESEARCH_MCP_HOST'] || '0.0.0.0';

  // Imported here so the local profile never loads a listener.
  const { startHttp } = await import('./http.js');
  const http = await startHttp({ apiKey: process.env['RESEARCH_MCP_API_KEY'] ?? '', port, host });
  const address = http.address();
  logger.info(`Server listening for HTTP on ${host}:${typeof address === 'object' ? address?.port : port}`);
}

main().catch((error: unknown) => {
  // The logger serialises an Error as {}, so pass the message.
  logger.error('Fatal error during server startup', error instanceof Error ? error.message : error);
  process.exit(1);
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', error.stack ?? error.message);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled rejection', reason instanceof Error ? (reason.stack ?? reason.message) : String(reason));
  process.exit(1);
});
