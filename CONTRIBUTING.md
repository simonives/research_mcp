# Contributing to research_mcp

Thanks for helping build a research institute in a server. This project values **methodological integrity** as highly as code quality.

## Ground rules

1. **Cite the canon.** Any change to the knowledge base (`src/resources/`, `src/lib/data/`) must reference a source and its tier in [`SOURCE_AUTHORITY.md`](./SOURCE_AUTHORITY.md). When sources conflict, the higher tier wins; document the tension rather than silently overriding it.
2. **Keep `stdout` sacred.** It carries the MCP protocol. All logging goes to `stderr` (use `src/logger.ts`).
3. **Tools advise; they don't reimplement.** Compose with local tools (R/Python, `pandoc`, `pdftotext`) rather than rebuilding statistics or document engines.
4. **Local-tool access is allow-listed only.** Never add arbitrary shell execution. Extend `src/lib/shell.ts`'s allowlist deliberately, with argument arrays (no string interpolation), timeouts, and output caps.

## Conventions

- TypeScript, ES modules, `zod` for every tool input schema; declare `outputSchema` where structured output helps.
- One file per tool/resource/prompt, registered through the corresponding `index.ts`.
- Action-oriented, consistently named tools (`scope_question`, `appraise_evidence`, …).
- Concise tool descriptions with parameter docs and examples in field descriptions.

## Workflow

```bash
npm install
npm run dev        # tsx hot run for development
npm run build      # tsc → dist/
npm start          # run the built server over stdio
```

1. Branch from `main`.
2. Add or change a tool/resource/prompt **and** a case for it in `scripts/smoke-test.mjs` (run `npm test`).
3. Run `code-review` (and `security-review` for anything touching `shell.ts` or connectors).
4. Open a PR describing the research-methodology rationale, not just the code change.
