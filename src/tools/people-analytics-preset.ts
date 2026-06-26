/**
 * Tool: people-analytics-preset (HR lens)
 *
 * Applies a workforce-research preset — engagement, attrition, selection, DEI,
 * wellbeing, or performance — to frame a people-analytics study: construct,
 * validated instruments, design considerations, pitfalls, data sources, and
 * governance flags. Layers the HR domain onto design-study/develop-instrument.
 *
 * Grounded in: the HR-lens canon (Evidence-Based Management; SIOP; people
 * analytics literature) and the ethics canon.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { HR_GOVERNANCE_FLAGS, PEOPLE_ANALYTICS_PRESETS } from '../lib/data/hr-lens.js';

const PRESET_IDS = ['engagement', 'attrition', 'selection', 'dei', 'wellbeing', 'performance'] as const;

const inputSchema = {
  topic: z
    .enum(PRESET_IDS)
    .describe('The people-analytics area to frame: engagement, attrition, selection, dei, wellbeing, or performance.'),
  question: z
    .string()
    .optional()
    .describe('Optional: the specific workforce question or decision driving the study.'),
};

const list = (xs: string[]): string => xs.map((x) => `- ${x}`).join('\n');

export function registerPeopleAnalyticsPresetTool(server: McpServer): void {
  server.registerTool(
    'people-analytics-preset',
    {
      title: 'People-Analytics Preset (HR lens)',
      description:
        'Frame a people-analytics study with a domain preset (engagement, attrition, selection, DEI, wellbeing, or performance). Returns the construct definition, validated instruments to license, example metrics, design considerations, common pitfalls, data sources, and people-data governance flags — then hands off to design-study, develop-instrument, and assess-ethics. Use to start any HR/workforce research so the methodology core is tuned to people data.',
      inputSchema,
      annotations: {
        title: 'People-Analytics Preset (HR lens)',
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const preset = PEOPLE_ANALYTICS_PRESETS[args.topic];
      if (!preset) {
        return { isError: true, content: [{ type: 'text', text: `Unknown preset: ${args.topic}` }] };
      }

      const text = [
        `# People-Analytics Preset — ${preset.name}`,
        args.question ? `\n**Question:** ${args.question}` : '',
        '',
        `**Construct:** ${preset.construct}`,
        '',
        '## Validated instruments (license and use these for defensible measurement)',
        list(preset.validatedInstruments),
        '',
        '## Example metrics',
        list(preset.exampleMetrics),
        '',
        '## Design considerations',
        list(preset.designNotes),
        '',
        '## Common pitfalls to avoid',
        list(preset.pitfalls),
        '',
        '## Data sources',
        list(preset.dataSources),
        '',
        '## Governance flags (people data)',
        list(preset.governanceFlags),
        ...HR_GOVERNANCE_FLAGS.map((g) => `- **${g.flag}:** ${g.note}`),
        '',
        '## Next steps',
        '1. `design-study` — turn the question into a fit-for-purpose design, carrying the considerations above.',
        '2. `develop-instrument` or `workforce-survey-template` — build the measures from the named instruments.',
        '3. `plan-analysis` — fix the analysis (e.g. survival analysis for attrition; adjusted models for pay equity).',
        '4. `assess-ethics` — work the governance flags into an ethics pre-check before collecting data.',
      ]
        .filter(Boolean)
        .join('\n');

      return { content: [{ type: 'text', text }] };
    },
  );
}
