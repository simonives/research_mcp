/**
 * Tools barrel — registers all tools with the McpServer instance.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerFetchUrlTool } from './fetch-url.js';

export function registerTools(server: McpServer): void {
  registerFetchUrlTool(server);
}
