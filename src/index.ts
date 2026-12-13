/**
 * research_mcp — Entry Point
 *
 * Builds the McpServer for the profile named by RESEARCH_MCP_PROFILE and
 * connects it via StdioServerTransport.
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

  const server = createServer(profile);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  logger.info('Server connected via stdio transport');
}

main().catch((error: unknown) => {
  logger.error('Fatal error during server startup', error);
  process.exit(1);
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled rejection', reason);
  process.exit(1);
});
