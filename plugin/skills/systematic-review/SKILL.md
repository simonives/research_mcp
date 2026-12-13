---
name: systematic-review
description: Use when running a systematic review end to end. Covers protocol, search, screening, appraisal of each study, synthesis, certainty rating and a PRISMA-compliant write-up with the research_mcp tools.
---

# Systematic review

## Inputs

- **Review question** (required).
- **Scope** (optional): inclusion and exclusion criteria, time window, sources to prioritise.

## Workflow

Conduct the review with the research_mcp tools. Be transparent and reproducible at every step; record numbers for a PRISMA flow diagram.

1. **Protocol.** Call `synthesise-evidence` (no studies yet) to fix the review type, eligibility criteria and pipeline. Optionally `zotero-search` to see what is already in the library.
2. **Search.** Call `search-literature` (with year and open-access filters) for the candidate set; use `citation-graph` to snowball seminal and follow-on work. Record counts at each stage.
3. **Retrieve and screen.** Use `fetch-paper` and `extract-from-pdf` (and `fetch-url` for blocked-but-entitled sources) to obtain full text; apply eligibility to title and abstract, then full text, logging exclusions with reasons.
4. **Appraise.** Call `appraise-evidence` on each included study for risk of bias.
5. **Synthesise.** Call `synthesise-evidence` with the included studies: evidence table, heterogeneity, synthesis method and GRADE certainty.
6. **Report and capture.** Call `check-reporting` (study_type: systematic-review) to validate against PRISMA; `export-bibliography` for the reference list and `zotero-save` to retain key studies.

`zotero-search` and `zotero-save` need the local server. Without it, say so and carry on.

## Deliverable

A structured review: background, methods (with search strategy), PRISMA flow, evidence table, risk-of-bias summary, synthesis, certainty of evidence, limitations, and conclusions with implications for practice and research.
