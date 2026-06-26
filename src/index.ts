/**
 * research_mcp — Entry Point
 *
 * Initialises the McpServer, registers all tools, resources, and prompts,
 * then connects via StdioServerTransport.
 *
 * IMPORTANT: Nothing may write to stdout. The stdio transport uses stdout
 * exclusively for JSON-RPC communication. All diagnostic output must go to
 * stderr via the logger.
 */

// MUST be first: populates process.env from .env before other modules load.
import './lib/load-env.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { logger } from './logger.js';
import { registerTools } from './tools/index.js';
import { registerResources } from './resources/index.js';
import { registerPrompts } from './prompts/index.js';

const SERVER_NAME = 'research-mcp-server';
const SERVER_VERSION = '0.1.0';

async function main(): Promise<void> {
  logger.info(`Starting ${SERVER_NAME} v${SERVER_VERSION}`);

  const server = new McpServer(
    {
      name: SERVER_NAME,
      version: SERVER_VERSION,
    },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
    },
  );

  registerTools(server);
  logger.info('Tools registered');

  registerResources(server);
  logger.info('Resources registered');

  registerPrompts(server);
  logger.info('Prompts registered');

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
