# research_mcp — Project Plan

**Owner:** Simon Ives · **Created:** 2026-06-26 · **Status:** Planning → Phase 1

This is the build roadmap for `research_mcp`: an MCP server that mirrors the skills and workflows of an industry-leading research institute. It is **local-first (stdio)**, **domain-agnostic at the core** with an **optional HR / people-analytics lens**, and shipped in three phases. Architecture and conventions mirror the existing `copywriting-agency-mcp` (TypeScript · `@modelcontextprotocol/sdk` · `zod` · `tools`/`resources`/`prompts`/`lib`).

---

## 1. Goals & non-goals

**Goals**
- Encode the full research lifecycle (scope → design → instrument → find → appraise → synthesise → analyse → review → govern → translate) as composable tools and workflows.
- Be *principled*: every recommendation traceable to the canon in [`SOURCE_AUTHORITY.md`](./SOURCE_AUTHORITY.md).
- Be *useful offline first*, then powerful online via free scholarly connectors.
- Feel native to Simon's role without limiting novel cross-domain use.

**Non-goals**
- Not a paywalled-database client (no Scopus/Web of Science keys required).
- Not a statistics engine — it advises on and reasons about analysis; it composes with local tools (R/Python, `pdftotext`, `pandoc`) rather than reimplementing them.
- Not a replacement for human ethical/peer judgement — it scaffolds it.

---

## 2. Architecture

- **Language/stack:** TypeScript, `@modelcontextprotocol/sdk` ^1.x, `zod`. `type: module`, build via `tsc`, dev via `tsx`. Mirrors `copywriting-agency-mcp`.
- **Transport:** stdio (local). Designed to run on Simon's machine(s).
- **Local-tool bridge:** `src/lib/shell.ts` — a guarded subprocess wrapper with an **allowlist** (`curl`, `wget`, `git`, `rg`, and an optional headless-Chrome launch), timeouts, and output caps. No arbitrary shell; argument arrays only, never string interpolation. This is what lets the server retrieve and process web content using what's already on the machine.
- **Local-first retrieval (key design goal):** the server reproduces *Simon's own access*, not a generic crawler's. Because it runs locally, every request carries his IP / VPN / network position (unlocking IP-gated journals, intranets, allowlisted endpoints). Requests use a real browser User-Agent + headers and an optional cookie jar. See §3.1 for the retrieval ladder.
- **In-process content extraction (no brew installs):** HTML→Markdown via `@mozilla/readability` + `turndown`; PDF text via a JS PDF library. `pandoc`/`pdftotext` are *optional* accelerators if present, never required — keeps the server self-contained and portable like `copywriting-agency-mcp`.
- **Structured output:** tools return both human-readable text **and** `structuredContent` against a declared `outputSchema` where it adds value (e.g. evidence tables, appraisal scorecards).
- **Annotations:** `readOnlyHint` on all reasoning tools; network/file-touching tools annotated accordingly.

```
src/
├── index.ts                 # server bootstrap, registers tools/resources/prompts
├── logger.ts                # stderr logger (stdout is reserved for MCP)
├── tools/                   # one file per tool + index.ts registrar
├── resources/               # knowledge base served as MCP resources + index.ts
├── prompts/                 # workflow templates + index.ts
└── lib/
    ├── types.ts
    ├── shell.ts             # guarded local-tool access (allowlist + timeouts)
    ├── fetch.ts             # retrieval ladder (curl → wget → headless Chrome)
    ├── extract.ts           # in-process HTML/PDF → clean Markdown
    ├── integrations/        # zotero (local API/SQLite), obsidian (vault), calendar
    ├── connectors/          # OpenAlex, Crossref, S2, arXiv, Unpaywall (scholarly APIs)
    └── data/                # codified methodology knowledge (canon → structured data)
```

---

## 3. Tool catalogue

### 3.1 Retrieval (Phase 1) — server-side web access that mirrors the user

The server's defining capability: fetch web content **as Simon would**, not as a blockable crawler. A single tool with a progressive ladder — try the cheapest method, escalate only when blocked.

| Tier | Method | When used |
|------|--------|-----------|
| A | `curl` (built-in) with real browser UA/headers, redirects, gzip | Static pages, JSON APIs, most endpoints. Default. |
| B | `wget` | Recursive fetch / mirroring a set of pages. |
| C | Headless Chrome via Playwright (uses installed Chrome) | JS-rendered or bot-protected (Cloudflare/Akamai) pages. Optional dep, lazy-loaded only on A/B failure. |
| D | Reader-extraction fallback | Hostile pages of last resort. |

| Tool | Purpose |
|------|---------|
| `fetch_url` | Retrieve one or more URLs server-side via the ladder above; return cleaned Markdown (+ raw on request). Optional cookie jar for session-gated content. Scheme allowlist (http/https/file), timeouts, size caps, configurable robots policy. |

> **Discovery vs retrieval:** Claude's own `WebSearch` discovers candidate URLs; `fetch_url` retrieves the ones a direct client would be blocked from. The two compose.

