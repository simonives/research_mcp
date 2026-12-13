/**
 * Codified research-design canon.
 *
 * Structured knowledge distilled from the Tier 1 design authorities in
 * SOURCE_AUTHORITY.md (Shadish, Cook & Campbell; Creswell; Pearl). Tools
 * compose this data into grounded guidance rather than improvising it.
 *
 * This is intentionally checklists / criteria / catalogues — not prose — so
 * tools can iterate over it deterministically.
 */

/** FINER criteria for appraising whether a question is worth pursuing. */
export const FINER_CRITERIA = [
  { key: 'Feasible', prompt: 'Adequate sample, technical expertise, time, scope, and funding to actually answer it?' },
  { key: 'Interesting', prompt: 'Does the answer genuinely interest the field, stakeholders, and decision-makers?' },
  { key: 'Novel', prompt: 'Does it confirm, refute, or extend prior findings — rather than duplicate them?' },
  { key: 'Ethical', prompt: 'Can it be answered without unacceptable risk or burden to participants?' },
  { key: 'Relevant', prompt: 'Will the answer advance knowledge, influence practice or policy, or guide further research?' },
] as const;

/** Question-structuring frameworks, selected by the nature of the question. */
export const QUESTION_FRAMEWORKS = {
  PICO: {
    id: 'PICO',
    name: 'Population · Intervention · Comparison · Outcome',
    bestFor: 'Quantitative effectiveness / intervention questions.',
    elements: ['Population / problem', 'Intervention / exposure', 'Comparison / control', 'Outcome(s)'],
  },
  PICOC: {
    id: 'PICOC',
    name: 'PICO + Context',
    bestFor: 'Applied / management questions where setting matters.',
    elements: ['Population', 'Intervention', 'Comparison', 'Outcome(s)', 'Context / setting'],
  },
  PECO: {
    id: 'PECO',
    name: 'Population · Exposure · Comparison · Outcome',
    bestFor: 'Observational aetiology / risk-factor questions.',
    elements: ['Population', 'Exposure', 'Comparison', 'Outcome(s)'],
  },
  SPIDER: {
    id: 'SPIDER',
    name: 'Sample · Phenomenon of Interest · Design · Evaluation · Research type',
    bestFor: 'Qualitative and mixed-methods questions about experience or process.',
    elements: ['Sample', 'Phenomenon of Interest', 'Design', 'Evaluation', 'Research type'],
  },
  PCC: {
    id: 'PCC',
    name: 'Population · Concept · Context',
    bestFor: 'Scoping reviews and broad mapping questions.',
    elements: ['Population', 'Concept', 'Context'],
  },
} as const;

export type QuestionFrameworkId = keyof typeof QUESTION_FRAMEWORKS;

/** Maps the intent of a question to the families of design that can answer it. */
export const QUESTION_TYPE_TO_DESIGN = [
  { intent: 'Effectiveness / causal effect of an intervention', designs: ['rct', 'quasi-experiment', 'cohort'] },
  { intent: 'Aetiology / risk factors / harm', designs: ['cohort', 'case-control', 'cross-sectional'] },
  { intent: 'Prevalence / frequency / description', designs: ['cross-sectional', 'survey'] },
  { intent: 'Prognosis / prediction', designs: ['cohort', 'prediction-model'] },
  { intent: 'Experience / meaning / process / "how" and "why"', designs: ['qualitative', 'case-study'] },
  { intent: 'Mechanism / theory development', designs: ['qualitative', 'mixed-methods', 'case-study'] },
  { intent: 'What is known / mapping the literature', designs: ['systematic-review', 'scoping-review'] },
] as const;

export interface StudyDesign {
  id: string;
  name: string;
  paradigm: 'quantitative' | 'qualitative' | 'mixed' | 'synthesis';
  answers: string;
  strengths: string[];
  limitations: string[];
  keyValidityConcerns: string[];
}

