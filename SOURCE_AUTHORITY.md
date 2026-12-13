# Source Authority & Conflict Resolution

This document establishes the hierarchy of authority when source materials conflict. All contributors to `research_mcp` must follow these rules when enriching the server's knowledge base. The goal is a server whose guidance is **principled and consistent**, not improvised — when two respected sources disagree, the server must resolve the disagreement the same way every time.

## How to use this document

- When adding knowledge to `src/resources/` or `src/lib/`, cite the source and its tier.
- When two sources conflict, the **higher tier wins**. Within a tier, the earlier-listed source wins.
- Cross-cutting **governing** sources (Tier 5) constrain all other tiers: no methodological convenience overrides research ethics or integrity.
- The **HR lens** supplement (below) applies *only* within the optional people-analytics layer and never overrides the universal core.

---

## Authority Hierarchy

### Tier 1 — Research Design & Causal Inference (Binding)

The shape of the study determines what can be claimed. These govern design and inference.

1. **Experimental and Quasi-Experimental Designs for Generalized Causal Inference** — Shadish, Cook & Campbell. *Primary authority on internal/external validity and threats to validity.*
2. **Research Design: Qualitative, Quantitative, and Mixed Methods Approaches** — John W. Creswell & J. David Creswell. *Primary authority on choosing and structuring an approach.*
3. **Causality / The Book of Why** — Judea Pearl. *Authority on causal structure, confounding, and what "cause" means.*
4. **Mostly Harmless Econometrics** — Angrist & Pischke. *Authority on identification strategies for observational causal inference.*

### Tier 2 — Evidence Synthesis & Reporting Standards (Authoritative)

How evidence is aggregated and reported. These are largely consensus standards and are treated as near-binding.

5. **Cochrane Handbook for Systematic Reviews of Interventions** — Higgins et al. *Primary authority on systematic review conduct and risk-of-bias assessment.*
6. **PRISMA 2020** — Page et al. *Reporting standard for systematic reviews and meta-analyses.*
7. **GRADE** — Guyatt et al. *Authority on rating certainty of a body of evidence.*
8. **CONSORT 2025 / STROBE / COREQ / AGREE II / TRIPOD+AI** — design-specific reporting checklists (trials / observational / qualitative / guidelines / prediction models).
9. **An Introduction to Systematic Reviews** — Gough, Oliver & Thomas. *Authority on configurative vs. aggregative synthesis.*

### Tier 3 — Measurement & Methods (Domain-Specific)

How constructs are measured and data are collected.

10. **Scale Development: Theory and Applications** — Robert DeVellis. *Primary authority on measure construction.*
11. **Psychometric Theory** — Nunnally & Bernstein. *Authority on reliability and validity theory.*
12. **Internet, Phone, Mail, and Mixed-Mode Surveys: The Tailored Design Method** — Don Dillman. *Primary survey-methodology authority.*
13. **Survey Methodology** — Groves et al. *Authority on total survey error.*
14. **Using Thematic Analysis in Psychology** — Braun & Clarke. *Primary qualitative-coding authority.*
15. **Qualitative Data Analysis: A Methods Sourcebook** — Miles, Huberman & Saldaña. *Authority on qualitative analysis structure.*
16. **Constructing Grounded Theory** — Kathy Charmaz. *Authority on grounded-theory method.*
17. **Case Study Research and Applications** — Robert K. Yin. *Authority on case-study design.*

### Tier 4 — Statistics & Analysis (Supporting)

How quantitative data are analysed and interpreted.

18. **Data Analysis Using Regression and Multilevel/Hierarchical Models** — Gelman & Hill. *Primary applied-statistics authority.*
19. **Discovering Statistics Using IBM SPSS / R** — Andy Field. *Authority on applied test selection and assumptions.*
20. **The ASA Statement on p-values** — Wasserstein & Lazar. *Binding constraint on inferential claims: significance ≠ importance; p-values do not measure effect size or truth of a hypothesis.*
21. **Statistical Methods in Psychology Journals (APA Task Force)** — Wilkinson et al. *Authority on reporting effect sizes and confidence intervals.*

### Tier 5 — Ethics, Integrity & Open Science (Governing — cross-cutting)

These constrain **all** tiers above. A methodological choice that violates these is invalid regardless of its statistical or design merits.

22. **The Belmont Report** — respect for persons, beneficence, justice. *Foundational human-subjects ethics.*
23. **Declaration of Helsinki** — ethical principles for research involving humans.
24. **Singapore Statement on Research Integrity** — honesty, accountability, professional courtesy, stewardship.
25. **TOP Guidelines (Transparency and Openness Promotion)** — Nosek et al. *Pre-registration, open data/materials, reproducibility.*
26. **FAIR Data Principles** — Findable, Accessible, Interoperable, Reusable. *Data stewardship.*
27. **Responsible AI in research** — where AI is used in the research process itself (synthesis, coding, drafting), disclose it and keep a human accountable. *Aligns with the user's organisational AI-governance commitments.*

---

## HR / People-Analytics Lens (Supplement)

Applies **only** within the optional HR lens. Does not override the universal core; it specialises it.

- **Evidence-Based Management** — Rousseau; Barends & Rousseau. *Translating evidence into managerial practice; the four sources of evidence.*
- **SIOP Principles for the Validation and Use of Personnel Selection Procedures** — measurement and fairness in selection.
- **CIPD evidence-based practice guidance** — practitioner-facing research standards.
- **Handbook of Employee Selection / people-analytics literature** (Ployhart and colleagues) — workforce-specific measurement and analytics.

---

## Adding or changing sources

1. Identify the correct tier and the source's scope.
2. If it conflicts with an existing higher-tier source, the higher tier prevails — document the tension in the relevant resource file rather than silently overriding.
3. Prefer primary methodological texts and consensus reporting standards over secondary summaries.
4. Record the addition here before codifying it in `src/`.
