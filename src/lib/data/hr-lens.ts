/**
 * Codified HR / people-analytics canon (the optional domain layer).
 *
 * Specialises the universal methodology core for workforce research. Grounded
 * in the HR-lens supplement of SOURCE_AUTHORITY.md (Evidence-Based Management;
 * SIOP selection principles; people-analytics literature).
 *
 * IMPORTANT: validated instruments (UWES, MBI, etc.) are NAMED so they can be
 * properly licensed and used; the example survey items below are ORIGINAL,
 * illustrative wording in the style of each construct — NOT the copyrighted
 * instruments. Always use the licensed instrument for validated measurement.
 */

export interface PeopleAnalyticsPreset {
  id: string;
  name: string;
  construct: string;
  validatedInstruments: string[];
  exampleMetrics: string[];
  designNotes: string[];
  pitfalls: string[];
  dataSources: string[];
  governanceFlags: string[];
}

export const PEOPLE_ANALYTICS_PRESETS: Record<string, PeopleAnalyticsPreset> = {
  engagement: {
    id: 'engagement',
    name: 'Employee engagement',
    construct: 'Engagement as vigour, dedication, and absorption (distinct from satisfaction).',
    validatedInstruments: ['Utrecht Work Engagement Scale (UWES)', 'Gallup Q12', 'Job Demands–Resources (JD-R) framework'],
    exampleMetrics: ['Engagement index', 'eNPS', 'Driver scores (recognition, autonomy, growth)'],
    designNotes: ['Link engagement to outcomes (performance, retention) longitudinally', 'Separate drivers from the outcome construct', 'Watch common-method bias when survey-only'],
    pitfalls: ['Conflating satisfaction/happiness with engagement', 'Ceiling effects and acquiescence', 'Treating a composite index as causal'],
    dataSources: ['Engagement survey', 'HRIS outcomes (turnover, performance)'],
    governanceFlags: ['Report only above a minimum group size (e.g. n ≥ 5–10)', 'Protect anonymity at team level'],
  },
  attrition: {
    id: 'attrition',
    name: 'Attrition / turnover',
    construct: 'Voluntary vs involuntary, and regretted vs non-regretted turnover; intention to leave as a leading indicator.',
    validatedInstruments: ['Turnover intention scales', 'Survival/Cox proportional-hazards modelling'],
    exampleMetrics: ['Voluntary turnover rate', 'Regretted attrition', 'Time-to-attrition', '90-day new-hire turnover'],
    designNotes: ['Model time-to-event with censoring (survival analysis), not just annual rates', 'Define the outcome precisely (which leavers count)', 'Establish temporal order between predictors and exit'],
    pitfalls: ['Survivorship bias', 'Reverse causation (disengagement after a decision to leave)', 'Predicting a rare event with few positives'],
    dataSources: ['Longitudinal HRIS', 'Exit surveys', 'Engagement history'],
    governanceFlags: ['Individual attrition prediction → fairness and proxy-discrimination review', 'Transparency and human oversight on any list of "flight risks"'],
  },
  selection: {
    id: 'selection',
    name: 'Selection & assessment validity',
    construct: 'Whether a selection procedure predicts job performance fairly and usefully.',
    validatedInstruments: ['SIOP Principles for the Validation and Use of Personnel Selection Procedures', 'Structured interviews', 'Work-sample tests', 'Cognitive/personality assessments'],
    exampleMetrics: ['Criterion-related validity coefficient', 'Adverse impact ratio (4/5ths rule)', 'Utility (incremental value over base rate)'],
    designNotes: ['Predictive vs concurrent validation; account for range restriction', 'Pre-specify the criterion and how it is measured', 'Check incremental validity over existing tools'],
    pitfalls: ['Criterion contamination/deficiency', 'Small validation samples', 'Ignoring adverse impact'],
    dataSources: ['Assessment scores', 'Performance criteria', 'Hiring outcomes'],
    governanceFlags: ['Monitor adverse impact and fairness', 'Candidate notice/consent', 'Human oversight and validity evidence for any AI screening'],
  },
  dei: {
    id: 'dei',
    name: 'Diversity, equity & inclusion measurement',
    construct: 'Representation, inclusion climate, belonging, psychological safety, and pay equity.',
    validatedInstruments: ['Inclusion/belonging climate scales', 'Psychological Safety (Edmondson)', 'Regression-based pay-equity analysis'],
    exampleMetrics: ['Representation by level and function', 'Inclusion index', 'Adjusted pay gap', 'Promotion/progression parity'],
    designNotes: ['Analyse intersectionally where group sizes allow', 'Use adjusted (multivariate) comparisons for pay', 'Distinguish representation from inclusion'],
    pitfalls: ['Aggregation hiding subgroup disparities', 'Tiny groups (disclosure risk and unstable estimates)', 'Relying on incomplete self-ID'],
    dataSources: ['HRIS (voluntary self-ID)', 'Inclusion survey', 'Compensation data'],
    governanceFlags: ['Sensitive/special-category data — heightened privacy and consent', 'Voluntary self-identification', 'Strict minimum group size before reporting'],
  },
  wellbeing: {
    id: 'wellbeing',
    name: 'Wellbeing & burnout',
    construct: 'Burnout (exhaustion, cynicism, efficacy) and broader wellbeing; demands vs resources.',
    validatedInstruments: ['Maslach Burnout Inventory (MBI)', 'Copenhagen Burnout Inventory', 'WHO-5 Wellbeing Index', 'Job Demands–Resources model'],
    exampleMetrics: ['Burnout prevalence', 'Exhaustion/cynicism subscales', 'Wellbeing index trend'],
    designNotes: ['Longitudinal to separate leading from lagging signals', 'Pair self-report with objective signals (absence) cautiously', 'Protect against stigma-driven underreporting'],
    pitfalls: ['Single-item burnout measures', 'Underreporting and non-response bias', 'Treating wellbeing as purely individual rather than systemic'],
    dataSources: ['Wellbeing/pulse survey', 'Absence data (with care)'],
    governanceFlags: ['Duty of care — signpost support', 'Strong anonymity', 'Avoid identifying distressed individuals from survey data'],
  },
  performance: {
    id: 'performance',
    name: 'Performance measurement',
    construct: 'Reliable, valid measurement of job performance and rating quality.',
    validatedInstruments: ['Behaviourally anchored rating scales (BARS)', '360-degree feedback', 'Goal/OKR attainment'],
    exampleMetrics: ['Inter-rater reliability', 'Rating distribution', 'Calibration drift'],
    designNotes: ['Assess inter-rater reliability and calibrate', 'Separate task, contextual, and counterproductive performance', 'Beware criterion deficiency/contamination'],
    pitfalls: ['Halo, leniency, central tendency, recency bias', 'Forced distributions distorting signal', 'Confusing potential with performance'],
    dataSources: ['Performance management system', 'Calibration records'],
    governanceFlags: ['Fairness and contestability of ratings', 'Transparency where ratings drive consequences'],
  },
};

