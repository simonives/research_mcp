/**
 * Resources: research://<canon>
 *
 * Exposes the codified methodology canon (the src/lib/data modules) as
 * readable MCP resources, so clients can consult the underlying checklists,
 * criteria, and catalogues directly — not only through the tools that compose
 * them. Each resource is the structured data behind a tool, grounded in
 * SOURCE_AUTHORITY.md.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as researchDesign from '../lib/data/research-design.js';
import * as appraisal from '../lib/data/appraisal.js';
import * as reportingStandards from '../lib/data/reporting-standards.js';
import * as measurement from '../lib/data/measurement.js';
import * as analysis from '../lib/data/analysis.js';
import * as synthesis from '../lib/data/synthesis.js';
import * as ethics from '../lib/data/ethics.js';
import * as sourceHierarchy from '../lib/data/source-hierarchy.js';
import * as practiceTranslation from '../lib/data/practice-translation.js';
import * as hrLens from '../lib/data/hr-lens.js';
import * as governance from '../lib/data/governance.js';

interface CanonResource {
  name: string;
  slug: string;
  description: string;
  module: Record<string, unknown>;
}

const CANON: CanonResource[] = [
  {
    name: 'research-design',
    slug: 'research-design',
    description: 'Research-design canon: FINER, question frameworks (PICO/PICOC/PECO/SPIDER/PCC), question-type→design map, study-design catalogue, and the four validities with their threats (Shadish/Cook/Campbell).',
    module: researchDesign,
  },
  {
    name: 'appraisal',
    slug: 'appraisal',
    description: 'Critical-appraisal canon: Sackett\'s triad, risk-of-bias frameworks (RoB 2 / ROBINS-I / observational / CASP), and GRADE certainty.',
    module: appraisal,
  },
  {
    name: 'reporting-standards',
    slug: 'reporting-standards',
    description: 'Reporting-standards canon: condensed PRISMA, PRISMA-ScR, CONSORT 2025, STROBE, COREQ, TRIPOD+AI, and AGREE II checklists with design→standard mapping.',
    module: reportingStandards,
  },
  {
    name: 'measurement',
    slug: 'measurement',
    description: 'Measurement & instrument-design canon: DeVellis scale development, reliability/validity types, Dillman item-writing rules, response formats, and Groves total survey error.',
    module: measurement,
  },
  {
    name: 'analysis',
    slug: 'analysis',
    description: 'Analysis canon: ASA p-value principles, test-selection guide, assumption checks, inference threats, Braun & Clarke thematic-analysis phases, and missing-data handling.',
    module: analysis,
  },
  {
    name: 'synthesis',
    slug: 'synthesis',
    description: 'Evidence-synthesis canon: review archetypes, aggregative vs configurative logic, evidence-table columns, heterogeneity, synthesis methods, and the systematic-review pipeline.',
    module: synthesis,
  },
  {
    name: 'ethics',
    slug: 'ethics',
    description: 'Research-ethics & integrity canon (governing): Belmont, Helsinki, Singapore integrity, open science (TOP/FAIR), data governance, and responsible AI in research.',
    module: ethics,
  },
  {
    name: 'source-hierarchy',
    slug: 'source-hierarchy',
    description: 'Source-quality cadence: the 7-tier provenance hierarchy (syntheses → general web), CRAAP and SIFT credibility checks, weighting, and the principles for descending tiers legitimately on novel/thin-evidence topics.',
    module: sourceHierarchy,
  },
  {
    name: 'practice-translation',
    slug: 'practice-translation',
    description: 'Practice-translation canon (HR lens): evidence-based-management sources, confidence bands, and decision-maker audience presets.',
    module: practiceTranslation,
  },
  {
    name: 'hr-lens',
    slug: 'hr-lens',
    description: 'HR / people-analytics canon: research presets (engagement, attrition, selection, DEI, wellbeing, performance) with validated instruments, validated-style survey blocks, and people-data governance flags.',
    module: hrLens,
  },
  {
    name: 'governance',
    slug: 'governance',
    description: 'AI/data governance canon: risk tiers (EU AI Act-style, HR-contextualised), the governance-dimension checklist (NIST AI RMF / OECD / ISO 42001-aligned), and committee escalation triggers.',
    module: governance,
  },
];

export function registerCanonResources(server: McpServer): void {
  for (const entry of CANON) {
    const uri = `research://${entry.slug}`;
    server.registerResource(
      entry.name,
      uri,
      { description: entry.description, mimeType: 'application/json' },
      async () => ({
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify(entry.module, null, 2),
          },
        ],
      }),
    );
  }
}
