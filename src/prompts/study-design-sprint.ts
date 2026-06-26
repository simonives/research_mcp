/**
 * Prompt: study-design-sprint
 *
 * End-to-end workflow from a raw idea to a defensible study plan, chaining the
 * front-half craft tools: scope-question → design-study → develop-instrument →
 * plan-analysis → assess-ethics.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerStudyDesignSprintPrompt(server: McpServer): void {
  server.registerPrompt(
    'study-design-sprint',
    {
      title: 'Study Design Sprint',
      description:
        'Take a raw research idea all the way to a defensible study plan in one workflow: scope the question, choose a design, build the instrument, plan the analysis, and pre-check ethics. Chains scope-question → design-study → develop-instrument → plan-analysis → assess-ethics.',
      argsSchema: {
        idea: z.string().describe('The research idea or question to develop.'),
        context: z.string().optional().describe('Optional: field, constraints, decision the study informs, or population.'),
      },
    },
    async (args) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              '# Study Design Sprint',
              '',
              `You are leading a study-design sprint for this idea: **${args.idea}**`,
              args.context ? `\nContext: ${args.context}` : '',
              '',
              'Run the workflow below, using the research_mcp tools in order. After each step, briefly summarise the decision before moving on, and carry its output into the next step.',
              '',
              '1. **Scope** — call `scope-question` with the idea. Settle on the single best researchable question.',
              '2. **Design** — call `design-study` with that question and any constraints. Choose a design and name the live validity threats.',
              '3. **Instrument** — call `develop-instrument` for the key measures or the interview protocol the design needs.',
              '4. **Analysis** — call `plan-analysis` to fix the (pre-registerable) analysis strategy.',
              '5. **Ethics** — call `assess-ethics` as a pre-study check; resolve any blocking issues.',
              '',
              '## Deliverable',
              'Produce a concise **study protocol**: question, design with rationale, sampling, instruments, analysis plan, ethical considerations and approvals, and the top risks with mitigations. End with the single biggest threat to the study and how the design handles it.',
            ].join('\n'),
          },
        },
      ],
    }),
  );
}
