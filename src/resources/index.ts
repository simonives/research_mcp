/**
 * Resources barrel — registers the methodology knowledge base with the
 * McpServer instance. The canon (src/lib/data) is exposed as readable
 * research:// resources so clients can consult it directly.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerCanonResources } from './canon.js';

export function registerResources(server: McpServer): void {
  registerCanonResources(server);
}