export type PresetId = keyof typeof PEOPLE_ANALYTICS_PRESETS;

export interface SurveyBlock {
  construct: string;
  basedOn: string;
  responseScale: string;
  items: string[];
  note: string;
}

/**
 * Validated-style survey blocks. Items are ORIGINAL illustrative wording — use
 * the named validated instrument for measurement that must be defensible.
 */
export const WORKFORCE_SURVEY_BLOCKS: Record<string, SurveyBlock> = {
  engagement: {
    construct: 'Engagement',
    basedOn: 'Engagement (vigour/dedication/absorption) — cf. UWES, Gallup Q12',
    responseScale: '5-point: Strongly disagree → Strongly agree',
    items: ['I feel energised by my work.', 'I am enthusiastic about the purpose of my work.', 'Time passes quickly when I am working.', 'I would recommend this as a great place to work.'],
    note: 'Illustrative items; license UWES or Q12 for validated engagement measurement.',
  },
  inclusion: {
    construct: 'Inclusion & belonging',
    basedOn: 'Inclusion climate / belonging scales',
    responseScale: '5-point: Strongly disagree → Strongly agree',
    items: ['I can be myself at work.', 'My contributions are valued by my team.', 'I belong here.', 'Decisions that affect me are made fairly.'],
    note: 'Illustrative items; pair with a validated inclusion scale for benchmarking.',
  },
  psychSafety: {
    construct: 'Psychological safety',
    basedOn: 'Psychological Safety (Edmondson)',
    responseScale: '5-point: Strongly disagree → Strongly agree',
    items: ['It is safe to raise problems and tough issues on my team.', 'Mistakes are treated as learning, not blame.', 'I can ask for help without it being held against me.'],
    note: 'Illustrative items in the style of Edmondson’s construct; use the validated scale for research claims.',
  },
  managerSupport: {
    construct: 'Manager support',
    basedOn: 'Leader/manager support (LMX-adjacent)',
    responseScale: '5-point: Strongly disagree → Strongly agree',
    items: ['My manager gives me useful feedback.', 'My manager supports my development.', 'My manager removes barriers to my work.'],
    note: 'Illustrative items.',
  },
  intentToStay: {
    construct: 'Intent to stay',
    basedOn: 'Turnover-intention (reverse-scored)',
    responseScale: '5-point: Strongly disagree → Strongly agree',
    items: ['I rarely think about leaving this organisation.', 'I expect to be working here in two years.', 'I would take a similar role elsewhere if offered. (reverse)'],
    note: 'Illustrative items; intent-to-leave is a leading indicator of attrition, not a substitute for it.',
  },
  wellbeing: {
    construct: 'Wellbeing',
    basedOn: 'Wellbeing — cf. WHO-5',
    responseScale: '5-point: All of the time → At no time (past two weeks)',
    items: ['I have felt calm and relaxed.', 'I have felt active and energetic.', 'My daily work has felt manageable.'],
    note: 'Illustrative items; use WHO-5 (free with attribution) for a validated wellbeing index. Signpost support resources alongside any wellbeing survey.',
  },
};

/** Governance flags specific to people analytics (extends the ethics canon). */
export const HR_GOVERNANCE_FLAGS = [
  { flag: 'Minimum reporting group size', note: 'Never report results for groups below a threshold (commonly n ≥ 5–10) to protect anonymity.' },
  { flag: 'Voluntary participation under power imbalance', note: 'Employees may feel compelled — make participation genuinely voluntary and confidential.' },
  { flag: 'Purpose limitation & secondary use', note: 'Use people data only for the disclosed purpose; re-use needs a fresh basis.' },
  { flag: 'Sensitive / special-category data', note: 'Diversity, health, and wellbeing data carry heightened privacy obligations and need explicit consent.' },
  { flag: 'AI in HR decisions', note: 'Human oversight, demonstrated fairness, transparency, and contestability for any AI affecting selection, performance, or attrition decisions.' },
  { flag: 'Employee representation', note: 'Consult works councils / employee representatives where required by jurisdiction or agreement.' },
  { flag: 'Proxy discrimination', note: 'Check that predictors are not proxies for protected characteristics.' },
];
