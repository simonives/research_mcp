/**
 * Tool: workforce-survey-template (HR lens)
 *
 * Assembles a workforce survey from validated-style construct blocks
 * (engagement, inclusion, psychological safety, manager support, intent to
 * stay, wellbeing), with response scales and measurement/governance notes.
 *
 * Items are ORIGINAL illustrative wording; the named validated instruments
 * should be licensed for defensible measurement.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { HR_GOVERNANCE_FLAGS, WORKFORCE_SURVEY_BLOCKS } from '../lib/data/hr-lens.js';

const BLOCK_IDS = ['engagement', 'inclusion', 'psychSafety', 'managerSupport', 'intentToStay', 'wellbeing'] as const;

const inputSchema = {
  constructs: z
    .array(z.enum(BLOCK_IDS))
    .min(1)
    .describe('Which construct blocks to include: engagement, inclusion, psychSafety, managerSupport, intentToStay, wellbeing.'),
  population: z
    .string()
    .optional()
    .describe('Optional: the respondent population, to calibrate language and length.'),
};

export function registerWorkforceSurveyTemplateTool(server: McpServer): void {
  server.registerTool(
    'workforce-survey-template',
    {
      title: 'Workforce Survey Template (HR lens)',
      description:
        'Assemble a workforce survey from validated-style construct blocks (engagement, inclusion, psychological safety, manager support, intent to stay, wellbeing). Returns items, response scales, and the validated instrument each block is modelled on, plus survey-hygiene and people-data governance notes. Items are original illustrative wording — license the named instruments for defensible measurement. Refine with develop-instrument.',
      inputSchema,
      annotations: {
        title: 'Workforce Survey Template (HR lens)',
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const blocks = args.constructs
        .map((id) => ({ id, block: WORKFORCE_SURVEY_BLOCKS[id] }))
        .filter((b): b is { id: (typeof BLOCK_IDS)[number]; block: NonNullable<(typeof WORKFORCE_SURVEY_BLOCKS)[string]> } => Boolean(b.block));

      const sections = blocks.map(({ block }, idx) => {
        const items = block.items.map((item, i) => `   ${String.fromCharCode(97 + i)}. ${item}`).join('\n');
        return [
          `## Section ${idx + 1}: ${block.construct}`,
          `*Modelled on: ${block.basedOn} · Scale: ${block.responseScale}*`,
          items,
          `> ${block.note}`,
        ].join('\n');
      });

      const text = [
        '# Workforce Survey Template',
        args.population ? `**Population:** ${args.population}` : '',
        `**Constructs:** ${blocks.map((b) => b.block.construct).join(', ')}`,
        '',
        '> All items below are **original illustrative wording**. For measurement that must be defensible (benchmarking, research, decisions), license and use the validated instrument named for each block.',
        '',
        ...sections,
        '',
        '## Survey hygiene',
        '- Add a neutral introduction stating purpose, voluntariness, confidentiality, and how results will be used.',
        '- Keep scales and direction consistent; include at least one reverse-scored item per multi-item block to detect straight-lining.',
        '- Keep it short enough to limit fatigue; pilot before launch (see `develop-instrument`).',
        '',
        '## Governance (people data)',
        ...HR_GOVERNANCE_FLAGS.map((g) => `- **${g.flag}:** ${g.note}`),
        '',
        '## Next steps',
        'Refine items and the reliability/validity plan with `develop-instrument`; fix the analysis approach with `plan-analysis`; run `assess-ethics` before fielding.',
      ]
        .filter(Boolean)
        .join('\n');

      return { content: [{ type: 'text', text }] };
    },
  );
}
