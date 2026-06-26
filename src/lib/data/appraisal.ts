/**
 * Codified critical-appraisal canon.
 *
 * Distilled from Tier 2 authorities in SOURCE_AUTHORITY.md (Cochrane
 * Handbook; GRADE) plus the classic evidence-based-practice appraisal triad
 * (Sackett). Risk-of-bias domains follow RoB 2 (randomised) and ROBINS-I
 * (non-randomised); qualitative appraisal follows the CASP domains.
 */

/** Sackett's three questions — the spine of any appraisal. */
export const APPRAISAL_LENSES = [
  { lens: 'Are the results valid?', focus: 'Internal validity — was the study designed and conducted to minimise bias?' },
  { lens: 'What are the results?', focus: 'Magnitude and precision of the effect — size, direction, confidence interval (not just p).' },
  { lens: 'Will the results help here?', focus: 'Applicability / external validity — do the population, setting, and outcomes transfer to the decision at hand?' },
] as const;

export interface RobFramework {
  id: string;
  name: string;
  appliesTo: string;
  domains: string[];
  verdicts: string[];
}

/** Risk-of-bias frameworks, selected by study design. */
export const ROB_FRAMEWORKS: Record<string, RobFramework> = {
  rct: {
    id: 'rct',
    name: 'RoB 2 (Cochrane risk-of-bias tool for randomised trials)',
    appliesTo: 'Randomised controlled trials',
    domains: [
      'Bias arising from the randomisation process',
      'Bias due to deviations from intended interventions',
      'Bias due to missing outcome data',
      'Bias in measurement of the outcome',
      'Bias in selection of the reported result',
    ],
    verdicts: ['Low risk', 'Some concerns', 'High risk'],
  },
  nonrandomised: {
    id: 'nonrandomised',
    name: 'ROBINS-I (risk of bias in non-randomised studies of interventions)',
    appliesTo: 'Cohort, quasi-experimental, and other non-randomised intervention studies',
    domains: [
      'Confounding',
      'Selection of participants into the study',
      'Classification of interventions/exposures',
      'Deviations from intended interventions',
      'Missing data',
      'Measurement of outcomes',
      'Selection of the reported result',
    ],
    verdicts: ['Low', 'Moderate', 'Serious', 'Critical', 'No information'],
  },
  observational: {
    id: 'observational',
    name: 'Observational appraisal (Newcastle-Ottawa-style)',
    appliesTo: 'Cohort, case-control, and cross-sectional studies',
    domains: [
      'Selection — representativeness and definition of groups',
      'Comparability — control of confounding (design/analysis)',
      'Exposure / outcome — ascertainment and blinding',
    ],
    verdicts: ['Low risk', 'Some concerns', 'High risk'],
  },
  qualitative: {
    id: 'qualitative',
    name: 'CASP qualitative appraisal',
    appliesTo: 'Qualitative studies',
    domains: [
      'Appropriateness of qualitative methodology to the aim',
      'Appropriateness of design and sampling',
      'Rigour of data collection',
      'Reflexivity — researcher–participant relationship considered',
      'Ethical considerations',
      'Rigour of analysis',
      'Clarity of findings and credibility (triangulation, member checking)',
    ],
    verdicts: ['Yes', 'Can\'t tell', 'No'],
  },
};

/** Map a design to its risk-of-bias framework. */
export const DESIGN_TO_ROB: Record<string, string> = {
  rct: 'rct',
  'quasi-experiment': 'nonrandomised',
  cohort: 'observational',
  'case-control': 'observational',
  'cross-sectional': 'observational',
  survey: 'observational',
  qualitative: 'qualitative',
  'case-study': 'qualitative',
};

/** GRADE: rating the certainty of a body of evidence. */
export const GRADE_CERTAINTY = {
  levels: [
    { level: 'High', meaning: 'Very confident the true effect lies close to the estimate.' },
    { level: 'Moderate', meaning: 'Moderately confident; the true effect is probably close, but may differ substantially.' },
    { level: 'Low', meaning: 'Confidence limited; the true effect may differ substantially from the estimate.' },
    { level: 'Very low', meaning: 'Very little confidence; the true effect is likely substantially different.' },
  ],
  startingPoint: [
    { designs: ['rct'], start: 'High' },
    { designs: ['quasi-experiment', 'cohort', 'case-control', 'cross-sectional', 'survey', 'prediction-model'], start: 'Low' },
  ],
  downgrade: [
    { factor: 'Risk of bias', prompt: 'Serious limitations in study conduct across the body of evidence?' },
    { factor: 'Inconsistency', prompt: 'Unexplained heterogeneity or conflicting results across studies?' },
    { factor: 'Indirectness', prompt: 'Differences in population, intervention, comparator, or outcomes from the question?' },
    { factor: 'Imprecision', prompt: 'Wide confidence intervals or few events/participants?' },
    { factor: 'Publication bias', prompt: 'Likely selective availability of studies (e.g. asymmetric funnel plot, industry funding)?' },
  ],
  upgrade: [
    { factor: 'Large magnitude of effect', prompt: 'Effect large enough that bias is unlikely to explain it?' },
    { factor: 'Dose-response gradient', prompt: 'Greater exposure associated with greater effect?' },
    { factor: 'Plausible confounding would reduce the effect', prompt: 'Residual confounding would, if anything, work against the observed effect?' },
  ],
} as const;
