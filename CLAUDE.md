# research_mcp Instructions

TypeScript (ES module) MCP server providing research-methodology tools, scholarly retrieval, and workflow skills across two profiles (`server` over Streamable HTTP and `local` over stdio). Inherits global rules from `~/.claude/CLAUDE.md`.

## Commands
- Install: `npm install`
- Dev run: `npm run dev` (`tsx src/index.ts`)
- Typecheck: `npm run typecheck` (`tsc --noEmit`)
- Unit tests: `npm run test:unit` (`node --import tsx --test test/*.test.ts`)
- Build: `npm run build` (`tsc`)
- Full offline test suite: `npm test` (`npm run test:unit && npm run build && node scripts/smoke-test.mjs`)
- Online smoke test: `npm run test:online` (hits external scholarly APIs; run only when explicitly needed)
- Start built server: `npm start` (`node dist/index.js`)

## Conventions & Gotchas
- **Profile required:** `RESEARCH_MCP_PROFILE` (`server` or `local`) must be set; the process refuses to start without it.
- **Keep `stdout` clean:** `stdout` carries the MCP protocol in stdio mode. Route all logs to `stderr` via `src/logger.ts`.
- **Cite the canon:** Knowledge-base changes (`src/resources/`, `src/lib/data/`) must cite sources and tiers in `SOURCE_AUTHORITY.md`.
- **Schemas & registration:** One file per tool/resource/prompt registered through its `index.ts`, with `zod` input validation. Update `scripts/smoke-test.mjs` whenever tools, resources, or prompts change.
- **Allow-listed local execution only:** Never add arbitrary shell execution; follow `CONTRIBUTING.md`.
- **Security & verification:** See `docs/SECURITY.md` for trust/URL/retrieval boundaries and run `.claude/skills/verify/SKILL.md` before completing code changes.
- **Australian English**, zero em-dashes in new docs and PR copy.

## Boundaries
- Work on `dev` (or a short branch); open PRs into `main`. Never push directly to `main`.
- Never commit `.env`, API keys, certificates, `dist/`, `.cache/`, `papers/`, or `corpus/`.
- Optional `playwright` dependency: if browser-backed retrieval tests run via Playwright, run them standalone so global `sandbox.excludedCommands` allows Chromium to launch on macOS.
