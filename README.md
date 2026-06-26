# research_mcp

> A research-institute-in-a-server. An MCP server that mirrors the skills and workflows of an industry-leading research institute — academic rigour and private-sector pragmatism — exposed to any MCP-capable client (Claude Desktop, Claude Code, Gemini, and others).

`research_mcp` encodes the **craft of research** as a set of reasoning tools, a curated knowledge base, and end-to-end workflows. It is grounded in a defensible canon of methodological authority (see [`SOURCE_AUTHORITY.md`](./SOURCE_AUTHORITY.md)) so that its guidance is principled and consistent, not improvised.

It runs **locally over stdio**, so it composes with tools already on your machine — `curl`/`wget` for retrieval and your installed Chrome (via Playwright) for JavaScript-heavy pages — and with free, keyless scholarly APIs (OpenAlex, Crossref, arXiv, OSF) plus Unpaywall for open-access full text. HTML and PDF are converted to text **in-process** (no `pandoc`/`pdftotext` required).

---

## Design philosophy

A great research institute does a handful of things exceptionally well, in sequence:

1. **Scopes** a fuzzy idea into a researchable question.
2. **Designs** a study fit for that question and its constraints.
3. **Instruments** the study (surveys, protocols, measures).
4. **Finds and appraises** the existing evidence.
5. **Synthesises** that evidence honestly.
6. **Analyses** new data with the right method and guards against fooling itself.
7. **Reviews** the work as a sceptical peer would.
8. **Governs** the work ethically and reproducibly.
9. **Translates** findings into action for decision-makers.

`research_mcp` provides a tool, a workflow, or both for each stage. The methodology core is **domain-agnostic** — it works for any field — with an optional **HR / people-analytics lens** that adds presets, workforce-survey templates, and a "translate findings into an HRLT or board brief" capability.

## Architecture

```
research_mcp (stdio MCP server, TypeScript)
├── tools/        reasoning skills (scope, design, appraise, synthesise, review, translate…)
├── resources/    the knowledge base (methodology canon, reporting standards, ethics)
├── prompts/      end-to-end workflows (systematic review, study-design sprint, evidence brief…)
└── lib/          codified canon, scholarly connectors, the retrieval ladder, and in-process extraction
```

- **Transport:** stdio (local-first). Retrieval uses an allow-listed `curl` → `wget` → headless-Chrome ladder; HTML/PDF are converted to text in-process (jsdom + Readability + Turndown; pdfjs).
- **Phase 1 (offline core):** pure knowledge-grounded reasoning. Zero external APIs, no keys, no network. Fully portable.
- **Phase 2 (connectors):** live literature search and retrieval via free scholarly APIs; citation graphs; BibTeX/CSL/RIS export; local PDF extraction.
- **Phase 3 (HR lens + polish):** people-analytics presets, practitioner translation, structured-output schemas, evals.

See [`PROJECT_PLAN.md`](./PROJECT_PLAN.md) for the full roadmap and the complete tool/resource/prompt catalogue.

## Status

✅ **Phases 1–3 complete.** The server runs and exposes **27 tools**, **4 workflow prompts**, and **11 readable canon resources**, with a regression test harness (`npm test`).

**Craft tools:** `scope-question` · `design-study` · `develop-instrument` · `plan-analysis` · `appraise-evidence` · `appraise-source` · `synthesise-evidence` · `check-reporting` · `peer-review` · `assess-ethics` · `translate-to-practice`

**Retrieval & discovery:** `fetch-url` (server-side retrieval, headless-Chrome tier) · `web-search` (open web) · `search-literature` (OpenAlex · Crossref · arXiv · OSF/SocArXiv/PsyArXiv) · `fetch-paper` (+ Unpaywall) · `extract-from-pdf` · `citation-graph` · `author-profile` · `export-bibliography` (BibTeX/RIS/CSL)

**Local integrations:** `zotero-search` · `zotero-save` · `vault-search` · `vault-read` · `vault-write-note` (Obsidian)

