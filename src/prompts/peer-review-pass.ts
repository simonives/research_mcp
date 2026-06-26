/**
 * Prompt: peer-review-pass
 *
 * A complete manuscript review, chaining peer-review (the structured report)
 * with appraise-evidence, check-reporting, and assess-ethics for the deep
 * dives a thorough reviewer performs.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerPeerReviewPassPrompt(server: McpServer): void {
  server.registerPrompt(
    'peer-review-pass',
    {
      title: 'Peer Review Pass',
      description:
        'Perform a complete, constructive manuscript review. Chains peer-review (structured report) with appraise-evidence (risk of bias), check-reporting (reporting-standard compliance), and assess-ethics (ethical conduct) to produce a thorough, fair reviewer report with a clear recommendation.',
      argsSchema: {
        manuscript: z.string().describe('The manuscript or draft to review.'),
        study_type: z
          .string()
          .optional()
          .describe('Optional: study type (e.g. rct, cohort, qualitative, systematic-review) to select the reporting standard.'),
        venue: z.string().optional().describe('Optional: target venue/audience to calibrate the bar.'),
      },
    },
    async (args) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              '# Peer Review Pass',
              '',
              args.venue ? `Venue / bar: ${args.venue}` : '',
              args.study_type ? `Stated study type: ${args.study_type}` : 'Study type not stated — classify it from the manuscript first.',
              '',
              'Manuscript:',
              '```',
              args.manuscript.length > 6000 ? args.manuscript.slice(0, 6000) + '\n…[truncated]' : args.manuscript,
              '```',
              '',
              'Produce a thorough, constructive review using the research_mcp tools. Every criticism specific, fair, and paired with a path to fix it.',
              '',
              '1. **Structured review** — call `peer-review` with the manuscript and study type for the reviewer-report skeleton.',
              '2. **Risk of bias** — call `appraise-evidence` to substantiate the methodological critique.',
              '3. **Reporting** — call `check-reporting` to produce the itemised standard-compliance gaps.',
              '4. **Ethics** — call `assess-ethics` to check ethical conduct and disclosures (including any AI use).',
              '',
              '## Deliverable',
              'A single integrated review: summary of contribution, significance, prioritised major issues, methodological and reporting findings (drawn from the tool outputs), ethics notes, minor issues, and a clear recommendation (Accept / Minor / Major / Reject) with rationale. Keep author-facing and editor-facing comments separate.',
            ].join('\n'),
          },
        },
      ],
    }),
  );
}
