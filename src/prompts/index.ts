/**
 * Prompts barrel — registers end-to-end research workflows with the
 * McpServer instance. Each prompt orchestrates the craft tools into a
 * complete workflow.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerStudyDesignSprintPrompt } from './study-design-sprint.js';
import { registerSystematicReviewPrompt } from './systematic-review.js';
import { registerEvidenceBriefPrompt } from './evidence-brief.js';
import { registerPeerReviewPassPrompt } from './peer-review-pass.js';

export function registerPrompts(server: McpServer): void {
  registerStudyDesignSprintPrompt(server);
  registerSystematicReviewPrompt(server);
  registerEvidenceBriefPrompt(server);
  registerPeerReviewPassPrompt(server);
}
