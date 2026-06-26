/**
 * Codified research-ethics & integrity canon.
 *
 * The Tier 5 (governing) authorities in SOURCE_AUTHORITY.md: the Belmont
 * Report, the Declaration of Helsinki, the Singapore Statement on Research
 * Integrity, the TOP open-science guidelines, FAIR data principles, and
 * responsible use of AI in research. These constrain every other tier.
 */

/** The three Belmont principles and their practical application. */
export const BELMONT_PRINCIPLES = [
  {
    principle: 'Respect for persons',
    applies: 'Autonomy and informed consent; voluntary participation; extra protections for vulnerable groups (e.g. employees, where power imbalance can coerce).',
  },
  {
    principle: 'Beneficence',
    applies: 'Maximise benefits and minimise harms; a favourable risk–benefit balance; safeguard wellbeing and data.',
  },
  {
    principle: 'Justice',
    applies: 'Fair, equitable selection of participants; burdens and benefits distributed fairly; no exploitation of convenient or powerless groups.',
  },
] as const;

/** Key Declaration of Helsinki obligations for research with humans. */
export const HELSINKI_OBLIGATIONS = [
  'Independent ethics-committee review and approval before the study begins.',
  'Free and informed consent, with the right to withdraw without penalty.',
  'Special protection for vulnerable individuals and groups.',
  'Risk minimisation and ongoing risk–benefit assessment.',
  'Prospective registration and a commitment to publish results (including negative).',
] as const;

/** Singapore Statement — the four pillars of research integrity. */
export const RESEARCH_INTEGRITY = [
  { pillar: 'Honesty', note: 'In all aspects — proposing, conducting, reporting. No fabrication, falsification, or plagiarism.' },
  { pillar: 'Accountability', note: 'For the conduct of the research and its claims.' },
  { pillar: 'Professional courtesy', note: 'Fairness in collaboration, peer review, and crediting contributions/authorship.' },
  { pillar: 'Good stewardship', note: 'Of resources, data, and participants on behalf of others.' },
] as const;

/** Open-science commitments (TOP guidelines + FAIR). */
export const OPEN_SCIENCE = [
  'Pre-registration of hypotheses and analysis plans for confirmatory work.',
  'Open data, materials, and code where consent and sensitivity allow.',
  'Transparent, complete reporting (all outcomes, all analyses).',
  'FAIR data: Findable, Accessible, Interoperable, Reusable.',
  'Reproducibility — others could repeat the analysis from what is shared.',
] as const;

/** Data governance & privacy checks. */
export const DATA_GOVERNANCE = [
  'Lawful basis and consent that covers the intended (and any secondary) use.',
  'Data minimisation — collect only what the question needs.',
  'De-identification / pseudonymisation and secure storage.',
  'Retention and destruction schedule.',
  'Cross-border and third-party sharing assessed (incl. processors).',
] as const;

/**
 * Responsible use of AI in the research process itself. Aligns with the
 * user's organisational AI-governance commitments — disclose, validate, and
 * keep a human accountable.
 */
export const RESPONSIBLE_AI_IN_RESEARCH = [
  'Disclose where AI was used (search, screening, coding, analysis, drafting).',
  'Keep a human accountable for every AI-assisted claim; validate outputs against sources.',
  'Do not send confidential or personal data to external models without authorisation.',
  'Check for bias and fairness in AI-assisted classification or selection.',
  'Document prompts/configuration sufficiently for reproducibility.',
] as const;
