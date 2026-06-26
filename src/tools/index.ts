/**
 * Tools barrel — registers all tools with the McpServer instance.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerFetchUrlTool } from './fetch-url.js';
import { registerScopeQuestionTool } from './scope-question.js';
import { registerDesignStudyTool } from './design-study.js';
import { registerAppraiseEvidenceTool } from './appraise-evidence.js';
import { registerCheckReportingTool } from './check-reporting.js';
import { registerPeerReviewTool } from './peer-review.js';
import { registerTranslateToPracticeTool } from './translate-to-practice.js';
import { registerDevelopInstrumentTool } from './develop-instrument.js';
import { registerPlanAnalysisTool } from './plan-analysis.js';

export function registerTools(server: McpServer): void {
  // Retrieval
  registerFetchUrlTool(server);

  // Research craft
  registerScopeQuestionTool(server);
  registerDesignStudyTool(server);
  registerDevelopInstrumentTool(server);
  registerPlanAnalysisTool(server);
  registerAppraiseEvidenceTool(server);
  registerCheckReportingTool(server);
  registerPeerReviewTool(server);
  registerTranslateToPracticeTool(server);
}
