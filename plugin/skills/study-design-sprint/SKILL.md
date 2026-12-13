---
name: study-design-sprint
description: Use when taking a raw research idea to a defensible study plan. Scopes the question, chooses a design, builds the instrument, plans the analysis and pre-checks ethics with the research_mcp tools.
---

# Study design sprint

## Inputs

- **Idea** (required): the research idea or question to develop.
- **Context** (optional): field, constraints, the decision the study informs, or population.

## Workflow

Run the steps in order with the research_mcp tools. After each step, briefly summarise the decision before moving on, and carry its output into the next step.

1. **Scope.** Call `scope-question` with the idea. Settle on the single best researchable question.
2. **Design.** Call `design-study` with that question and any constraints. Choose a design and name the live validity threats.
3. **Instrument.** Call `develop-instrument` for the key measures or the interview protocol the design needs.
4. **Analysis.** Call `plan-analysis` to fix the (pre-registerable) analysis strategy.
5. **Ethics.** Call `assess-ethics` as a pre-study check; resolve any blocking issues.

## Deliverable

Produce a concise **study protocol**: question, design with rationale, sampling, instruments, analysis plan, ethical considerations and approvals, and the top risks with mitigations. End with the single biggest threat to the study and how the design handles it.
