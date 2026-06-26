/**
 * Codified source-quality cadence.
 *
 * A provenance hierarchy for *where information comes from* — complementing
 * the methodology canon (which governs *how* studies are judged). The
 * principle: prefer the highest-quality evidence, but descend the tiers
 * legitimately when the literature is thin (novel or fast-moving topics),
 * always labelling provenance, interest, and recency, and tracing claims
 * upward to the most authoritative available source.
 *
 * Credibility checks follow CRAAP (Currency, Relevance, Authority, Accuracy,
 * Purpose) and SIFT (Stop, Investigate, Find better coverage, Trace to origin).
 */

export interface SourceTier {
  tier: number;
  name: string;
  examples: string;
  trust: string;
}

export const SOURCE_TIERS: SourceTier[] = [
  {
    tier: 1,
    name: 'Evidence syntheses',
    examples: 'Systematic reviews, meta-analyses, evidence-based guidelines, HTA reports.',
    trust: 'Highest for "what does the evidence say"; inherits the rigour of its methods (check with appraise-evidence).',
  },
  {
    tier: 2,
    name: 'Peer-reviewed primary research',
    examples: 'Journal articles, registered reports, peer-reviewed conference papers.',
    trust: 'Strong, but appraise the individual study — peer review is a filter, not a guarantee.',
  },
  {
    tier: 3,
    name: 'Preprints & working papers',
    examples: 'arXiv, SocArXiv, PsyArXiv, SSRN, NBER, OSF; non-reviewed conference proceedings.',
    trust: 'Timely but NOT yet peer-reviewed — judge the methods directly; treat findings as provisional.',
  },
  {
    tier: 4,
    name: 'Official & primary documents',
    examples: 'Legislation, case law, regulator and standards guidance, official statistics, company filings (e.g. 10-K), patents, datasets.',
    trust: 'Authoritative for facts within their remit; often the BEST source for novel legal/regulatory questions.',
  },
  {
    tier: 5,
    name: 'Expert secondary analysis',
    examples: 'Think tanks, analyst firms (Gartner, Forrester), professional bodies, reputable journalism, textbooks.',
    trust: 'Useful synthesis and timely framing; check independence, funding, and whether claims trace to primary sources.',
  },
  {
    tier: 6,
    name: 'Interested primary sources',
    examples: 'Corporate press releases, vendor whitepapers, marketing, advocacy/lobbying, self-published expert blogs.',
    trust: 'Legitimate evidence of the organisation\'s OWN position or claims — use, but label the promotional/advocacy interest.',
  },
  {
    tier: 7,
    name: 'Unvetted / general web',
    examples: 'Forums, social media, anonymous or undated content, unattributed AI-generated text.',
    trust: 'Orientation and lead-generation only; verify every claim against a higher tier before relying on it.',
  },
];

/** CRAAP credibility dimensions. */
export const CREDIBILITY_DIMENSIONS = [
  { dimension: 'Currency', prompt: 'How recent is it, and does recency matter for this claim (fast-moving vs settled)?' },
  { dimension: 'Relevance', prompt: 'Does it actually address the question, at the needed depth and specificity?' },
  { dimension: 'Authority', prompt: 'Who is the author/publisher? Credentials, peer review, citation, institutional standing?' },
  { dimension: 'Accuracy', prompt: 'Is it evidenced, verifiable, and corroborated elsewhere? Are the methods sound?' },
  { dimension: 'Purpose', prompt: 'Why does it exist — to inform, persuade, or sell? Any conflict of interest?' },
];

/** SIFT moves (Caulfield) for fast lateral verification. */
export const SIFT_MOVES = [
  { move: 'Stop', prompt: 'Pause before trusting or citing — do you know the source and its reliability?' },
  { move: 'Investigate the source', prompt: 'Who is behind it? What is their expertise and agenda? (Read laterally — what do others say about them.)' },
  { move: 'Find better coverage', prompt: 'Is there a higher-tier or independent source for the same claim? Prefer it.' },
  { move: 'Trace to the original', prompt: 'Follow quotes, statistics, and media back to their original context — secondary reports distort.' },
];

/** How to apply the cadence. */
export const CADENCE_PRINCIPLES = [
  'Start at the highest tier the question supports; descend only as far as needed.',
  'Match the cadence to topic maturity — for novel legal/regulatory or emerging-tech questions, Tier 4 (primary documents) and Tier 5 (expert analysis) often outrank thin or absent Tier 1–2 evidence.',
  'Never silently mix tiers: label every source with its tier, its interest/bias, and its recency.',
  'Trace claims upward — cite the most authoritative source that actually supports the claim, not the blog that repeated it.',
  'Triangulate: a claim corroborated across independent sources and tiers is stronger than any single source.',
  'Be explicit about uncertainty when the best available evidence is low-tier.',
];

/** Plain-language weight to assign a source after appraisal. */
export const SOURCE_WEIGHTS = [
  { weight: 'High', meaning: 'Authoritative and well-evidenced; can anchor a conclusion.' },
  { weight: 'Moderate', meaning: 'Useful with caveats; corroborate before relying on it.' },
  { weight: 'Low', meaning: 'Weak or interested; cite only as illustration or for the source\'s own position.' },
  { weight: 'Orientation only', meaning: 'Use to find leads; do not cite as evidence — verify upward first.' },
] as const;
