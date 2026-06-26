/**
 * Codified evidence-synthesis canon.
 *
 * Distilled from Tier 2 authorities in SOURCE_AUTHORITY.md: the Cochrane
 * Handbook and Gough, Oliver & Thomas (aggregative vs configurative review).
 */

export interface ReviewType {
  id: string;
  name: string;
  answers: string;
}

/** Review archetypes — choose by question and evidence base. */
export const REVIEW_TYPES: ReviewType[] = [
  { id: 'systematic', name: 'Systematic review', answers: 'Comprehensive, reproducible answer to a focused question.' },
  { id: 'meta-analysis', name: 'Meta-analysis', answers: 'Statistically pools effect estimates across comparable studies.' },
  { id: 'scoping', name: 'Scoping review', answers: 'Maps the extent, range, and nature of evidence on a broad topic.' },
  { id: 'rapid', name: 'Rapid review', answers: 'Streamlined systematic methods under time pressure (state what was simplified).' },
  { id: 'qual-synthesis', name: 'Qualitative meta-synthesis', answers: 'Integrates qualitative findings into higher-order themes.' },
  { id: 'realist', name: 'Realist review', answers: 'Explains what works, for whom, in what circumstances, and why (context-mechanism-outcome).' },
  { id: 'narrative', name: 'Narrative / integrative review', answers: 'Synthesises diverse evidence where pooling is inappropriate.' },
];

/**
 * The two synthesis logics (Gough et al.). Most reviews are predominantly one.
 */
export const SYNTHESIS_LOGICS = [
  {
    logic: 'Aggregative',
    purpose: 'Pool similar findings to answer "what works / how much" (e.g. meta-analysis). Adds up evidence on a predefined question.',
  },
  {
    logic: 'Configurative',
    purpose: 'Arrange and interpret diverse findings to answer "how / why" (e.g. thematic synthesis). Generates or explores theory.',
  },
] as const;

/** Standard columns for an evidence/extraction table. */
export const EVIDENCE_TABLE_COLUMNS = [
  'Citation (author, year)',
  'Design',
  'Sample & context',
  'Intervention / exposure',
  'Comparator',
  'Key outcomes & effect (with CI)',
  'Risk of bias',
  'Notes / limitations',
] as const;

/** Heterogeneity to assess before pooling. */
export const HETEROGENEITY = [
  { kind: 'Clinical / substantive', note: 'Differences in populations, interventions, outcomes — do the studies answer the same question?' },
  { kind: 'Methodological', note: 'Differences in design and risk of bias.' },
  { kind: 'Statistical', note: 'Variability in effects beyond chance (e.g. I², prediction interval). High heterogeneity argues against naive pooling.' },
] as const;

/** Synthesis methods, strongest-to-weakest within their purpose. */
export const SYNTHESIS_METHODS = [
  'Meta-analysis (random- or fixed-effects) — when studies are comparable enough to pool.',
  'Thematic synthesis — configurative integration of qualitative findings.',
  'Framework synthesis — maps findings onto an a priori framework.',
  'Narrative synthesis (e.g. SWiM) — structured, transparent narrative when pooling is unsound.',
  'Vote counting — weakest; avoid as a primary method (ignores effect size and precision).',
] as const;

/** The systematic-review pipeline. */
export const SYNTHESIS_PIPELINE = [
  'Protocol & registration (e.g. PROSPERO) — pre-specify the question and methods.',
  'Comprehensive search across sources, with a reproducible strategy.',
  'Screening (title/abstract then full text) — record a PRISMA flow.',
  'Data extraction into the evidence table.',
  'Risk-of-bias appraisal of each included study.',
  'Synthesis (aggregative or configurative).',
  'Certainty of the body of evidence (GRADE).',
  'Reporting against PRISMA.',
] as const;
