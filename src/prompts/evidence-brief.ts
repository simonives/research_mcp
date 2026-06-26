/**
 * Prompt: evidence-brief
 *
 * A rapid evidence assessment that ends in a decision-maker brief, chaining
 * fetch-url → appraise-evidence → synthesise-evidence → translate-to-practice.
 * Faster and more pragmatic than a full systematic review.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerEvidenceBriefPrompt(server: McpServer): void {
  server.registerPrompt(
    'evidence-brief',
    {
      title: 'Evidence Brief (Rapid Review)',
      description:
        'Answer a practical question with a rapid evidence assessment and a decision-maker brief. Chains fetch-url (retrieve sources) → appraise-evidence (weight them) → synthesise-evidence (rapid synthesis) → translate-to-practice (audience-tuned brief). Use when a decision needs the best available evidence quickly, not an exhaustive review.',
      argsSchema: {
        question: z.string().describe('The practical/decision question to answer.'),
        audience: z
          .enum(['executive', 'board', 'hrlt', 'line-managers', 'general'])
          .optional()
          .describe('Who the final brief is for (default: executive).'),
        decision: z.string().optional().describe('Optional: the specific decision the brief must inform.'),
      },
    },
    async (args) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              '# Evidence Brief — Rapid Review',
              '',
              `Question: **${args.question}**`,
              args.decision ? `Decision to inform: ${args.decision}` : '',
              `Final audience: ${args.audience ?? 'executive'}`,
              '',
              'Be rigorous but time-boxed. State the limits of a rapid review (it trades comprehensiveness for speed) and do not overclaim.',
              '',
              '1. **Gather** — call `search-literature` (favour recent reviews and high-citation work) to find the best sources; use `fetch-paper` / `extract-from-pdf` for full text where needed.',
              '2. **Weight** — call `appraise-evidence` on the key sources; prioritise the strongest evidence and note the weak.',
              '3. **Synthesise** — call `synthesise-evidence` (review_type: rapid) for a concise, honest synthesis with a certainty judgement.',
              `4. **Translate** — call \`translate-to-practice\` (audience: ${args.audience ?? 'executive'}) to produce the brief.`,
              '',
              '## Deliverable',
              'A one-page evidence brief: BLUF headline, recommendation, the few findings that matter (each with a confidence label), implications, recommended actions, caveats, and a single clear ask.',
            ].join('\n'),
          },
        },
      ],
    }),
  );
}
