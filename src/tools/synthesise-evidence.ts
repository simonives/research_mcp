/**
 * Tool: synthesise-evidence
 *
 * Structures a synthesis across multiple studies: clarifies the review type
 * and synthesis logic, builds an evidence table, assesses heterogeneity,
 * rates the body of evidence (GRADE), and surfaces gaps.
 *
 * Grounded in: Cochrane Handbook; Gough, Oliver & Thomas (Tier 2).
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  EVIDENCE_TABLE_COLUMNS,
  HETEROGENEITY,
  REVIEW_TYPES,
  SYNTHESIS_LOGICS,
  SYNTHESIS_METHODS,
  SYNTHESIS_PIPELINE,
} from '../lib/data/synthesis.js';
import { GRADE_CERTAINTY } from '../lib/data/appraisal.js';

const inputSchema = {
  question: z
    .string()
    .min(5)
    .describe('The review/synthesis question.'),
  studies: z
    .string()
    .optional()
    .describe('Optional: the studies or findings to synthesise (citations, abstracts, or extracted results). If omitted, the tool scaffolds the full review pipeline from protocol onward.'),
  review_type: z
    .enum(['unsure', 'systematic', 'meta-analysis', 'scoping', 'rapid', 'qual-synthesis', 'realist', 'narrative'])
    .default('unsure')
    .describe('Type of review, if decided. "unsure" lets the tool recommend one.'),
};

const bullet = (xs: readonly string[]): string => xs.map((x) => `- ${x}`).join('\n');

export function registerSynthesiseEvidenceTool(server: McpServer): void {
  server.registerTool(
    'synthesise-evidence',
    {
      title: 'Synthesise Evidence',
      description:
        'Structure a synthesis across multiple studies. Recommends a review type and synthesis logic (aggregative vs configurative), lays out an evidence/extraction table, assesses clinical/methodological/statistical heterogeneity before any pooling, selects a synthesis method (meta-analysis, thematic/framework/narrative synthesis), rates the certainty of the whole body of evidence with GRADE, and identifies gaps. Provide the studies, or use it to scaffold a systematic review from the protocol stage.',
      inputSchema,
      annotations: {
        title: 'Synthesise Evidence',
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const reviewTypeLine =
        args.review_type === 'unsure'
          ? ['Recommend the best-fit review type for the question:', REVIEW_TYPES.map((r) => `- **${r.name}** — ${r.answers}`).join('\n')].join('\n')
          : `Review type: **${REVIEW_TYPES.find((r) => r.id === args.review_type)?.name ?? args.review_type}**.`;

      const text = [
        '# Synthesising the Evidence',
        '',
        `**Review question:** ${args.question}`,
        args.studies ? `\n**Studies provided:**\n\`\`\`\n${args.studies.length > 4000 ? args.studies.slice(0, 4000) + '\n…[truncated]' : args.studies}\n\`\`\`` : '\n*No studies supplied — scaffold the review pipeline below.*',
        '',
        '## 1. Review type & synthesis logic',
        reviewTypeLine,
        '',
        'Then state which synthesis logic dominates:',
        SYNTHESIS_LOGICS.map((s) => `- **${s.logic}:** ${s.purpose}`).join('\n'),
        '',
        ...(args.studies
          ? [
              '## 2. Build the evidence table',
              'Extract each study into a row with these columns:',
              bullet(EVIDENCE_TABLE_COLUMNS),
              '',
              '## 3. Assess heterogeneity (before any pooling)',
              HETEROGENEITY.map((h) => `- **${h.kind}:** ${h.note}`).join('\n'),
              '',
              '## 4. Synthesise',
              'Choose a method and justify it; pool only if clinically and statistically defensible:',
              bullet(SYNTHESIS_METHODS),
              '',
              '## 5. Certainty of the body of evidence (GRADE)',
              `Rate overall certainty (${GRADE_CERTAINTY.levels.map((l) => l.level).join(' / ')}), downgrading for risk of bias, inconsistency, indirectness, imprecision, and publication bias.`,
              '',
              '## 6. Findings & gaps',
              'State what the body of evidence supports, how strongly, where it conflicts, and the gaps that remain (the agenda for future research).',
            ]
          : [
              '## 2. Review pipeline',
              'Plan the review end-to-end:',
              SYNTHESIS_PIPELINE.map((p, i) => `${i + 1}. ${p}`).join('\n'),
              '',
              'Hand off: `check-reporting` for PRISMA compliance, `appraise-evidence` for per-study risk of bias.',
            ]),
      ]
        .filter(Boolean)
        .join('\n');

      return { content: [{ type: 'text', text }] };
    },
  );
}
