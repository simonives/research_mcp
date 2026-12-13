/**
 * Tool: check-reporting
 *
 * Validates a manuscript or draft against the correct reporting standard
 * (PRISMA / PRISMA-ScR / CONSORT / STROBE / COREQ / TRIPOD+AI / AGREE), selected from the
 * study design, and returns an itemised pass/gap report scaffold.
 *
 * Grounded in: the EQUATOR reporting checklists (Tier 2).
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  DESIGN_TO_STANDARD,
  REPORTING_STANDARDS,
  type ReportingStandard,
} from '../lib/data/reporting-standards.js';

const STUDY_TYPES = [
  'unknown',
  'systematic-review',
  'scoping-review',
  'rct',
  'cohort',
  'case-control',
  'cross-sectional',
  'survey',
  'qualitative',
  'case-study',
  'prediction-model',
  'guideline',
] as const;

const inputSchema = {
  document: z
    .string()
    .min(20)
    .describe('The manuscript, draft, or detailed description to check against a reporting standard.'),
  study_type: z
    .enum(STUDY_TYPES)
    .default('unknown')
    .describe('The study type, used to select the reporting standard. Use "unknown" to have the tool select it after classifying the document.'),
};

function renderChecklist(standard: ReportingStandard): string {
  return standard.sections
    .map((s) => {
      const items = s.items
        .map((item) => `  - [ ] **${item}** — status (Reported / Partial / Not reported / N/A) · location · gap note`)
        .join('\n');
      return `**${s.section}**\n${items}`;
    })
    .join('\n\n');
}

function standardSelector(): string {
  return DESIGN_TO_STANDARD.map((m) => {
    const std = REPORTING_STANDARDS[m.standardId];
    return `- *${m.design}* → **${std?.name ?? m.standardId}**${m.note ? ` (${m.note})` : ''}`;
  }).join('\n');
}

export function registerCheckReportingTool(server: McpServer): void {
  server.registerTool(
    'check-reporting',
    {
      title: 'Check Reporting Standard',
      description:
        'Validate a manuscript or draft against the right reporting checklist (PRISMA, PRISMA-ScR, CONSORT, STROBE, COREQ, TRIPOD+AI, or AGREE II), selected from the study design. Returns an itemised pass/gap report — each required item marked Reported / Partial / Not reported / N/A with its location and the gap to fix — plus a summary of the critical omissions. Use before submission or as part of peer review.',
      inputSchema,
      annotations: {
        title: 'Check Reporting Standard',
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const mapping =
        args.study_type === 'unknown'
          ? undefined
          : DESIGN_TO_STANDARD.find((m) => m.design === args.study_type);
      const standard = mapping ? REPORTING_STANDARDS[mapping.standardId] : undefined;

      const body = standard
        ? [
            `Selected standard: **${standard.name}** — ${standard.scope}.`,
            mapping?.note ? `> ${mapping.note}` : '',
            '',
            '## Itemised checklist',
            'Mark each item against the document. Quote or cite the location for anything marked Reported/Partial; for gaps, state precisely what is missing and where it should go.',
            '',
            renderChecklist(standard),
          ]
            .filter(Boolean)
            .join('\n')
        : [
            'Study type not specified. First classify the design from the document, then select the standard:',
            standardSelector(),
            '',
            'Once selected, itemise that standard\'s required items as a Reported / Partial / Not reported / N/A checklist with locations and gaps.',
          ].join('\n');

      const text = [
        '# Reporting-Standard Check',
        '',
        '## Document under review',
        '```',
        args.document.length > 3000 ? args.document.slice(0, 3000) + '\n…[truncated for display]' : args.document,
        '```',
        '',
        body,
        '',
        '## Summary',
        '- **Critical gaps:** the items whose absence most undermines transparency or reproducibility.',
        '- **Quick wins:** gaps fixable with a sentence or a cross-reference.',
        '- **Overall:** a one-line verdict on reporting completeness and readiness.',
      ].join('\n');

      return { content: [{ type: 'text', text }] };
    },
  );
}