/** Catalogue of study designs with the trade-offs that govern selection. */
export const STUDY_DESIGNS: Record<string, StudyDesign> = {
  'rct': {
    id: 'rct',
    name: 'Randomised controlled trial',
    paradigm: 'quantitative',
    answers: 'Does X cause Y? — strongest control of confounding via randomisation.',
    strengths: ['Randomisation balances known and unknown confounders', 'Strong internal validity', 'Supports causal claims'],
    limitations: ['Costly and slow', 'Artificial conditions can limit generalisability', 'Often ethically/practically infeasible'],
    keyValidityConcerns: ['Attrition / differential dropout', 'Blinding and contamination', 'External validity to real settings'],
  },
  'quasi-experiment': {
    id: 'quasi-experiment',
    name: 'Quasi-experiment (e.g. DiD, RDD, ITS, matched controls)',
    paradigm: 'quantitative',
    answers: 'Causal effect where randomisation is impossible; relies on an identification strategy.',
    strengths: ['Feasible in field/policy settings', 'Can exploit natural variation', 'Stronger than simple observation'],
    limitations: ['Vulnerable to selection bias', 'Requires defensible identification assumptions', 'Residual confounding'],
    keyValidityConcerns: ['Selection', 'History / maturation', 'Regression to the mean', 'Parallel-trends / assignment assumptions'],
  },
  'cohort': {
    id: 'cohort',
    name: 'Cohort study (prospective / retrospective)',
    paradigm: 'quantitative',
    answers: 'Do exposed groups differ in outcomes over time? Risk and prognosis.',
    strengths: ['Establishes temporal sequence', 'Can study multiple outcomes', 'Good for incidence'],
    limitations: ['Confounding', 'Loss to follow-up', 'Inefficient for rare outcomes'],
    keyValidityConcerns: ['Confounding', 'Attrition', 'Measurement of exposure over time'],
  },
  'case-control': {
    id: 'case-control',
    name: 'Case-control study',
    paradigm: 'quantitative',
    answers: 'What exposures distinguish those with an outcome from those without? Efficient for rare outcomes.',
    strengths: ['Efficient for rare outcomes', 'Cheaper and faster than cohort', 'Multiple exposures'],
    limitations: ['Recall bias', 'Selection of controls is hard', 'Cannot estimate incidence'],
    keyValidityConcerns: ['Recall bias', 'Control selection', 'Reverse causation'],
  },
  'cross-sectional': {
    id: 'cross-sectional',
    name: 'Cross-sectional study / survey',
    paradigm: 'quantitative',
    answers: 'What is the prevalence / association at one point in time?',
    strengths: ['Fast and inexpensive', 'Good for prevalence and hypothesis generation', 'Multiple variables at once'],
    limitations: ['No temporal sequence → weak for causation', 'Susceptible to non-response bias'],
    keyValidityConcerns: ['Non-response / coverage', 'Common-method bias', 'Reverse causation'],
  },
  'survey': {
    id: 'survey',
    name: 'Survey research',
    paradigm: 'quantitative',
    answers: 'What do a defined population think, do, or report? Description and association.',
    strengths: ['Scales to large populations', 'Standardised measurement', 'Cost-effective'],
    limitations: ['Self-report biases', 'Total survey error (coverage, sampling, non-response, measurement)'],
    keyValidityConcerns: ['Sampling frame coverage', 'Non-response', 'Item validity and reliability'],
  },
  'prediction-model': {
    id: 'prediction-model',
    name: 'Prediction / prognostic model',
    paradigm: 'quantitative',
    answers: 'How accurately can outcomes be predicted from predictors?',
    strengths: ['Directly decision-relevant', 'Quantifies discrimination/calibration'],
    limitations: ['Overfitting', 'Needs external validation', 'Prediction ≠ causation'],
    keyValidityConcerns: ['Overfitting / optimism', 'Calibration drift', 'Lack of external validation (see TRIPOD+AI)'],
  },
  'qualitative': {
    id: 'qualitative',
    name: 'Qualitative study (thematic, grounded theory, phenomenology, ethnography)',
    paradigm: 'qualitative',
    answers: 'How and why? Experience, meaning, and process in context.',
    strengths: ['Rich contextual depth', 'Theory generation', 'Captures the unanticipated'],
    limitations: ['Not statistically generalisable', 'Analyst influence', 'Labour-intensive'],
    keyValidityConcerns: ['Credibility / member checking', 'Reflexivity', 'Transferability', 'Audit trail (see COREQ)'],
  },
  'case-study': {
    id: 'case-study',
    name: 'Case study (single / multiple)',
    paradigm: 'qualitative',
    answers: 'In-depth "how/why" within a bounded real-world case.',
    strengths: ['Deep, holistic understanding', 'Good for novel/complex phenomena', 'Multiple evidence sources'],
    limitations: ['Limited generalisability', 'Researcher bias risk', 'Hard to replicate'],
    keyValidityConcerns: ['Construct validity (triangulation)', 'External validity (analytic generalisation)', 'Reliability (case protocol)'],
  },
  'mixed-methods': {
    id: 'mixed-methods',
    name: 'Mixed-methods (convergent, explanatory/exploratory sequential)',
    paradigm: 'mixed',
    answers: 'Questions needing both magnitude and meaning; one strand informs the other.',
    strengths: ['Triangulation', 'Offsets weaknesses of each strand', 'Comprehensive'],
    limitations: ['Resource-intensive', 'Requires multi-method expertise', 'Integration is non-trivial'],
    keyValidityConcerns: ['Integration / meta-inference quality', 'Timing and weighting of strands'],
  },
};

/**
 * The four kinds of validity and their common threats (Shadish, Cook &
 * Campbell). A design is only as good as its handling of these.
 */
export const VALIDITY_THREATS = {
  internal: {
    name: 'Internal validity',
    question: 'Did the intervention/exposure actually cause the observed effect?',
    threats: ['History', 'Maturation', 'Testing', 'Instrumentation', 'Regression to the mean', 'Selection', 'Attrition', 'Selection-by-X interactions'],
  },
  external: {
    name: 'External validity',
    question: 'Does the effect generalise across persons, settings, treatments, and times?',
    threats: ['Interaction of effect with units', 'Interaction with settings', 'Interaction with treatment variations', 'Interaction with outcomes', 'Context-dependent mediation'],
  },
  construct: {
    name: 'Construct validity',
    question: 'Do the measures and manipulations represent the intended constructs?',
    threats: ['Inadequate construct definition', 'Mono-operation bias', 'Mono-method bias', 'Evaluation apprehension', 'Experimenter expectancies', 'Confounding constructs with levels'],
  },
  statistical: {
    name: 'Statistical conclusion validity',
    question: 'Are the inferences about covariation warranted?',
    threats: ['Low statistical power', 'Violated test assumptions', 'Fishing / error-rate inflation', 'Unreliable measures', 'Restriction of range', 'Heterogeneity of units'],
  },
} as const;

export type ValidityType = keyof typeof VALIDITY_THREATS;
