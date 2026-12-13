---
name: evidence-brief
description: Use when a decision needs the best available evidence quickly, not an exhaustive review. Runs a rapid evidence assessment with the research_mcp tools and ends in a brief for decision-makers.
---

# Evidence brief (rapid review)

## Inputs

- **Question** (required): the practical or decision question to answer.
- **Audience** (optional): `executive` (default), `board`, `hrlt`, `line-managers` or `general`.
- **Decision** (optional): the specific decision the brief must inform.

## Workflow

Be rigorous but time-boxed. State the limits of a rapid review (it trades comprehensiveness for speed) and do not overclaim.

1. **Gather.** Call `search-literature` (favour recent reviews and highly cited work) to find the best sources; use `fetch-paper` or `extract-from-pdf` for full text where needed.
2. **Weight.** Call `appraise-evidence` on the key sources; prioritise the strongest evidence and note the weak.
3. **Synthesise.** Call `synthesise-evidence` (review_type: rapid) for a concise, honest synthesis with a certainty judgement.
4. **Translate.** Call `translate-to-practice` with the chosen audience and decision (if given) to produce the brief.

## Deliverable

A one-page evidence brief: bottom line up front, recommendation, the few findings that matter (each with a confidence label), implications, recommended actions, caveats, and a single clear ask.
