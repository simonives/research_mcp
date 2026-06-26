/**
 * Tool: governance-check (HR lens)
 *
 * Reviews an AI or people-data use case against general, defensible governance
 * dimensions: classifies its risk tier, works the governance checklist, flags
 * committee escalation, and recommends a path. Complements an organisation's
 * AI-governance committee Terms of Reference (applied by the user in context)
 * rather than reproducing them.
 *
 * Grounded in: the governance canon, the ethics canon (responsible AI in
 * research), and the HR-lens governance flags.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  ESCALATION_TRIGGERS,
  GOVERNANCE_DIMENSIONS,
  RISK_TIERS,
} from '../lib/data/governance.js';

const inputSchema = {
  use_case: z
    .string()
    .min(10)
    .describe('The AI or people-data use to review: what it does, what data it uses, and how.'),
  decision_impact: z
    .string()
    .optional()
    .describe('Optional: the decisions or outcomes it affects (e.g. hiring, performance, pay, monitoring).'),
};

export function registerGovernanceCheckTool(server: McpServer): void {
  server.registerTool(
    'governance-check',
    {
      title: 'Governance Check (HR lens)',
      description:
        'Review an AI or people-data use case against defensible governance dimensions aligned with NIST AI RMF, OECD, ISO/IEC 42001, and EU AI Act risk tiers. Classifies the risk tier, works a governance checklist (purpose, lawful basis, transparency, fairness, human oversight, validity, privacy, security, contestability, monitoring, documentation), flags when to escalate to an AI-governance committee, and recommends a path (proceed / proceed with conditions / escalate / do not proceed). Complements an organisation’s committee Terms of Reference rather than replacing them; pair with assess-ethics.',
      inputSchema,
      annotations: {
        title: 'Governance Check (HR lens)',
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const tiers = RISK_TIERS.map((t) => `- **${t.tier}** — ${t.meaning}\n  - *HR examples:* ${t.hrExamples}\n  - *Action:* ${t.action}`).join('\n');
      const dims = GOVERNANCE_DIMENSIONS.map(
        (d, i) => `${i + 1}. **${d.dimension}** — ${d.question}\n   - 🚩 Red flags: ${d.redFlags}\n   - Verdict: (OK / Concern / Gap) + evidence`,
      ).join('\n');
      const triggers = ESCALATION_TRIGGERS.map((t) => `- ${t}`).join('\n');

      const text = [
        '# Governance Check',
        '',
        '## Use case',
        '```',
        args.use_case,
        '```',
        args.decision_impact ? `**Decisions affected:** ${args.decision_impact}` : '',
        '',
        'Work through the review in order. Be concrete about *this* use case; cite evidence or name the gap for each item. This complements the organisation’s AI-governance committee Terms of Reference — apply those specifics where they are more stringent.',
        '',
        '## 1. Classify the risk tier',
        'Place the use case in a tier and justify it:',
        tiers,
        '',
        '## 2. Governance checklist',
        'For each dimension, give a verdict (OK / Concern / Gap) with evidence or the action to close the gap:',
        dims,
        '',
        '## 3. Escalation to the AI-governance committee',
        'Flag whether any trigger applies — if so, committee review/approval is required before proceeding:',
        triggers,
        '',
        '## 4. Recommendation',
        'Conclude with one of **Proceed / Proceed with conditions / Escalate to committee / Do not proceed**, the conditions or approvals required, and the single biggest risk with its mitigation. Hand the human-subjects and data-ethics detail to `assess-ethics`.',
      ]
        .filter(Boolean)
        .join('\n');

      return { content: [{ type: 'text', text }] };
    },
  );
}
