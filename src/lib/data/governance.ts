/**
 * Codified AI / data governance canon.
 *
 * General, defensible governance dimensions aligned with widely used
 * frameworks (NIST AI RMF, OECD AI Principles, ISO/IEC 42001, the EU AI Act
 * risk tiers) and the responsible-AI-in-research principles in the ethics
 * canon. This complements — and does not reproduce — any organisation-specific
 * AI-governance Terms of Reference; the specific committee rules are applied by
 * the user in context.
 */

export interface RiskTier {
  tier: string;
  meaning: string;
  hrExamples: string;
  action: string;
}

/** Risk classification (EU AI Act-style), contextualised for HR/workforce use. */
export const RISK_TIERS: RiskTier[] = [
  {
    tier: 'Unacceptable',
    meaning: 'Practices that are prohibited or near-prohibited.',
    hrExamples: 'Social scoring of employees; emotion inference in the workplace; manipulative or deceptive systems.',
    action: 'Do not proceed. Escalate immediately.',
  },
  {
    tier: 'High-risk',
    meaning: 'Material effect on people’s rights, opportunities, or livelihoods.',
    hrExamples: 'AI in recruitment/selection, promotion, termination, pay, task allocation, performance evaluation, or monitoring.',
    action: 'Full governance review and committee approval required before deployment.',
  },
  {
    tier: 'Limited-risk',
    meaning: 'Transparency obligations apply.',
    hrExamples: 'Chatbots, AI-assisted content, summarisation where people should know AI was involved.',
    action: 'Disclose AI use; lightweight review; human able to verify outputs.',
  },
  {
    tier: 'Minimal-risk',
    meaning: 'Little or no risk to individuals.',
    hrExamples: 'Aggregate analytics, productivity tooling, internal research with no individual decisions.',
    action: 'Proceed under standard data-handling and responsible-use practice.',
  },
];

export interface GovernanceDimension {
  dimension: string;
  question: string;
  redFlags: string;
}

/** The dimensions a governance review must work through. */
export const GOVERNANCE_DIMENSIONS: GovernanceDimension[] = [
  { dimension: 'Purpose & proportionality', question: 'Is the problem clear, the AI/data use necessary, and the approach proportionate to the benefit?', redFlags: 'Solution looking for a problem; using AI because it is available; scope creep.' },
  { dimension: 'Lawful basis & consent', question: 'Is there a lawful basis for the data use, and informed/voluntary consent where required (esp. employee data)?', redFlags: 'No basis identified; consent under coercion; repurposed data.' },
  { dimension: 'Transparency & explainability', question: 'Can the system and its use be explained to those affected, in plain terms?', redFlags: 'Black box driving consequential decisions; undisclosed AI involvement.' },
  { dimension: 'Fairness & bias', question: 'Has it been tested for disparate impact and proxy discrimination across protected groups?', redFlags: 'No fairness testing; predictors that proxy protected characteristics; unexamined training data.' },
  { dimension: 'Human oversight & accountability', question: 'Is there meaningful human oversight and a named accountable owner?', redFlags: 'Automated decisions without review; no one accountable; rubber-stamp oversight.' },
  { dimension: 'Validity & performance', question: 'Is there evidence the system works, with known error rates and limits of use?', redFlags: 'No validation; performance claimed not measured; use beyond validated scope.' },
  { dimension: 'Privacy & data minimisation', question: 'Is only necessary data used, with retention limits and de-identification where possible?', redFlags: 'Collecting everything; indefinite retention; identifiable data without need.' },
  { dimension: 'Security', question: 'Are access controls, storage, and third-party/vendor handling adequate?', redFlags: 'Sensitive data to external models without authorisation; weak access control.' },
  { dimension: 'Contestability & redress', question: 'Can affected people question or appeal an outcome?', redFlags: 'No route to challenge; opaque or final automated decisions.' },
  { dimension: 'Monitoring & review', question: 'Is there ongoing monitoring for performance, drift, and harm, with a review cadence?', redFlags: 'Deploy-and-forget; no drift monitoring; no review date.' },
  { dimension: 'Documentation & approval', question: 'Are decisions documented (model card, DPIA) and the right approvals obtained?', redFlags: 'No record; no impact assessment; missing sign-off.' },
];

/** When to escalate to the AI-governance committee. */
export const ESCALATION_TRIGGERS = [
  'The use is High-risk or Unacceptable tier.',
  'Automated or AI-assisted decisions materially affect individuals (hiring, performance, pay, exit).',
  'Sensitive/special-category data (health, diversity) is involved.',
  'Personal or confidential data would be sent to an external/third-party AI service.',
  'The use is novel, or its risk tier is unclear.',
  'Fairness, validity, or oversight cannot be evidenced.',
];
