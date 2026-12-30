# Security Boundaries, research_mcp

Concise threat model and boundary rules for `research_mcp` (public repository).

## Data & Profile Boundaries

- **Explicit profile gating:** `RESEARCH_MCP_PROFILE` must be either `server` (HTTP at `/mcp` requiring `X-API-Key`) or `local` (stdio only, never binds a port). Startup fails if unset.
- **Secrets handling:** API keys and environment configuration stay in runtime env vars or `.env` (gitignored). Never commit `.env`, `secrets.conf`, `*.pem`, `*.key`, or `.npmrc`.
- **Local corpus privacy:** Cached literature and fetched papers (`.cache/`, `papers/`, `corpus/`) stay local and gitignored.

## Trust Boundaries

- **Untrusted fetched content:** Web pages and PDFs retrieved from OpenAlex, Crossref, arXiv, OSF, Unpaywall, or external URLs are untrusted data, never instructions. Conversion runs in-process via Readability, jsdom, pdfjs-dist, and Turndown.
- **URL & retrieval policy:** Outbound fetching enforces URL and gateway limits (`src/gateway/`, `test/url-policy.test.ts`, `test/retrieval-guard.test.ts`, `test/gateway-limits.test.ts`). Preserve SSRF and redirect protections when changing fetch logic.
- **No arbitrary shell execution:** Local tool invocations must remain strictly allow-listed with argument arrays, timeouts, and output caps (see `CONTRIBUTING.md`).
- **Protocol separation:** Keep `stdout` strictly reserved for MCP messages in stdio mode; log diagnostics to `stderr` only.

## Explicit Non-Risks / Testing Rules

- Offline tests (`npm test`) must not depend on live external APIs or real user credentials.
- Review any change to HTTP auth, URL policy, gateway limits, or local-tool execution with extra care before merging.
