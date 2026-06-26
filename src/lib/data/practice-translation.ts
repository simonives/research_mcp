/**
 * Codified practice-translation canon (HR lens).
 *
 * Grounds translate-to-practice in Evidence-Based Management (Rousseau;
 * Barends & Rousseau) — the discipline of bringing the best available
 * evidence to bear on a decision — and in honest confidence communication.
 */

/** The four sources of evidence a sound decision should weigh (EBMgt). */
export const EVIDENCE_SOURCES = [
  { source: 'Scientific evidence', prompt: 'Findings from the research literature — what the studies actually support, and how strongly.' },
  { source: 'Organisational evidence', prompt: 'Internal data and metrics — does the organisation\'s own evidence agree?' },
  { source: 'Stakeholder values & concerns', prompt: 'What those affected value, fear, or expect — legitimacy and adoption depend on it.' },
  { source: 'Practitioner expertise', prompt: 'Professional judgement and experience — context the data cannot capture.' },
] as const;

/** Plain-language confidence bands for non-technical decision-makers. */
export const CONFIDENCE_BANDS = [
  { band: 'Strong', meaning: 'Consistent, high-certainty evidence; act on it.' },
  { band: 'Moderate', meaning: 'Reasonable evidence with caveats; act, but monitor and revisit.' },
  { band: 'Limited', meaning: 'Suggestive but uncertain; pilot, hedge, or gather more evidence first.' },
  { band: 'Insufficient', meaning: 'Not enough to justify a decision on evidence alone; rely on judgement and watch closely.' },
] as const;

export interface Audience {
  id: string;
  name: string;
  framing: string;
  length: string;
}

/** Audience presets that shape the brief's altitude and emphasis. */
export const AUDIENCES: Record<string, Audience> = {
  board: {
    id: 'board',
    name: 'Board / Non-executive directors',
    framing: 'Strategic risk, governance, and accountability. Lead with the decision and its risk posture; minimal method detail.',
    length: 'One page or less; a single clear ask.',
  },
  executive: {
    id: 'executive',
    name: 'Executive / Leadership team',
    framing: 'Trade-offs, cost/benefit, and implementation feasibility. BLUF, then evidence and options.',
    length: 'One page; 3–5 key points.',
  },
  hrlt: {
    id: 'hrlt',
    name: 'HR Leadership Team (HRLT)',
    framing: 'People impact, workforce implications, change and adoption. Connect findings to workforce strategy and policy.',
    length: 'One to two pages; tie to current people priorities.',
  },
  'line-managers': {
    id: 'line-managers',
    name: 'Line managers / Practitioners',
    framing: 'Concrete "what do I do differently on Monday". Practical steps, examples, and guardrails.',
    length: 'Short and action-oriented; checklists welcome.',
  },
  general: {
    id: 'general',
    name: 'General / Mixed audience',
    framing: 'Accessible language, define jargon, balance rigour with readability.',
    length: 'Adapt to the channel.',
  },
};
