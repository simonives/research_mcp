/**
 * Tool: assess-ethics
 *
 * Runs a research-ethics and integrity review: Belmont principles, Helsinki
 * obligations, research integrity, data governance, open science, and the
 * responsible use of AI in the research process.
 *
 * Grounded in: the Tier 5 governing authorities in SOURCE_AUTHORITY.md. These
 * constrain every methodological choice — a study that fails here is invalid
 * regardless of its design merits.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  BELMONT_PRINCIPLES,
  DATA_GOVERNANCE,
  HELSINKI_OBLIGATIONS,
  OPEN_SCIENCE,
  RESEARCH_INTEGRITY,
  RESPONSIBLE_AI_IN_RESEARCH,
} from '../lib/data/ethics.js';

const inputSchema = {
  study: z
    .string()
    .min(10)
    .describe('The study or research activity to assess (design, participants, data, and methods).'),
  involves_humans: z
    .boolean()
    .default(true)
    .describe('Whether the research involves human participants or their data.'),
  uses_ai: z
    .boolean()
    .default(false)
    .describe('Whether AI is used in the research process itself (search, screening, coding, analysis, or drafting).'),
};

const bullet = (xs: readonly string[]): string => xs.map((x) => `- ${x}`).join('\n');

export function registerAssessEthicsTool(server: McpServer): void {
  server.registerTool(
    'assess-ethics',
    {
      title: 'Assess Ethics',
      description:
        'Run a research-ethics and integrity review. Applies the Belmont principles (respect for persons, beneficence, justice), Declaration of Helsinki obligations, research-integrity pillars, data-governance and privacy checks, open-science commitments, and — where AI is used in the research itself — responsible-AI-in-research disclosure. Returns a structured assessment with required approvals, risk flags, and mitigations. Use as a pre-study ethics pre-check and within peer-review.',
      inputSchema,
      annotations: {
        title: 'Assess Ethics',
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const humanSections = args.involves_humans
        ? [
            '## 1. Belmont principles',
            'Apply each to this study; flag where it falls short and how to remedy it:',
            BELMONT_PRINCIPLES.map((b) => `- **${b.principle}:** ${b.applies}`).join('\n'),
            '',
            '## 2. Declaration of Helsinki',
            bullet(HELSINKI_OBLIGATIONS),
            '',
            '## 3. Data governance & privacy',
            bullet(DATA_GOVERNANCE),
          ]
        : [
            '## 1. Non-human research',
            'No human participants declared. Still confirm: data provenance and licensing, any indirect human-data implications, and dual-use/harm considerations.',
          ];

      const aiSection = args.uses_ai
        ? [
            '## AI in the research process',
            'AI is used in the research itself — apply responsible-AI-in-research practice (disclose, validate, keep a human accountable):',
            bullet(RESPONSIBLE_AI_IN_RESEARCH),
          ]
        : [
            '## AI in the research process',
            'No AI declared in the research process. If that changes, re-run with `uses_ai: true` — AI use must be disclosed and a human kept accountable.',
          ];

      const text = [
        '# Research-Ethics & Integrity Review',
        '',
        '## Study',
        '```',
        args.study.length > 3000 ? args.study.slice(0, 3000) + '\n…[truncated for display]' : args.study,
        '```',
        '',
        'These principles are governing: a methodological choice that violates them is unacceptable regardless of its design merits. Assess each section against the study and give a clear verdict plus required actions.',
        '',
        ...humanSections,
        '',
        '## Research integrity (Singapore Statement)',
        RESEARCH_INTEGRITY.map((r) => `- **${r.pillar}:** ${r.note}`).join('\n'),
        '',
        '## Open science & transparency',
        bullet(OPEN_SCIENCE),
        '',
        ...aiSection,
        '',
        '## Approvals & sign-off',
        '- Which **ethics committee / IRB / HREC** approval is required before starting?',
        '- Is a **data protection impact assessment** or privacy review needed?',
        '- Any sector-specific governance (e.g. workforce/employee-data committees)?',
        '',
        '## Risk register',
        'List the live ethical risks, each with a severity and a concrete mitigation. Conclude with an overall readiness verdict: proceed / proceed with conditions / do not proceed.',
      ]
        .filter(Boolean)
        .join('\n');

      return { content: [{ type: 'text', text }] };
    },
  );
}
