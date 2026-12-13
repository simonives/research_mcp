/**
 * Tool: peer-review
 *
 * Simulates a rigorous, constructive peer-review pass over a manuscript.
 * Composes the codified canon — design fit, the four validities, risk of
 * bias, and reporting-standard compliance — into a structured reviewer
 * report, and hands off deep dives to the specialised tools.
 *
 * Grounded in: Tiers 1–4 of SOURCE_AUTHORITY.md.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { VALIDITY_THREATS } from '../lib/data/research-design.js';
import { DESIGN_TO_STANDARD, REPORTING_STANDARDS } from '../lib/data/reporting-standards.js';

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
  manuscript: z
    .string()
    .min(20)
    .describe('The manuscript or draft to review: abstract + methods at minimum, full text ideally.'),
  study_type: z
    .enum(STUDY_TYPES)
    .default('unknown')
    .describe('Study type, used to name the governing reporting standard. "unknown" lets the review classify it first.'),
  venue: z
    .string()
    .optional()
    .describe('Optional target venue or audience (e.g. a journal, a conference, an internal board) to calibrate the bar.'),
  review_type: z
    .enum(['full', 'methods-only', 'desk-screen'])
    .default('full')
    .describe('Depth: "full" report, "methods-only" critique, or a quick "desk-screen" triage.'),
};

function validityProbe(): string {
  return Object.values(VALIDITY_THREATS)
    .map((v) => `  - **${v.name}** — ${v.question}`)
    .join('\n');
}

export function registerPeerReviewTool(server: McpServer): void {
  server.registerTool(
    'peer-review',
    {
      title: 'Peer Review',
      description:
        'Run a rigorous, constructive peer-review pass over a manuscript. Produces a structured reviewer report: summary of the contribution, significance/novelty, prioritised major and minor issues, a methodological critique across the four validities, reproducibility and ethics checks, reporting-standard compliance, and a clear recommendation (accept / minor / major / reject). Composes appraise-evidence, check-reporting, plan-analysis, and assess-ethics for deep dives.',
      inputSchema,
      annotations: {
        title: 'Peer Review',
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const mapping =
        args.study_type === 'unknown' ? undefined : DESIGN_TO_STANDARD.find((m) => m.design === args.study_type);
      const standard = mapping ? REPORTING_STANDARDS[mapping.standardId] : undefined;
      const standardLine = standard
        ? `Check reporting against **${standard.name}** (${standard.scope}) — run \`check-reporting\` for the itemised pass/gap report.`
        : 'Classify the design, then check it against the matching reporting standard via `check-reporting`.';

      const depthNote =
        args.review_type === 'desk-screen'
          ? 'Desk-screen: judge only whether the work clears the bar for full review — scope fit, basic soundness, fatal flaws. Keep it brief.'
          : args.review_type === 'methods-only'
            ? 'Methods-only: concentrate sections 4–6; keep contribution/framing light.'
            : 'Full review: complete every section.';

      const text = [
        '# Peer Review',
        args.venue ? `**Venue / bar:** ${args.venue}` : '',
        `**Mode:** ${depthNote}`,
        '',
        '## Manuscript',
        '```',
        args.manuscript.length > 4000 ? args.manuscript.slice(0, 4000) + '\n…[truncated for display]' : args.manuscript,
        '```',
        '',
        'Review constructively: every criticism specific, evidence-anchored, and paired with a path to fix it. Reviewers who only find fault are easy; useful reviewers make the work better.',
        '',
        '## 1. Summary of the contribution',
        'In your own words, state what the authors did and claim. This demonstrates a fair reading and frames everything after it.',
        '',
        '## 2. Significance & novelty',
        'Is the question important and the contribution new relative to prior work? What is the strongest reason to publish, and the strongest reason not to?',
        '',
        '## 3. Major issues (must address)',
        'Numbered list of the few issues that determine the outcome. For each: the problem, why it matters, and what would resolve it.',
        '',
        '## 4. Methodological critique',
        '- **Design fit:** does the design answer the question? (deep dive: `design-study`)',
        '- **Risk of bias / validity:** appraise with `appraise-evidence`; probe each validity:',
        validityProbe(),
        '',
        '## 5. Analysis & interpretation',
        '- Are the analyses appropriate and assumptions met? Are effects reported with magnitude and confidence intervals, not just p-values? Any sign of p-hacking, HARKing, or selective reporting? (deep dive: `plan-analysis`)',
        '- Do the conclusions follow from the results, or overreach?',
        '',
        '## 6. Reproducibility, ethics & reporting',
        '- **Reproducibility / open science:** data, code, materials, pre-registration available?',
        '- **Ethics:** approvals, consent, and responsible conduct — including disclosed use of AI in the research (deep dive: `assess-ethics`).',
        `- **Reporting standard:** ${standardLine}`,
        '',
        '## 7. Minor issues',
        'Clarity, figures, citations, typos — grouped, not exhaustive line-by-line unless asked.',
        '',
        '## 8. Recommendation',
        'State one of **Accept / Minor revisions / Major revisions / Reject**, with a two- to three-sentence rationale tied to the major issues. Separate confidential comments to the editor from comments to the authors if relevant.',
      ]
        .filter(Boolean)
        .join('\n');

      return { content: [{ type: 'text', text }] };
    },
  );
}