### Phase 1 — Research craft (offline, zero deps)

| Tool | Purpose | Grounded in (tier) |
|------|---------|--------------------|
| `scope_question` | Turn a fuzzy idea into researchable questions; apply FINER & PICO/PICOC; surface constructs, assumptions, scope boundaries. | Creswell (1) |
| `design_study` | Recommend a fit-for-purpose design (RCT, quasi-exp, cohort, case study, survey, mixed); enumerate validity threats and sampling strategy. | Shadish/Cook/Campbell, Pearl (1) |
| `develop_instrument` | Draft/critique surveys, interview protocols, and measures; item writing, response scales, reliability/validity plan, bias avoidance. | DeVellis, Dillman, Braun & Clarke (3) |
| `appraise_evidence` | Critically appraise a single study: design quality, risk of bias, GRADE certainty, applicability. Returns a structured scorecard. | Cochrane, GRADE (2) |
| `synthesise_evidence` | Structure a synthesis across studies: aggregative vs configurative, evidence tables, heterogeneity, gap analysis. | Gough/Oliver/Thomas, Cochrane (2) |
| `plan_analysis` | Recommend analysis approach and assumptions; effect sizes & CIs over bare p-values; qualitative coding strategy; guard against p-hacking/HARKing. | Gelman & Hill, ASA statement (4) |
| `peer_review` | Simulate rigorous, constructive peer review: methodological critique, threats, reproducibility, fit to reporting standard. | Tiers 1–4 |
| `check_reporting` | Validate a draft against the correct checklist (PRISMA/CONSORT/STROBE/COREQ/AGREE/TRIPOD); itemised pass/gap report. | Tier 2 |
| `assess_ethics` | Research-ethics & responsible-research review (Belmont, Helsinki, data governance, AI-use disclosure). | Tier 5 |
| `translate_to_practice` | Convert findings into a decision-maker brief (exec summary, BLUF, confidence, "so what / now what"). HR-lens aware. | EBMgt (HR lens) |

### Phase 2 — Connectors (live, local-tool assisted)

| Tool | Purpose | Source |
|------|---------|--------|
| `search_literature` | Query free scholarly indexes; filters (year, open-access, type); paginated, concise results. | OpenAlex · Semantic Scholar · Crossref · arXiv |
| `fetch_paper` | Resolve a work to metadata + open-access full text; download via the retrieval ladder; extract text **in-process** (§2). | Unpaywall · arXiv |
| `citation_graph` | Forward/backward citations and co-citation neighbourhoods for a seed work. | OpenAlex · Semantic Scholar |
| `author_profile` | Researcher works, metrics, and affiliations. | OpenAlex |
| `export_bibliography` | Emit a reference set as BibTeX / CSL-JSON / RIS. | Crossref metadata |
| `extract_from_pdf` | Pull text/tables from a local PDF for appraisal/extraction (in-process; composes with the `pdf` skill). | local |

### 3.2 Local integrations (Phase 2) — the research stack on Simon's machine

All local, all optional-by-config — no cloud connector required. This is what turns the server into a working research environment.

| Integration | Tools | Notes |
|-------------|-------|-------|
| **Zotero** (confirmed) | `zotero_search`, `zotero_get_item`, `zotero_add_item`, feeds `export_bibliography` | Reads the local Zotero API (`localhost:23119`) / `zotero.sqlite`. "What's already in my library on X?", reuse citation keys, write back new references. |
| **Obsidian** (planned, not mandatory) | `vault_search`, `vault_read`, `vault_write_note` | Points at a Markdown vault path when configured (Simon revisits Obsidian next FY). Writes evidence tables, lit notes, and linked references as Markdown. Inert until a vault path is set. |
| **Google Calendar** (connector) | composes via Claude connector | Research-project cadence and milestones; reuses existing Google auth. |
| **Google Drive + Gmail** (connectors) | compose via Claude connectors | Corpus in/out (Drive); brief dissemination & collaborator correspondence (Gmail). |

### Phase 3 — HR / people-analytics lens

| Tool | Purpose |
|------|---------|
| `people_analytics_preset` | Apply workforce-research presets (engagement, attrition, selection validity, DEI measurement) to `design_study`/`develop_instrument`. |
| `workforce_survey_template` | Generate validated-style employee survey blocks with known psychometric grounding. |
| `governance_check` | Cross-check a study's AI/data use against responsible-AI-in-research principles (ties to the BHP HR AI Governance Committee ToR). |

---

## 4. Resources (knowledge base)

Served as MCP resources so clients can read the canon directly:

- `methodology/research-design`, `methodology/causal-inference`
- `methodology/qualitative`, `methodology/measurement-psychometrics`
- `methodology/survey-methodology`
- `statistics/quantitative-analysis`
- `evidence/systematic-review`, `evidence/grade-certainty`
- `reporting-standards/{prisma,consort,strobe,coreq,agree,tripod}`
- `ethics-governance/{belmont,helsinki,integrity,open-science,responsible-ai}`
- `hr-lens/people-analytics` (domain layer)

