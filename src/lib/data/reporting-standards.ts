/**
 * Codified reporting-standards canon.
 *
 * The EQUATOR-network reporting checklists referenced in SOURCE_AUTHORITY.md
 * (Tier 2). Items are condensed to their substantive sections so the
 * check-reporting tool can produce an itemised pass/gap report; they are not
 * verbatim reproductions of the copyrighted checklists.
 */

export interface ReportingStandard {
  id: string;
  name: string;
  scope: string;
  sections: { section: string; items: string[] }[];
}

export const REPORTING_STANDARDS: Record<string, ReportingStandard> = {
  prisma: {
    id: 'prisma',
    name: 'PRISMA 2020',
    scope: 'Systematic reviews and meta-analyses',
    sections: [
      { section: 'Title & abstract', items: ['Identified as a systematic review', 'Structured abstract'] },
      { section: 'Introduction', items: ['Rationale', 'Objectives (with PICO)'] },
      {
        section: 'Methods',
        items: [
          'Eligibility criteria',
          'Information sources',
          'Full search strategy (reproducible)',
          'Selection process',
          'Data collection process',
          'Data items',
          'Risk-of-bias assessment method',
          'Effect measures',
          'Synthesis methods',
          'Reporting-bias assessment',
          'Certainty assessment (GRADE)',
        ],
      },
      {
        section: 'Results',
        items: [
          'Study selection with flow diagram',
          'Study characteristics',
          'Risk of bias in studies',
          'Results of individual studies',
          'Results of syntheses',
          'Reporting biases',
          'Certainty of evidence',
        ],
      },
      { section: 'Discussion', items: ['Interpretation', 'Limitations', 'Conclusions'] },
      { section: 'Other', items: ['Registration & protocol', 'Support/funding', 'Competing interests', 'Data/code availability'] },
    ],
  },
  consort: {
    id: 'consort',
    name: 'CONSORT 2010',
    scope: 'Randomised controlled trials',
    sections: [
      { section: 'Title & abstract', items: ['Identified as randomised in title', 'Structured abstract'] },
      { section: 'Introduction', items: ['Background and rationale', 'Specific objectives/hypotheses'] },
      {
        section: 'Methods',
        items: [
          'Trial design and allocation ratio',
          'Eligibility criteria and settings',
          'Interventions (enough to replicate)',
          'Pre-specified primary/secondary outcomes',
          'Sample size determination',
          'Randomisation: sequence generation',
          'Allocation concealment mechanism',
          'Blinding (who and how)',
          'Statistical methods',
        ],
      },
      {
        section: 'Results',
        items: [
          'Participant flow diagram',
          'Recruitment dates',
          'Baseline characteristics',
          'Numbers analysed per group',
          'Outcomes with effect size and confidence interval',
          'Harms / adverse events',
        ],
      },
      { section: 'Discussion', items: ['Limitations', 'Generalisability', 'Interpretation'] },
      { section: 'Other', items: ['Trial registration', 'Protocol availability', 'Funding'] },
    ],
  },
  strobe: {
    id: 'strobe',
    name: 'STROBE',
    scope: 'Observational studies (cohort, case-control, cross-sectional)',
    sections: [
      { section: 'Title & abstract', items: ['Design indicated in title/abstract', 'Informative abstract'] },
      { section: 'Introduction', items: ['Background/rationale', 'Objectives/hypotheses'] },
      {
        section: 'Methods',
        items: [
          'Study design stated early',
          'Setting, locations, dates',
          'Participants: eligibility, sources, selection',
          'Variables: outcomes, exposures, confounders',
          'Data sources / measurement',
          'Efforts to address bias',
          'Study size rationale',
          'Handling of quantitative variables',
          'Statistical methods (confounding, subgroups, missing data, sensitivity)',
        ],
      },
      {
        section: 'Results',
        items: [
          'Participant numbers at each stage (flow)',
          'Descriptive/baseline data',
          'Outcome data',
          'Main results with adjusted estimates and confidence intervals',
          'Other analyses',
        ],
      },
      { section: 'Discussion', items: ['Key results', 'Limitations (bias direction/magnitude)', 'Interpretation', 'Generalisability'] },
      { section: 'Other', items: ['Funding'] },
    ],
  },
  coreq: {
    id: 'coreq',
    name: 'COREQ',
    scope: 'Qualitative studies (interviews and focus groups)',
    sections: [
      {
        section: 'Domain 1 — Research team & reflexivity',
        items: ['Interviewer identity and credentials', 'Relationship with participants established', 'Researcher characteristics and assumptions (reflexivity)'],
      },
      {
        section: 'Domain 2 — Study design',
        items: [
          'Theoretical/methodological orientation',
          'Participant selection and sampling',
          'Setting of data collection',
          'Interview/topic guide',
          'Audio/visual recording and field notes',
          'Duration and data saturation',
        ],
      },
      {
        section: 'Domain 3 — Analysis & findings',
        items: [
          'Number of coders and coding tree',
          'Derivation of themes',
          'Software (if used)',
          'Participant checking',
          'Quotations presented and identified',
          'Consistency of data and findings; major/minor themes',
        ],
      },
    ],
  },
  tripod: {
    id: 'tripod',
    name: 'TRIPOD',
    scope: 'Prediction-model development and validation studies',
    sections: [
      { section: 'Title & abstract', items: ['Identifies development and/or validation', 'Structured summary'] },
      { section: 'Introduction', items: ['Background and objectives', 'Rationale for the model'] },
      {
        section: 'Methods',
        items: [
          'Source of data and study design',
          'Participants, setting, eligibility',
          'Outcome definition and assessment',
          'Predictors definition and timing',
          'Sample size',
          'Missing-data handling',
          'Model development (predictor selection, methods)',
          'Internal and external validation approach',
        ],
      },
      {
        section: 'Results',
        items: ['Participants flow and characteristics', 'Model specification (full equation)', 'Model performance (discrimination, calibration)', 'Validation results'],
      },
      { section: 'Discussion', items: ['Limitations', 'Interpretation', 'Implications for use'] },
    ],
  },
  agree: {
    id: 'agree',
    name: 'AGREE II',
    scope: 'Clinical / practice guidelines',
    sections: [
      { section: 'Domains', items: ['Scope and purpose', 'Stakeholder involvement', 'Rigour of development', 'Clarity of presentation', 'Applicability', 'Editorial independence'] },
    ],
  },
};

export type ReportingStandardId = keyof typeof REPORTING_STANDARDS;

/** Map a study design to the reporting standard that governs it. */
export const DESIGN_TO_STANDARD: { design: string; standardId: ReportingStandardId; note: string }[] = [
  { design: 'systematic-review', standardId: 'prisma', note: 'Also for meta-analyses and scoping reviews (PRISMA-ScR).' },
  { design: 'rct', standardId: 'consort', note: 'Extensions exist for cluster, pilot, and non-inferiority trials.' },
  { design: 'cohort', standardId: 'strobe', note: 'STROBE covers cohort, case-control, and cross-sectional.' },
  { design: 'case-control', standardId: 'strobe', note: '' },
  { design: 'cross-sectional', standardId: 'strobe', note: '' },
  { design: 'survey', standardId: 'strobe', note: 'Consider survey-specific guidance (e.g. CROSS) as well.' },
  { design: 'qualitative', standardId: 'coreq', note: 'SRQR is an alternative for non-interview qualitative work.' },
  { design: 'case-study', standardId: 'coreq', note: '' },
  { design: 'prediction-model', standardId: 'tripod', note: '' },
  { design: 'guideline', standardId: 'agree', note: '' },
];
