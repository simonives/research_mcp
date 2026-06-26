/**
 * Tool: appraise-source
 *
 * Appraises a NON-study source (press release, analyst note, legal document,
 * news, blog, official statistic) for credibility and provenance — the
 * companion to appraise-evidence (which is for research studies). Places the
 * source in the quality cadence, runs CRAAP + SIFT, and recommends how much
 * weight to give it.
 *
 * Grounded in: the source-quality cadence (see source-hierarchy canon).
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  CADENCE_PRINCIPLES,
  CREDIBILITY_DIMENSIONS,
  SIFT_MOVES,
  SOURCE_TIERS,
  SOURCE_WEIGHTS,
} from '../lib/data/source-hierarchy.js';

const inputSchema = {
  source: z
    .string()
    .min(10)
    .describe('The source to appraise: its text, a description, or key extract (e.g. retrieved via fetch-url or web-search).'),
  url: z.string().optional().describe('Optional: the source URL, to help judge the publisher and provenance.'),
  claim: z.string().optional().describe('Optional: the specific claim you want this source to support.'),
};

export function registerAppraiseSourceTool(server: McpServer): void {
  server.registerTool(
    'appraise-source',
    {
      title: 'Appraise Source',
      description:
        'Appraise a non-study source (press release, analyst note, legislation, news, blog, official statistic) for credibility and provenance — the companion to appraise-evidence. Places it in the 7-tier source-quality cadence, runs CRAAP and SIFT checks, flags interest/bias, and recommends a weight (High / Moderate / Low / Orientation-only) and a one-line provenance label. Use for grey literature and for novel or fast-moving topics where peer-reviewed evidence is thin.',
      inputSchema,
      annotations: {
        title: 'Appraise Source',
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const tiers = SOURCE_TIERS.map((t) => `- **Tier ${t.tier} — ${t.name}:** ${t.examples} _(${t.trust})_`).join('\n');
      const craap = CREDIBILITY_DIMENSIONS.map((c) => `- **${c.dimension}:** ${c.prompt}`).join('\n');
      const sift = SIFT_MOVES.map((s) => `- **${s.move}:** ${s.prompt}`).join('\n');
      const weights = SOURCE_WEIGHTS.map((w) => `**${w.weight}** (${w.meaning})`).join(' · ');

      const text = [
        '# Source Appraisal',
        '',
        '## Source',
        '```',
        args.source.length > 3000 ? args.source.slice(0, 3000) + '\n…[truncated for display]' : args.source,
        '```',
        args.url ? `**URL:** ${args.url}` : '',
        args.claim ? `**Claim it must support:** ${args.claim}` : '',
        '',
        '## 1. Place it in the cadence',
        'Assign the source to a tier and justify the placement:',
        tiers,
        '',
        '## 2. CRAAP assessment',
        craap,
        '',
        '## 3. Interest & independence',
        'Who benefits if this is believed? Identify funding, ownership, advocacy, or commercial interest, and whether the source is independent of the claim it makes.',
        '',
        '## 4. SIFT — verify laterally',
        sift,
        '',
        '## 5. Weight & provenance label',
        `Recommend a weight — ${weights} — and write a one-line provenance label, e.g. *"Vendor press release (Tier 6, promotional interest), Jun 2026 — illustrative only; corroborate."*`,
        '',
        '## 6. Seek higher? ',
        'State whether a higher-tier source should be sought for this claim, and where to look. Apply the cadence principles:',
        CADENCE_PRINCIPLES.map((p) => `- ${p}`).join('\n'),
      ]
        .filter(Boolean)
        .join('\n');

      return { content: [{ type: 'text', text }] };
    },
  );
}
