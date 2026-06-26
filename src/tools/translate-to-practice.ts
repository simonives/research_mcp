/**
 * Tool: translate-to-practice
 *
 * Converts research findings into a decision-maker brief tuned to an
 * audience. Built on Evidence-Based Management — weigh scientific evidence
 * alongside organisational data, stakeholder values, and practitioner
 * judgement — with honest confidence communication.
 *
 * HR lens: audience presets include board, executive, HRLT, and line
 * managers. Composes well with the internal-comms skill for final formatting.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { AUDIENCES, CONFIDENCE_BANDS, EVIDENCE_SOURCES } from '../lib/data/practice-translation.js';

const AUDIENCE_IDS = ['executive', 'board', 'hrlt', 'line-managers', 'general'] as const;

const inputSchema = {
  findings: z
    .string()
    .min(20)
    .describe('The research findings or evidence to translate (e.g. the output of synthesise-evidence or appraise-evidence).'),
  audience: z
    .enum(AUDIENCE_IDS)
    .default('executive')
    .describe('Who the brief is for. Shapes altitude, emphasis, and length.'),
  decision: z
    .string()
    .optional()
    .describe('Optional: the specific decision or question the brief must inform. Sharpens the "so what" and the ask.'),
};

function evidenceSources(): string {
  return EVIDENCE_SOURCES.map((e) => `- **${e.source}:** ${e.prompt}`).join('\n');
}

function confidenceBands(): string {
  return CONFIDENCE_BANDS.map((c) => `- **${c.band}** — ${c.meaning}`).join('\n');
}

export function registerTranslateToPracticeTool(server: McpServer): void {
  server.registerTool(
    'translate-to-practice',
    {
      title: 'Translate to Practice',
      description:
        'Convert research findings into a decision-maker brief tuned to an audience (board, executive, HRLT, line managers, or general). Built on evidence-based management: it frames the science alongside organisational data, stakeholder values, and practitioner judgement, communicates confidence honestly, and lands a clear "so what / now what". Produces a BLUF-led brief scaffold; pair with the internal-comms skill for final house-style formatting.',
      inputSchema,
      annotations: {
        title: 'Translate to Practice',
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const audience = AUDIENCES[args.audience] ?? AUDIENCES['general'];
      const audienceName = audience?.name ?? 'General';
      const audienceFraming = audience?.framing ?? '';
      const audienceLength = audience?.length ?? '';

      const text = [
        '# Translate to Practice',
        '',
        `**Audience:** ${audienceName}`,
        `**Framing for this audience:** ${audienceFraming}`,
        `**Length guide:** ${audienceLength}`,
        args.decision ? `**Decision to inform:** ${args.decision}` : '',
        '',
        '## Source findings',
        '```',
        args.findings.length > 4000 ? args.findings.slice(0, 4000) + '\n…[truncated for display]' : args.findings,
        '```',
        '',
        'Write the brief for the audience above. Lead with the answer, be honest about confidence, and make the action unmistakable. Translate every technical term; cut anything that does not change a decision.',
        '',
        '## Weigh the evidence (evidence-based management)',
        'A sound recommendation triangulates four sources — note where they agree and disagree:',
        evidenceSources(),
        '',
        '## Brief structure',
        '1. **Headline (BLUF):** one sentence — the single most decision-relevant takeaway.',
        '2. **Bottom line / recommendation:** what to do (or not), stated plainly up front.',
        '3. **Why — key findings:** the 3–5 findings that matter, each with a plain-language **confidence** label:',
        confidenceBands(),
        '4. **So what — implications:** what this means for the audience\'s remit, risks, and trade-offs.',
        '5. **Now what — recommended actions:** concrete next steps, owners, and time horizon.',
        '6. **Caveats & unknowns:** the honest limits — what we do not know and what would change the recommendation.',
        '7. **The ask:** the single decision or endorsement you need from this audience.',
        '',
        '## Quality check',
        'Before finishing: could a busy reader act correctly from the headline and recommendation alone? Is the confidence neither over- nor under-stated? Is there exactly one clear ask?',
      ]
        .filter(Boolean)
        .join('\n');

      return { content: [{ type: 'text', text }] };
    },
  );
}
