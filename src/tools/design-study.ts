/**
 * Tool: design-study
 *
 * Recommends a fit-for-purpose study design for a research question and its
 * constraints, then surfaces the validity threats that design must address.
 *
 * Grounded in: Shadish, Cook & Campbell (four validities); Creswell; Pearl
 * (Tier 1). Returns a structured scaffold for the model to tailor to the
 * specific question.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  QUESTION_TYPE_TO_DESIGN,
  STUDY_DESIGNS,
  VALIDITY_THREATS,
} from '../lib/data/research-design.js';

const inputSchema = {
  research_question: z
    .string()
    .min(5)
    .describe('The research question to design a study for (ideally already sharpened via scope-question).'),
  constraints: z
    .string()
    .optional()
    .describe('Optional practical constraints: available data, time, budget, sample access, ethics, ability to randomise.'),
  paradigm: z
    .enum(['unsure', 'quantitative', 'qualitative', 'mixed'])
    .default('unsure')
    .describe('Preferred methodological paradigm, if any.'),
};

function designCatalogue(): string {
  return Object.values(STUDY_DESIGNS)
    .map((d) =>
      [
        `### ${d.name} (\`${d.id}\`) — *${d.paradigm}*`,
        `- **Answers:** ${d.answers}`,
        `- **Strengths:** ${d.strengths.join('; ')}`,
        `- **Limitations:** ${d.limitations.join('; ')}`,
        `- **Key validity concerns:** ${d.keyValidityConcerns.join('; ')}`,
      ].join('\n'),
    )
    .join('\n\n');
}

function questionTypeMap(): string {
  return QUESTION_TYPE_TO_DESIGN.map((q) => `- *${q.intent}* → ${q.designs.join(', ')}`).join('\n');
}

function validityChecklist(): string {
  return Object.values(VALIDITY_THREATS)
    .map((v) => `- **${v.name}** — *${v.question}*\n  - Threats to rule out: ${v.threats.join(', ')}`)
    .join('\n');
}

export function registerDesignStudyTool(server: McpServer): void {
  server.registerTool(
    'design-study',
    {
      title: 'Design Study',
      description:
        "Recommend a fit-for-purpose study design for a research question and its constraints, then surface the validity threats it must address. Returns a scaffold: question-type classification, a shortlist of candidate designs with trade-offs, a four-validities threat checklist (internal, external, construct, statistical conclusion), sampling considerations, and a reasoned recommendation. Use after scope-question.",
      inputSchema,
      annotations: {
        title: 'Design Study',
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const paradigmNote =
        args.paradigm === 'unsure'
          ? 'No paradigm fixed — let the question type drive the choice.'
          : `Preferred paradigm: **${args.paradigm}** — weight candidate designs accordingly, but flag if the question type argues against it.`;

      const text = [
        '# Designing the Study',
        '',
        '## Research question',
        '```',
        args.research_question,
        '```',
        args.constraints ? `\n**Constraints:** ${args.constraints}` : '',
        '',
        paradigmNote,
        '',
        'Reason through the sections in order. Be specific to *this* question and constraints — do not just describe designs in the abstract.',
        '',
        '## 1. Classify the question',
        'Identify the primary intent of the question and the design families it points toward:',
        questionTypeMap(),
        '',
        '## 2. Shortlist candidate designs',
        'From the catalogue below, pick the 2–3 strongest candidates for this question. For each, say what it would look like *concretely* here (unit, exposure/intervention, comparison, outcomes, timing).',
        '',
        designCatalogue(),
        '',
        '## 3. Trade-off against constraints',
        'Weigh the shortlist against the stated constraints (feasibility, ethics, randomisation, data access, time). Where a stronger design is infeasible, name the best feasible alternative and what is lost.',
        '',
        '## 4. Validity threats to design against',
        'For the leading design, work through all four validities and state how the design will mitigate the live threats:',
        validityChecklist(),
        '',
        '## 5. Sampling & measurement',
        '- **Sampling:** target population, sampling frame, strategy, and a rough power/precision or saturation rationale.',
        '- **Measurement:** how each key construct is operationalised; reliability/validity plan (hand off detail to `develop-instrument`).',
        '',
        '## 6. Recommendation',
        'State the recommended design in one paragraph: what it is, why it best answers the question within constraints, and the single biggest risk to its validity plus the mitigation.',
        '',
        '## 7. Next steps',
        'Point to follow-on tools: `develop-instrument` (measures), `plan-analysis` (analysis strategy), `assess-ethics` (ethics pre-check).',
      ].join('\n');

      return { content: [{ type: 'text', text }] };
    },
  );
}
