/**
 * Tools barrel — registers all tools with the McpServer instance.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerFetchUrlTool } from './fetch-url.js';
import { registerWebSearchTool } from './web-search.js';
import { registerScopeQuestionTool } from './scope-question.js';
import { registerDesignStudyTool } from './design-study.js';
import { registerAppraiseEvidenceTool } from './appraise-evidence.js';
import { registerAppraiseSourceTool } from './appraise-source.js';
import { registerCheckReportingTool } from './check-reporting.js';
import { registerPeerReviewTool } from './peer-review.js';
import { registerTranslateToPracticeTool } from './translate-to-practice.js';
import { registerPeopleAnalyticsPresetTool } from './people-analytics-preset.js';
import { registerWorkforceSurveyTemplateTool } from './workforce-survey-template.js';
import { registerGovernanceCheckTool } from './governance-check.js';
import { registerDevelopInstrumentTool } from './develop-instrument.js';
import { registerPlanAnalysisTool } from './plan-analysis.js';
import { registerSynthesiseEvidenceTool } from './synthesise-evidence.js';
import { registerAssessEthicsTool } from './assess-ethics.js';
import { registerSearchLiteratureTool } from './search-literature.js';
import { registerFetchPaperTool } from './fetch-paper.js';
import { registerExtractFromPdfTool } from './extract-from-pdf.js';
import { registerCitationGraphTool } from './citation-graph.js';
import { registerAuthorProfileTool } from './author-profile.js';
import { registerExportBibliographyTool } from './export-bibliography.js';
import { registerZoteroSearchTool } from './zotero-search.js';
import { registerZoteroSaveTool } from './zotero-save.js';
import {
  registerVaultSearchTool,
  registerVaultReadTool,
  registerVaultWriteNoteTool,
} from './vault.js';

export function registerTools(server: McpServer): void {
  // Retrieval & literature
  registerFetchUrlTool(server);
  registerWebSearchTool(server);
  registerSearchLiteratureTool(server);
  registerFetchPaperTool(server);
  registerExtractFromPdfTool(server);
  registerCitationGraphTool(server);
  registerAuthorProfileTool(server);
  registerExportBibliographyTool(server);

  // Local integrations (Zotero library, Obsidian vault)
  registerZoteroSearchTool(server);
  registerZoteroSaveTool(server);
  registerVaultSearchTool(server);
  registerVaultReadTool(server);
  registerVaultWriteNoteTool(server);

  // Research craft — in lifecycle order
  registerScopeQuestionTool(server);
  registerDesignStudyTool(server);
  registerDevelopInstrumentTool(server);
  registerPlanAnalysisTool(server);
  registerAppraiseEvidenceTool(server);
  registerAppraiseSourceTool(server);
  registerSynthesiseEvidenceTool(server);
  registerCheckReportingTool(server);
  registerPeerReviewTool(server);
  registerAssessEthicsTool(server);
  registerTranslateToPracticeTool(server);

  // HR / people-analytics lens
  registerPeopleAnalyticsPresetTool(server);
  registerWorkforceSurveyTemplateTool(server);
  registerGovernanceCheckTool(server);
}
