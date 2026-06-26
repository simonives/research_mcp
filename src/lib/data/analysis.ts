/**
 * Codified analysis canon.
 *
 * Distilled from Tier 4 authorities in SOURCE_AUTHORITY.md: Gelman & Hill,
 * Field, the ASA statement on p-values, and the APA reporting task force;
 * plus Braun & Clarke for qualitative analysis.
 */

/** The ASA statement on p-values — discipline for every inferential claim. */
export const ASA_P_VALUE_PRINCIPLES = [
  'A p-value does not measure the probability that the hypothesis is true, or that the data arose by chance alone.',
  'P-values do not measure the size of an effect or the importance of a result.',
  'Scientific conclusions should not be based only on whether p crosses a threshold (e.g. 0.05).',
  'Proper inference requires full reporting and transparency — not selective reporting of "significant" results.',
  'A p-value is not a good measure of evidence regarding a model or hypothesis on its own.',
  'Report and interpret effect sizes with confidence intervals; favour estimation over bare significance testing.',
] as const;

export interface TestFamily {
  question: string;
  outcome: string;
  recommended: string[];
}

/** Quantitative test-selection guide, by question and data type. */
export const TEST_SELECTION: TestFamily[] = [
  { question: 'Compare a continuous outcome across 2 groups', outcome: 'continuous', recommended: ['t-test (or Mann–Whitney if non-normal)'] },
  { question: 'Compare a continuous outcome across 3+ groups', outcome: 'continuous', recommended: ['ANOVA (or Kruskal–Wallis)', 'linear regression with group factor'] },
  { question: 'Relationship between two continuous variables', outcome: 'continuous', recommended: ['correlation', 'linear regression'] },
  { question: 'Predict a continuous outcome from several predictors', outcome: 'continuous', recommended: ['multiple linear regression'] },
  { question: 'Predict a binary outcome', outcome: 'binary', recommended: ['logistic regression'] },
  { question: 'Counts / rates', outcome: 'count', recommended: ['Poisson or negative-binomial regression'] },
  { question: 'Association between categorical variables', outcome: 'categorical', recommended: ['chi-square', 'Fisher exact (small cells)'] },
  { question: 'Clustered / repeated / nested data', outcome: 'any', recommended: ['multilevel / mixed-effects models'] },
  { question: 'Time-to-event', outcome: 'time-to-event', recommended: ['Kaplan–Meier', 'Cox proportional-hazards'] },
];

/** Assumptions to check before trusting a parametric model. */
export const ASSUMPTION_CHECKS = [
  'Independence of observations (or model the dependence).',
  'Normality of residuals (for linear models).',
  'Homoscedasticity (constant residual variance).',
  'Linearity of the modelled relationship.',
  'No problematic multicollinearity among predictors.',
  'Influential points / outliers assessed.',
] as const;

/** Threats that inflate false findings — guard against each explicitly. */
export const INFERENCE_THREATS = [
  { threat: 'p-hacking', guard: 'Pre-specify analyses; report all outcomes and analytic choices.' },
  { threat: 'HARKing', guard: 'Distinguish confirmatory from exploratory; do not present post-hoc hypotheses as a priori.' },
  { threat: 'Multiple comparisons', guard: 'Control family-wise error or FDR; pre-register the primary outcome.' },
  { threat: 'Garden of forking paths', guard: 'Fix the analysis pipeline in advance; show robustness to reasonable alternatives.' },
  { threat: 'Overfitting', guard: 'Hold-out / cross-validation; report out-of-sample performance.' },
  { threat: 'Underpowered design', guard: 'Power analysis a priori; interpret null results with the CI, not just p.' },
] as const;

/** Braun & Clarke's six phases of reflexive thematic analysis. */
export const THEMATIC_ANALYSIS_PHASES = [
  'Familiarisation with the data.',
  'Generating initial codes.',
  'Searching for themes.',
  'Reviewing themes against coded data and the whole dataset.',
  'Defining and naming themes.',
  'Producing the report with data extracts as evidence.',
] as const;

/** Qualitative rigour practices. */
export const QUALITATIVE_RIGOUR = [
  'Reflexivity — examine how the researcher shapes the analysis.',
  'Audit trail — document analytic decisions.',
  'Saturation or information power as a stopping rationale.',
  'Triangulation across sources, methods, or analysts.',
  'Member checking where appropriate.',
  'Intercoder agreement when a positivist framing requires it (optional in reflexive TA).',
] as const;

/** Missing-data mechanisms and sane defaults. */
export const MISSING_DATA = [
  { mechanism: 'MCAR (missing completely at random)', approach: 'Listwise deletion is unbiased but inefficient.' },
  { mechanism: 'MAR (missing at random, given observed)', approach: 'Multiple imputation or maximum likelihood.' },
  { mechanism: 'MNAR (missing not at random)', approach: 'Model the mechanism; sensitivity analysis; be transparent about assumptions.' },
] as const;
