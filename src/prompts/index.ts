/**
 * Prompts barrel — registers end-to-end research workflows with the
 * McpServer instance. Populated as Phase 1 craft tools land.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerPrompts(_server: McpServer): void {
  // Workflow prompts (systematic-review, study-design-sprint, evidence-brief, …)
  // are registered here once their underlying tools exist.
}