**HR / people-analytics lens:** `people-analytics-preset` · `workforce-survey-template` · `governance-check`

**Workflow prompts:** `study-design-sprint` · `systematic-review` · `evidence-brief` · `peer-review-pass`

**Resources:** `research://research-design` · `appraisal` · `reporting-standards` · `measurement` · `analysis` · `synthesis` · `ethics` · `source-hierarchy` · `practice-translation` · `hr-lens` · `governance`

The data tools (`search-literature`, `web-search`, `author-profile`, `citation-graph`) also return machine-readable `structuredContent`.

## Testing

```bash
npm test          # offline regression suite (CI-safe)
npm run test:online   # + live connector checks (network)
```

## Source-quality cadence

Discovery spans peer-reviewed literature *and* the open web, governed by a 7-tier [source-quality cadence](src/lib/data/source-hierarchy.ts): syntheses → peer-reviewed → preprints → official/primary documents → expert secondary → interested primary → general web. Results are ranked so cited, peer-reviewed work outranks zero-citation preprints, but the cadence descends legitimately for novel or fast-moving topics (e.g. an emerging AI legal matter) where primary documents and expert analysis outweigh thin academic evidence. `appraise-source` weighs any non-study source by provenance and interest.

## Configuration

Configuration is supplied via environment variables, or a **gitignored `.env`** in the project root — copy [`.env.example`](./.env.example) and fill it in. The server loads `.env` on startup (resolved relative to the project, so it works from any directory); anything already set in the environment or MCP-client config takes precedence. All variables are optional — the offline core needs none.

| Variable | Enables |
|----------|---------|
| `RESEARCH_MCP_OBSIDIAN_VAULT` | Path to an Obsidian vault → activates the `vault-*` tools |
| `RESEARCH_MCP_ZOTERO_URL` | Override the Zotero local API base (default `http://localhost:23119/api`) |
| `RESEARCH_MCP_CONTACT` | Email for scholarly-API "polite pools" and to enable the Unpaywall OA resolver |
| `RESEARCH_MCP_USER_AGENT` | Override the browser User-Agent used by `fetch-url` |
| `RESEARCH_MCP_CACHE_DIR` | Where retrieved files and API responses are cached |
| `RESEARCH_MCP_BRAVE_KEY` | Brave Search API key → reliable backend for `web-search` (free tier) |
| `RESEARCH_MCP_SEARXNG_URL` | A SearXNG instance URL → self-hosted backend for `web-search` |
| `RESEARCH_MCP_SEARCH_BACKEND` | Force `web-search` backend: `duckduckgo` (default, keyless best-effort), `brave`, or `searxng` |

> **Note on `web-search`:** keyless scraping (DuckDuckGo) is frequently bot-blocked from a server IP. For reliable server-side web search, set `RESEARCH_MCP_BRAVE_KEY` or `RESEARCH_MCP_SEARXNG_URL`; otherwise use the assistant's own web search for discovery and `fetch-url` to retrieve. Shadow libraries (e.g. LibGen) are deliberately **not** integrated; for paywalled works use Unpaywall OA, a `cookie_file` for entitled access, or interlibrary loan.

Zotero tools also require the Zotero 7+ desktop app running with its local API enabled.

## Quick start

```bash
git clone https://github.com/simonives/research_mcp.git
cd research_mcp
npm install
npm run build
npm start          # runs the server over stdio
```

Register with Claude Code (run from the repo root, or use an absolute path):

```bash
claude mcp add research -s user -- node "$(pwd)/dist/index.js"
```

Or add to a Claude Desktop / Gemini MCP config block pointing at `dist/index.js`. Reconnect/restart the client after registering or rebuilding so it picks up the latest tools.

## Knowledge integrity

This server makes claims about research methodology. When sources conflict, it resolves them using an explicit authority hierarchy documented in [`SOURCE_AUTHORITY.md`](./SOURCE_AUTHORITY.md). Contributions that enrich the knowledge base **must** follow that hierarchy.

## License

[MIT](./LICENSE) © 2026 Simon Ives
