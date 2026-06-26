/**
 * Tool: appraise-evidence
 *
 * Critically appraises a single study. Returns a design-appropriate scorecard
 * scaffold covering internal validity (risk of bias), the results (magnitude
 * and precision, not just p), certainty (GRADE starting point + modifiers),
 * and applicability.
 *
 * Grounded in: Cochrane / GRADE (Tier 2) and Sackett's appraisal triad.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  APPRAISAL_LENSES,
  DESIGN_TO_ROB,
  GRADE_CERTAINTY,
  ROB_FRAMEWORKS,
} from '../lib/data/appraisal.js';

const DESIGNS = [
  'unknown',
  'rct',
  'quasi-experiment',
  'cohort',
  'case-control',
  'cross-sectional',
  'survey',
  'qualitative',
  'case-study',
  'prediction-model',
] as const;

const inputSchema = {
  study: z
    .string()
    .min(20)
    .describe('The study to appraise: an abstract, key extract, or full text (e.g. from fetch-url). The more complete, the sharper the appraisal.'),
  design: z
    .enum(DESIGNS)
    .default('unknown')
    .describe('Study design, if known. Use "unknown" to have the appraisal classify it first.'),
  decision_context: z
    .string()
    .optional()
    .describe('Optional: the decision or setting the evidence must inform, to judge applicability.'),
};

function robSection(designKey: string): string {
  const robId = DESIGN_TO_ROB[designKey];
  const framework = robId ? ROB_FRAMEWORKS[robId] : undefined;
  if (!framework) {
    return [
      'Design not yet classified. First classify the design, then apply the matching risk-of-bias framework:',
      ...Object.values(ROB_FRAMEWORKS).map((f) => `- **${f.name}** — ${f.appliesTo}`),
    ].join('\n');
  }
  const domains = framework.domains.map((d) => `  - ${d} → verdict (${framework.verdicts.join(' / ')}) + rationale with evidence from the text`).join('\n');
  return [`Apply **${framework.name}** (${framework.appliesTo}). For each domain give a verdict and cite the supporting/absent detail:`, domains].join('\n');
}

function gradeSection(designKey: string): string {
  const start = GRADE_CERTAINTY.startingPoint.find((s) => (s.designs as readonly string[]).includes(designKey));
  const startLine = start
    ? `Starting certainty for this design: **${start.start}**.`
    : 'Set the starting certainty: High for RCTs, Low for observational designs.';
  const down = GRADE_CERTAINTY.downgrade.map((f) => `  - ⬇ **${f.factor}:** ${f.prompt}`).join('\n');
  const up = GRADE_CERTAINTY.upgrade.map((f) => `  - ⬆ **${f.factor}:** ${f.prompt}`).join('\n');
  return [
    startLine,
    'Then adjust (single study limits how far GRADE applies, but the factors still discipline the judgement):',
    '- Reasons to downgrade:',
    down,
    '- Reasons to upgrade (observational only):',
    up,
    `Conclude with a certainty level: ${GRADE_CERTAINTY.levels.map((l) => l.level).join(' / ')}.`,
  ].join('\n');
}

export function registerAppraiseEvidenceTool(server: McpServer): void {
  server.registerTool(
    'appraise-evidence',
    {
      title: 'Appraise Evidence',
      description:
        'Critically appraise a single study and return a structured scorecard. Classifies the design, applies the matching risk-of-bias framework (RoB 2 / ROBINS-I / observational / CASP), assesses the results by magnitude and precision rather than significance alone, rates certainty using GRADE, and judges applicability to a decision context. Feed it an abstract or full text (e.g. retrieved via fetch-url).',
      inputSchema,
      annotations: {
        title: 'Appraise Evidence',
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const lenses = APPRAISAL_LENSES.map((l, i) => `${i + 1}. **${l.lens}** — ${l.focus}`).join('\n');

      const text = [
        '# Critical Appraisal',
        '',
        '## Study under appraisal',
        '```',
        args.study.length > 4000 ? args.study.slice(0, 4000) + '\n…[truncated for display]' : args.study,
        '```',
        args.decision_context ? `\n**Decision context:** ${args.decision_context}` : '',
        '',
        'Appraise through the three classic lenses, in order:',
        lenses,
        '',
        '## 1. Classify & summarise',
        args.design === 'unknown'
          ? 'Identify the study design from the text, then state the PICO/elements (population, exposure/intervention, comparison, outcomes).'
          : `Stated design: **${args.design}**. Confirm it against the text, then state the PICO/elements.`,
        '',
        '## 2. Are the results valid? — Risk of bias',
        robSection(args.design),
        '',
        '## 3. What are the results?',
        '- Report the primary effect: **size and direction**, with its **confidence interval** (precision). Do not stop at a p-value.',
        '- Note absolute as well as relative effects where possible, and any clinically/practically important threshold.',
        '',
        '## 4. Certainty of the evidence (GRADE)',
        gradeSection(args.design),
        '',
        '## 5. Will the results help here? — Applicability',
        '- Compare the study population, setting, and outcomes with the decision context.',
        '- Flag indirectness and any reason the effect might not transfer.',
        '',
        '## 6. Appraisal scorecard & bottom line',
        'Summarise as a compact scorecard — Validity: (low/some concerns/high RoB) · Results: (effect + CI) · Certainty: (GRADE level) · Applicability: (high/moderate/low) — then one sentence: should this study change the decision, and how much weight does it carry?',
      ].join('\n');

      return { content: [{ type: 'text', text }] };
    },
  );
}
