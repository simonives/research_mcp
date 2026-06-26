/**
 * Tools barrel — registers all tools with the McpServer instance.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerFetchUrlTool } from './fetch-url.js';
import { registerScopeQuestionTool } from './scope-question.js';
import { registerDesignStudyTool } from './design-study.js';

export function registerTools(server: McpServer): void {
  // Retrieval
  registerFetchUrlTool(server);

  // Research craft
  registerScopeQuestionTool(server);
  registerDesignStudyTool(server);
}
