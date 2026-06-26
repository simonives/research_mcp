/**
 * Tool: develop-instrument
 *
 * Drafts or critiques a measurement instrument — a survey/scale, interview
 * protocol, or observation schedule — with a reliability and validity plan.
 *
 * Grounded in: DeVellis, Nunnally & Bernstein, Dillman, Groves, Braun &
 * Clarke (Tier 3).
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  ITEM_WRITING_RULES,
  QUALITATIVE_PROTOCOL_PRINCIPLES,
  RELIABILITY_TYPES,
  RESPONSE_FORMATS,
  SCALE_DEVELOPMENT_STEPS,
  TOTAL_SURVEY_ERROR,
  VALIDITY_TYPES,
} from '../lib/data/measurement.js';

const inputSchema = {
  construct: z
    .string()
    .min(3)
    .describe('What the instrument must measure or elicit (the construct, experience, or behaviour).'),
  mode: z
    .enum(['survey-scale', 'interview', 'observation'])
    .default('survey-scale')
    .describe('Instrument type: a quantitative survey/scale, a qualitative interview protocol, or an observation schedule.'),
  population: z
    .string()
    .optional()
    .describe('Optional: the respondents/participants, to calibrate language, length, and burden.'),
  existing_items: z
    .string()
    .optional()
    .describe('Optional: existing items or a draft protocol to critique and improve rather than start from scratch.'),
};

const bullet = (xs: readonly string[]): string => xs.map((x) => `- ${x}`).join('\n');

function quantSections(): string {
  return [
    '## 2. Scale-development sequence (DeVellis)',
    SCALE_DEVELOPMENT_STEPS.map((s, i) => `${i + 1}. ${s}`).join('\n'),
    '',
    '## 3. Write the items',
    'Draft a candidate item pool. Apply every rule:',
    bullet(ITEM_WRITING_RULES),
    '',
    '## 4. Response format',
    'Choose and justify a response format; keep it consistent:',
    bullet(RESPONSE_FORMATS),
    '',
    '## 5. Reliability & validity plan',
    '**Reliability — how each will be established:**',
    RELIABILITY_TYPES.map((r) => `- **${r.type}:** ${r.how}`).join('\n'),
    '',
    '**Validity — how each will be established:**',
    VALIDITY_TYPES.map((v) => `- **${v.type}:** ${v.how}`).join('\n'),
    '',
    '## 6. Total survey error (Groves)',
    'State how the design limits each error source:',
    TOTAL_SURVEY_ERROR.map((e) => `- **${e.source}:** ${e.note}`).join('\n'),
  ].join('\n');
}

function qualSections(): string {
  return [
    '## 2. Protocol design principles',
    bullet(QUALITATIVE_PROTOCOL_PRINCIPLES),
    '',
    '## 3. Draft the guide',
    'Write an opening, 4–8 core open questions mapped to the construct/aims, and probes for each. Mark where sensitive topics sit and how rapport is built first.',
    '',
    '## 4. Trustworthiness plan',
    'State how credibility, reflexivity, and an audit trail will be maintained, and the stopping rationale (saturation / information power).',
    '',
    '## 5. Piloting',
    'Plan a pilot with 1–2 participants; note what would trigger revision of the guide.',
  ].join('\n');
}

export function registerDevelopInstrumentTool(server: McpServer): void {
  server.registerTool(
    'develop-instrument',
    {
      title: 'Develop Instrument',
      description:
        'Draft or critique a measurement instrument — a survey/scale, interview protocol, or observation schedule — with a built-in reliability and validity plan. For quantitative scales it walks the DeVellis development sequence, item-writing rules, response-format choice, reliability/validity strategy, and total-survey-error control; for qualitative work it builds a non-leading interview guide with a trustworthiness plan. Provide existing items to critique instead of starting fresh.',
      inputSchema,
      annotations: {
        title: 'Develop Instrument',
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const body = args.mode === 'interview' || args.mode === 'observation' ? qualSections() : quantSections();

      const text = [
        '# Developing the Instrument',
        '',
        `**Construct to measure:** ${args.construct}`,
        `**Mode:** ${args.mode}`,
        args.population ? `**Population:** ${args.population}` : '',
        args.existing_items ? `\n**Existing items to critique:**\n\`\`\`\n${args.existing_items}\n\`\`\`` : '',
        '',
        '## 1. Define & dimension the construct',
        'State the construct precisely and break it into its sub-dimensions (facets). Every item or question must map to one. Note anything that looks like a different construct and should be excluded.',
        '',
        body,
        '',
        '## Output',
        args.existing_items
          ? 'Deliver a revised instrument with each change justified against the rules above.'
          : 'Deliver a first-draft instrument ready for expert review and piloting, with the reliability/validity plan attached.',
      ]
        .filter(Boolean)
        .join('\n');

      return { content: [{ type: 'text', text }] };
    },
  );
}
