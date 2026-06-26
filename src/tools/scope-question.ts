/**
 * Tool: scope-question
 *
 * Turns a fuzzy idea into one or more researchable questions. Returns a
 * structured scaffold grounded in FINER (worth-pursuing test) and the
 * appropriate question-structuring framework (PICO / PICOC / PECO / SPIDER /
 * PCC), plus construct and assumption surfacing and scope boundaries.
 *
 * Grounded in: Creswell (Tier 1). HR lens applies when an HR/workforce
 * domain is signalled.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { FINER_CRITERIA, QUESTION_FRAMEWORKS, QUESTION_TYPE_TO_DESIGN } from '../lib/data/research-design.js';

const inputSchema = {
  idea: z
    .string()
    .min(3)
    .describe('The raw research idea, topic, or fuzzy question to sharpen.'),
  context: z
    .string()
    .optional()
    .describe('Optional context: the field, the decision the research informs, stakeholders, or known constraints.'),
  paradigm: z
    .enum(['unsure', 'quantitative', 'qualitative', 'mixed'])
    .default('unsure')
    .describe('Methodological leaning, if known. Use "unsure" to have the tool suggest a framework based on the idea.'),
};

function frameworkCatalogue(): string {
  return Object.values(QUESTION_FRAMEWORKS)
    .map((f) => `- **${f.id}** — ${f.name}\n  - *Best for:* ${f.bestFor}\n  - *Elements:* ${f.elements.join(' · ')}`)
    .join('\n');
}

function finerChecklist(): string {
  return FINER_CRITERIA.map((c) => `- **${c.key}:** ${c.prompt}`).join('\n');
}

function questionTypeMap(): string {
  return QUESTION_TYPE_TO_DESIGN.map((q) => `- *${q.intent}* → ${q.designs.join(', ')}`).join('\n');
}

export function registerScopeQuestionTool(server: McpServer): void {
  server.registerTool(
    'scope-question',
    {
      title: 'Scope Research Question',
      description:
        'Turn a fuzzy idea into one or more sharp, researchable questions. Returns a structured scaffold to complete: a FINER worth-pursuing appraisal, the best-fit question framework (PICO/PICOC/PECO/SPIDER/PCC) broken into elements, surfaced constructs and assumptions, scope boundaries, and the question type that points toward a design. Use at the very start of a research effort, before design-study.',
      inputSchema,
      annotations: {
        title: 'Scope Research Question',
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const paradigmNote =
        args.paradigm === 'unsure'
          ? 'Paradigm not specified — infer the most appropriate from the idea and recommend a question framework accordingly.'
          : `Stated paradigm: **${args.paradigm}** — prefer a compatible question framework (e.g. SPIDER for qualitative, PICO/PECO for quantitative).`;

      const text = [
        '# Scoping a Research Question',
        '',
        '## The idea',
        '```',
        args.idea,
        '```',
        args.context ? `\n**Context:** ${args.context}` : '',
        '',
        paradigmNote,
        '',
        'Work through the sections below, filling each with specifics drawn from the idea. Produce concrete output, not generic restatements.',
        '',
        '## 1. Restate & disambiguate',
        'In one or two sentences, restate the underlying question as precisely as you can. Flag any ambiguous terms that must be defined before proceeding.',
        '',
        '## 2. Constructs & assumptions',
        '- **Key constructs:** name the core constructs and how each would need to be operationalised (measured/observed).',
        '- **Hidden assumptions:** list assumptions baked into the idea (causal, definitional, population, temporal). Which are safe; which are load-bearing and untested?',
        '',
        '## 3. FINER appraisal',
        'Assess whether the question is worth pursuing. For each, give a brief verdict and any fix:',
        finerChecklist(),
        '',
        '## 4. Choose a question framework',
        'Select the best-fit framework and break the idea into its elements (leave gaps explicit where the idea is silent):',
        frameworkCatalogue(),
        '',
        '## 5. Draft 2–3 candidate questions',
        'Write 2–3 alternative researchable questions at different scopes (one tightly focused, one broader). For each, note the framework elements it fixes.',
        '',
        '## 6. Question type → design signpost',
        'Classify the primary question by intent and name the design families it points toward (design-study will develop this):',
        questionTypeMap(),
        '',
        '## 7. Scope boundaries',
        'State what is explicitly **in** and **out** of scope (population, setting, time horizon, outcomes). A good question is as notable for what it excludes.',
        '',
        '## 8. Recommended next step',
        'Recommend the single best candidate question and hand off to `design-study` with that question.',
      ].join('\n');

      return { content: [{ type: 'text', text }] };
    },
  );
}
