/**
 * Prompt: systematic-review
 *
 * Orchestrates a systematic review from protocol to PRISMA-compliant report,
 * chaining fetch-url (retrieval) → appraise-evidence → synthesise-evidence →
 * check-reporting.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerSystematicReviewPrompt(server: McpServer): void {
  server.registerPrompt(
    'systematic-review',
    {
      title: 'Systematic Review',
      description:
        'Run a systematic review end-to-end: protocol, search, screening, per-study appraisal, synthesis, certainty rating, and a PRISMA-compliant write-up. Chains synthesise-evidence (protocol/pipeline) → fetch-url (retrieval) → appraise-evidence → synthesise-evidence (synthesis) → check-reporting.',
      argsSchema: {
        question: z.string().describe('The review question.'),
        scope: z.string().optional().describe('Optional: inclusion/exclusion criteria, time window, sources to prioritise.'),
      },
    },
    async (args) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              '# Systematic Review',
              '',
              `Review question: **${args.question}**`,
              args.scope ? `\nScope: ${args.scope}` : '',
              '',
              'Conduct the review with the research_mcp tools. Be transparent and reproducible at every step; record numbers for a PRISMA flow diagram.',
              '',
              '1. **Protocol** — call `synthesise-evidence` (no studies yet) to fix the review type, eligibility criteria, and pipeline. Draft a reproducible search strategy.',
              '2. **Search & retrieve** — use `fetch-url` to retrieve sources, search results, and candidate papers (it reproduces your own access for blocked or paywalled-but-entitled content). Record counts at each stage.',
              '3. **Screen** — apply the eligibility criteria to title/abstract, then full text. Log exclusions with reasons.',
              '4. **Appraise** — call `appraise-evidence` on each included study for risk of bias.',
              '5. **Synthesise** — call `synthesise-evidence` with the included studies: evidence table, heterogeneity, synthesis method, and GRADE certainty.',
              '6. **Report** — call `check-reporting` (study_type: systematic-review) to validate the write-up against PRISMA.',
              '',
              '## Deliverable',
              'A structured review: background, methods (with search strategy), PRISMA flow, evidence table, risk-of-bias summary, synthesis, certainty of evidence, limitations, and conclusions with implications for practice and research.',
            ].join('\n'),
          },
        },
      ],
    }),
  );
}
