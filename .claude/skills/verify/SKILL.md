---
name: verify
description: "Verify changes to research_mcp with typecheck, unit tests, build, and offline smoke tests. Skip for docs-only edits."
user-invocable: true
---

Verify changes end to end before reporting completion. Automated offline checks run every time for code or plugin changes; online checks run only when explicitly requested.

## Automated checks (always run)

1. **Typecheck:** `npm run typecheck` (`tsc --noEmit`).
2. **Unit tests, build, and offline smoke test:** `npm test` (runs `npm run test:unit`, `npm run build`, and `node scripts/smoke-test.mjs`).
   - Confirm `test/http.test.ts`, `test/gateway.test.ts`, `test/gateway-limits.test.ts`, `test/hardening.test.ts`, `test/profiles.test.ts`, `test/plugin.test.ts`, `test/retrieval-guard.test.ts`, and `test/url-policy.test.ts` all pass.
3. **Optional browser/Playwright checks:** If running any `npx playwright ...` check for optional browser-backed retrieval, execute it as a **standalone command** (never chained with `&&`) so global `sandbox.excludedCommands` allows Chromium to launch on macOS.

## Interactive checks (when UI/CLI changed or requested)

4. **Profile startup & MCP smoke check:** Test both `RESEARCH_MCP_PROFILE=local` (stdio, zero listening ports, zero non-protocol output on `stdout`) and `RESEARCH_MCP_PROFILE=server` (HTTP `/mcp` requiring `X-API-Key`).
5. **Try to break it:** Confirm missing `RESEARCH_MCP_PROFILE` fails fast, invalid/private URLs are rejected by URL policy checks, and missing `X-API-Key` is rejected on HTTP endpoints.
6. **Online check (only on request):** `npm run test:online` hits live external scholarly APIs; run only when requested or changing retrieval adapters.

## Reporting

7. **Report accurately:** State exactly which commands and checks ran, what passed or failed (with exact error text if any), and note any skipped interactive or online checks in one line.
