/**
 * Codified measurement & instrument-design canon.
 *
 * Distilled from Tier 3 authorities in SOURCE_AUTHORITY.md: DeVellis (scale
 * development), Nunnally & Bernstein (reliability/validity), Dillman (survey
 * design), Groves (total survey error), Braun & Clarke (qualitative).
 */

/** DeVellis's scale-development sequence. */
export const SCALE_DEVELOPMENT_STEPS = [
  'Define the construct clearly, including its boundaries and dimensions.',
  'Generate a large item pool (over-include; redundancy is fine at this stage).',
  'Decide the measurement format (response scale) before refining items.',
  'Have experts review the item pool for relevance and clarity (content validity).',
  'Consider including validation items (e.g. social-desirability, marker variables).',
  'Administer items to a development sample.',
  'Evaluate items: item-total correlations, reliability, dimensionality (factor analysis).',
  'Optimise scale length — drop weak items, balance breadth against burden.',
] as const;

/** Forms of reliability and how each is established. */
export const RELIABILITY_TYPES = [
  { type: 'Internal consistency', how: 'Cronbach\'s alpha or McDonald\'s omega across items of a scale.' },
  { type: 'Test–retest', how: 'Correlation of scores across two time points (stability).' },
  { type: 'Inter-rater', how: 'Agreement between raters (e.g. kappa, ICC).' },
  { type: 'Parallel-forms', how: 'Correlation between equivalent versions of the instrument.' },
] as const;

/** Forms of validity and how each is established. */
export const VALIDITY_TYPES = [
  { type: 'Content validity', how: 'Items cover the full construct domain; expert judgement.' },
  { type: 'Face validity', how: 'Items appear relevant to respondents (weakest form).' },
  { type: 'Criterion validity', how: 'Scores relate to an external criterion — concurrent or predictive.' },
  { type: 'Convergent validity', how: 'Correlates with measures of the same/related constructs.' },
  { type: 'Discriminant validity', how: 'Does NOT correlate with measures of unrelated constructs.' },
  { type: 'Construct validity', how: 'Overall: scores behave as theory predicts (factor structure, nomological net).' },
] as const;

/** Item-writing rules (Dillman). Violations are the commonest survey defects. */
export const ITEM_WRITING_RULES = [
  'One idea per item — no double-barrelled questions ("clear and timely?").',
  'Avoid leading, loaded, or emotionally charged wording.',
  'Use plain language; define or avoid jargon and acronyms.',
  'Avoid double negatives and unnecessary negation.',
  'Specify a clear time frame ("in the last 4 weeks").',
  'Match the question to the respondent\'s knowledge and memory.',
  'Use balanced scales (equal positive/negative options) with a justified midpoint decision.',
  'Make response options mutually exclusive and collectively exhaustive.',
  'Keep scale direction and format consistent to reduce response-set bias.',
] as const;

/** Common response formats to choose deliberately. */
export const RESPONSE_FORMATS = [
  'Likert agreement (e.g. 5- or 7-point strongly disagree → strongly agree)',
  'Frequency (never → always) with concrete anchors',
  'Semantic differential (bipolar adjectives)',
  'Binary / dichotomous',
  'Numeric / slider with defined endpoints',
  'Ranking or best–worst scaling',
] as const;

/** Groves's total survey error — the error sources a design must manage. */
export const TOTAL_SURVEY_ERROR = [
  { source: 'Coverage error', note: 'Sampling frame misses part of the target population.' },
  { source: 'Sampling error', note: 'Variability from studying a sample rather than the whole population.' },
  { source: 'Non-response error', note: 'Respondents differ systematically from non-respondents.' },
  { source: 'Measurement error', note: 'Answers differ from the true value (wording, mode, social desirability).' },
  { source: 'Processing error', note: 'Editing, coding, and data-entry mistakes.' },
] as const;

/** Qualitative instrument (interview/topic guide) design principles. */
export const QUALITATIVE_PROTOCOL_PRINCIPLES = [
  'Open, non-leading questions that invite narrative ("Tell me about…").',
  'Funnel structure: broad opening, then probes for depth and specifics.',
  'Prepared probes for elaboration, examples, and contrasting cases.',
  'Order to build rapport before sensitive topics.',
  'Pilot the guide and revise; expect to iterate as themes emerge.',
];
