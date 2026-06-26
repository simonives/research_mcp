/**
 * Resources barrel — registers the methodology knowledge base with the
 * McpServer instance. Populated in Phase 1 as the canon is codified.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerResources(_server: McpServer): void {
  // Methodology resources (research-design, reporting-standards, ethics, …)
  // are registered here as they are codified into src/lib/data/.
}
