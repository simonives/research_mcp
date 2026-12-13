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
    name: 'CONSORT 2025',
    scope: 'Randomised controlled trials',
    sections: [
      { section: 'Title & abstract', items: ['Title says the trial is randomised', 'Structured summary of design, methods, results and conclusions'] },
      {
        section: 'Open science',
        items: [
          'Registry name, identifier, URL and registration date',
          'Access to the protocol and statistical analysis plan',
          'Access to de-identified data, data dictionary, code and materials',
          'Funding and other support, with the funders\' role',
          'Authors\' financial and other conflicts of interest',
        ],
      },
      { section: 'Introduction', items: ['Scientific background and rationale', 'Objectives covering both benefits and harms'] },
      {
        section: 'Methods',
        items: [
          'Patient and public involvement (or a statement of none)',
          'Trial design, allocation ratio and framework (e.g. superiority, non-inferiority)',
          'Important changes after commencement, including non-prespecified outcomes or analyses, with reasons',
          'Settings and locations',
          'Eligibility criteria for participants',
          'Eligibility criteria for sites and intervention providers (if applicable)',
          'Intervention and comparator in replicable detail, with access to materials',
          'Prespecified primary and secondary outcomes: variable, analysis metric, aggregation and time point',
          'How harms were defined and assessed',
          'Sample size determination and all supporting assumptions',
          'Interim analyses and stopping guidelines',
          'Randomisation: who generated the sequence and by what method',
          'Randomisation: type and any restriction (stratification, blocking)',
          'Allocation concealment mechanism',
          'Implementation: whether enrolling and assigning staff could access the sequence',
          'Blinding: who was blinded after assignment',
          'Blinding: how it was achieved and how similar the interventions were',
          'Statistical methods for primary and secondary outcomes, including harms',
          'Who is included in each analysis, and in which group',
          'Handling of missing data',
          'Additional analyses (subgroup, sensitivity), prespecified versus post hoc',
        ],
      },
      {
        section: 'Results',
        items: [
          'Participant flow per group (randomised, treated, analysed), with diagram',
          'Losses and exclusions after randomisation, with reasons',
          'Recruitment and follow-up dates',
          'Why the trial ended or was stopped (if relevant)',
          'Intervention and comparator as actually delivered, including adherence and fidelity',
          'Concomitant care received in each group',
          'Baseline demographic and clinical table by group',
          'Each outcome by group: numbers analysed and available, result, effect size and precision (absolute and relative for binary)',
          'All harms or unintended events per group',
          'Other analyses, prespecified versus post hoc',
        ],
      },
      {
        section: 'Discussion',
        items: [
          'Interpretation balancing benefits and harms against other evidence',
          'Limitations: bias, imprecision, generalisability, multiplicity (if relevant)',
        ],
      },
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
    name: 'TRIPOD+AI',
    scope: 'Prediction-model development and evaluation studies, using regression or machine learning',
    sections: [
      {
        section: 'Title & abstract',
        items: ['Title names development and/or evaluation, target population and predicted outcome', 'Abstract follows TRIPOD+AI for Abstracts'],
      },
      {
        section: 'Introduction',
        items: [
          'Healthcare context (diagnostic or prognostic), rationale and existing models',
          'Target population, intended purpose in the care pathway and intended users',
          'Known health inequalities between sociodemographic groups',
          'Objectives, stating development, evaluation or both',
        ],
      },
      {
        section: 'Methods',
        items: [
          'Data sources for development and evaluation, rationale and representativeness',
          'Dates of accrual and end of follow-up',
          'Study setting, number and location of centres',
          'Eligibility criteria',
          'Treatments received and how they were handled (if relevant)',
          'Pre-processing and quality checks, and whether alike across sociodemographic groups',
          'Outcome definition, time horizon, assessment, rationale and consistency across groups',
          'Qualifications and demographics of outcome assessors (if subjective)',
          'Blinding of outcome assessment',
          'Choice and pre-selection of initial predictors (development)',
          'Predictor definitions, timing of measurement and blinding',
          'Qualifications and demographics of predictor assessors (if subjective)',
          'Study size and its justification, separately for development and evaluation',
          'Missing-data handling and reasons for omitting data',
          'Data use and partitioning (development)',
          'Handling of predictors: functional form, rescaling, transformation (development)',
          'Model type, rationale, building steps, hyperparameter tuning and internal validation (development)',
          'Heterogeneity across clusters',
          'Performance measures and plots (discrimination, calibration, clinical utility), with rationale',
          'Model updating arising from evaluation (evaluation)',
          'How predictions were calculated (evaluation)',
          'Class-imbalance methods and any recalibration',
          'Approaches to model fairness and their rationale',
          'Model output and how classification thresholds were chosen (development)',
          'Differences between development and evaluation data',
          'Ethics approval and participant consent or waiver',
        ],
      },
      {
        section: 'Open science & involvement',
        items: [
          'Funding and the funders\' role',
          'Conflicts of interest of all authors',
          'Protocol access, or a statement that none was prepared',
          'Registration details, or a statement of non-registration',
          'Availability of study data',
          'Availability of analytical code',
          'Patient and public involvement (or a statement of none)',
        ],
      },
      {
        section: 'Results',
        items: [
          'Participant flow, outcome counts and follow-up',
          'Characteristics overall and by source or setting, including missing data and demographic differences',
          'Predictor and outcome distributions compared with development data (evaluation)',
          'Participants and outcome events in each analysis',
          'Full model specification and access restrictions (development)',
          'Performance with confidence intervals, including key subgroups',
          'Heterogeneity in performance across clusters (if examined)',
          'Results of model updating (evaluation)',
        ],
      },
      {
        section: 'Discussion',
        items: [
          'Overall interpretation, including fairness, against objectives and prior studies',
          'Limitations and their effect on bias, uncertainty and generalisability',
          'Handling of poor or unavailable input data at implementation (development)',
          'User interaction and expertise required (development)',
          'Next steps for research on applicability and generalisability',
        ],
      },
    ],
  },
  'prisma-scr': {
    id: 'prisma-scr',
    name: 'PRISMA-ScR',
    scope: 'Scoping reviews',
    sections: [
      { section: 'Title & abstract', items: ['Identified as a scoping review', 'Structured summary tied to the review questions'] },
      {
        section: 'Introduction',
        items: ['Rationale, including why a scoping approach fits', 'Questions and objectives with key elements (e.g. population, concept, context)'],
      },
      {
        section: 'Methods',
        items: [
          'Protocol existence, access and registration',
          'Eligibility criteria for sources of evidence, with rationale',
          'Information sources and date of the latest search',
          'Full electronic search strategy for at least one database',
          'Selection process (screening and eligibility)',
          'Data charting methods',
          'Data items, assumptions and simplifications',
          'Critical appraisal of sources: rationale, methods and use (if done)',
          'Handling and summarising of charted data',
        ],
      },
      {
        section: 'Results',
        items: [
          'Numbers screened, assessed and included, with exclusion reasons (ideally a flow diagram)',
          'Characteristics of each source, with citations',
          'Critical appraisal results (if done)',
          'Charted data for each source',
          'Synthesis of charted results against the questions',
        ],
      },
      {
        section: 'Discussion',
        items: [
          'Summary of evidence and relevance to key groups',
          'Limitations of the review process',
          'Conclusions, implications and next steps',
        ],
      },
      { section: 'Other', items: ['Funding of included sources and of the review, and the funders\' role'] },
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
  { design: 'systematic-review', standardId: 'prisma', note: 'Also for meta-analyses. Scoping reviews use PRISMA-ScR.' },
  { design: 'scoping-review', standardId: 'prisma-scr', note: '' },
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