Each resource is backed by a structured data file in `src/lib/data/` distilled from the canon — not prose dumps, but checklists, decision criteria, and threat catalogues the tools can reason over.

## 5. Prompts (end-to-end workflows)

- `systematic-review` — protocol → search → screen → appraise → synthesise → PRISMA report.
- `study-design-sprint` — question → design → instrument → analysis plan → ethics pre-check.
- `evidence-brief` — rapid evidence assessment → decision-maker brief (rapid review).
- `peer-review-pass` — full manuscript review against the right standard.
- `replication-audit` — reproducibility/robustness interrogation of a study.
- `people-analytics-study` *(HR lens)* — workforce question → method → survey → analysis plan → HRLT/board brief.

---

## 6. Phased delivery

**Phase 0 — Scaffolding (this commit)**
- Repo hygiene: README, LICENSE, .gitignore, SOURCE_AUTHORITY, CONTRIBUTING, this plan. ✅

**Phase 1 — Core craft + retrieval (MVP)**
1. `package.json`, `tsconfig.json`, server bootstrap (`index.ts`, `logger.ts`), `lib/types.ts`.
2. Retrieval foundation: `lib/shell.ts` guarded bridge, `lib/fetch.ts` ladder (curl → wget → headless Chrome), `lib/extract.ts` in-process HTML/PDF → Markdown. Ship the `fetch_url` tool.
3. Codify Tier 1–2 canon into `lib/data/` (design, validity threats, GRADE, reporting checklists).
4. Implement craft tools: `scope_question`, `design_study`, `appraise_evidence`, `check_reporting`, `peer_review`, `translate_to_practice`.
5. Implement `develop_instrument`, `synthesise_evidence`, `plan_analysis`, `assess_ethics`.
6. Resources + prompts for the above. Register and smoke-test in Claude Code.
- **Exit criteria:** `fetch_url` retrieves a JS/bot-protected page that a direct client is blocked from; `study-design-sprint` and `peer-review-pass` run end-to-end.

**Phase 2 — Scholarly connectors + local integrations**
1. `lib/connectors/` for OpenAlex → Crossref → Semantic Scholar → arXiv → Unpaywall (on-disk cache to `.cache/`; simple synchronous calls — no async pooling yet).
2. Tools: `search_literature`, `fetch_paper`, `citation_graph`, `author_profile`, `export_bibliography`, `extract_from_pdf`.
3. `lib/integrations/zotero.ts` — local library search / read / write-back, wired to `export_bibliography`.
4. `lib/integrations/obsidian.ts` — Markdown vault read/write (inert until a vault path is configured).
5. Wire `systematic-review` and `evidence-brief` to live search + Zotero.
- **Exit criteria:** literature search → fetch → appraise → Zotero/BibTeX round-trip.

**Phase 3 — HR lens + hardening**
1. People-analytics presets, survey templates, `governance_check`.
2. `outputSchema`/`structuredContent` across high-value tools.
3. Evaluation harness (see §7); README usage docs; v1.0.0 tag.

---

## 7. Quality & evaluation

- Use the **mcp-builder** skill's evaluation approach: author task-based evals (XML question/answer pairs) per tool and run them against the server.
- `code-review` and `security-review` skills on each phase's diff (the shell bridge especially).
- Keep `stdout` clean (MCP protocol only); all logging to `stderr` via `logger.ts`.

## 8. Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Shelling out to local tools is a security surface. | Strict binary allowlist, no shell interpolation, argument arrays only, timeouts, output caps. Security-review the bridge. |
| Scholarly APIs rate-limit / change. | On-disk cache, graceful fallback across providers, OpenAlex as primary (generous limits). Add a contact email only if/when published. |
| Server-side retrieval could be abused to over-crawl. | Scheme allowlist, per-host rate limit, timeouts, size caps, configurable robots policy. Retrieval is for resources Simon is entitled to access himself. |
| Methodology guidance drifts into opinion. | Everything cited to `SOURCE_AUTHORITY.md`; conflicts resolved by tier. |
| Scope creep into a full stats engine. | Non-goal §1; tools advise and compose with R/Python rather than reimplement. |

## 9. Decisions & status (settled 2026-06-26)

- **License:** MIT (vs ISC in the copywriting repo). ✅
- **Visibility:** GitHub repo set **private**. ✅
- **Distribution:** local-only for now; revisit npm/remote if published later. ✅
- **Architecture:** simple synchronous, mirroring `copywriting-agency-mcp` — no low-latency/async pooling yet. ✅
- **Retrieval:** local-first ladder (curl → wget → headless Chrome), in-process extraction, no `pandoc`/`pdftotext` dependency. ✅
- **Reference manager:** Zotero local bridge (Phase 2). ✅
- **Note-taking:** Obsidian vault integration planned but optional/inert until configured (Simon revisits next FY). ✅
- **Connectors to compose with:** Google Drive, Gmail, Google Calendar. Webex dropped. ✅
- **Deferred:** API contact email (only needed if published).
