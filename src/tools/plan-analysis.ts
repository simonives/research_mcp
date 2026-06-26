/**
 * Tool: plan-analysis
 *
 * Recommends an analysis strategy — quantitative, qualitative, or mixed —
 * with the assumptions, effect-size/CI reporting, and integrity safeguards
 * that keep the inference honest.
 *
 * Grounded in: Gelman & Hill, Field, the ASA statement on p-values, and
 * Braun & Clarke (Tier 4 + Tier 3 qualitative).
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  ASA_P_VALUE_PRINCIPLES,
  ASSUMPTION_CHECKS,
  INFERENCE_THREATS,
  MISSING_DATA,
  QUALITATIVE_RIGOUR,
  TEST_SELECTION,
  THEMATIC_ANALYSIS_PHASES,
} from '../lib/data/analysis.js';

const inputSchema = {
  question: z
    .string()
    .min(5)
    .describe('The analytic question, or a description of the data and what you want to learn from it.'),
  paradigm: z
    .enum(['quantitative', 'qualitative', 'mixed'])
    .default('quantitative')
    .describe('Analytic paradigm.'),
  variables: z
    .string()
    .optional()
    .describe('Optional: the key variables and their types (outcome, predictors, levels), or the nature of the qualitative data.'),
};

const bullet = (xs: readonly string[]): string => xs.map((x) => `- ${x}`).join('\n');

function quantBlock(): string {
  const tests = TEST_SELECTION.map((t) => `- *${t.question}* → ${t.recommended.join(' / ')}`).join('\n');
  return [
    '## 2. Select the analysis',
    'Match the outcome and question to a test/model family:',
    tests,
    '',
    '## 3. Check assumptions',
    bullet(ASSUMPTION_CHECKS),
    '',
    '## 4. Report estimates, not just p',
    'Report effect sizes with confidence intervals and interpret their practical magnitude. Hold every claim to the ASA principles:',
    ASA_P_VALUE_PRINCIPLES.map((p, i) => `${i + 1}. ${p}`).join('\n'),
    '',
    '## 5. Guard against false findings',
    INFERENCE_THREATS.map((t) => `- **${t.threat}:** ${t.guard}`).join('\n'),
    '',
    '## 6. Missing data',
    MISSING_DATA.map((m) => `- **${m.mechanism}:** ${m.approach}`).join('\n'),
  ].join('\n');
}

function qualBlock(): string {
  return [
    '## 2. Choose an analytic approach',
    'Pick and justify an approach (reflexive thematic analysis, grounded theory, framework analysis, content analysis) given the question and epistemology.',
    '',
    '## 3. Thematic analysis phases (if TA)',
    THEMATIC_ANALYSIS_PHASES.map((p, i) => `${i + 1}. ${p}`).join('\n'),
    '',
    '## 4. Rigour & trustworthiness',
    bullet(QUALITATIVE_RIGOUR),
  ].join('\n');
}

export function registerPlanAnalysisTool(server: McpServer): void {
  server.registerTool(
    'plan-analysis',
    {
      title: 'Plan Analysis',
      description:
        'Recommend an analysis strategy and keep the inference honest. For quantitative data it matches the question and variable types to a test/model family, lists the assumptions to check, insists on effect sizes with confidence intervals over bare p-values (per the ASA statement), flags p-hacking/HARKing/multiplicity risks, and handles missing data. For qualitative data it selects an analytic approach (e.g. reflexive thematic analysis) with a rigour plan. Use after design-study, before collecting or analysing data.',
      inputSchema,
      annotations: {
        title: 'Plan Analysis',
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const blocks: string[] = [];
      if (args.paradigm === 'quantitative' || args.paradigm === 'mixed') blocks.push(quantBlock());
      if (args.paradigm === 'qualitative' || args.paradigm === 'mixed') blocks.push(qualBlock());

      const text = [
        '# Planning the Analysis',
        '',
        `**Analytic question:** ${args.question}`,
        `**Paradigm:** ${args.paradigm}`,
        args.variables ? `**Variables / data:** ${args.variables}` : '',
        '',
        '## 1. Restate the analytic target',
        'State precisely what will be estimated or understood, and the primary (pre-specified) analysis versus any exploratory analyses.',
        '',
        blocks.join('\n\n'),
        '',
        '## Analysis plan',
        'Summarise as a pre-registerable analysis plan: primary analysis, secondary/exploratory analyses, assumptions and fallbacks, and how results will be reported. Recommend pre-registration where the work is confirmatory.',
      ]
        .filter(Boolean)
        .join('\n');

      return { content: [{ type: 'text', text }] };
    },
  );
}
