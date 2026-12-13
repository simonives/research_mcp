```
        ______________________________________________________
       |                                                      |
       |                   research _ mcp                      |
       |                                                      |
       |          a research institute, in a server           |
       |______________________________________________________|
          ||     ||     ||     ||     ||     ||     ||     ||
          ||     ||     ||     ||     ||     ||     ||     ||
          ||     ||     ||     ||     ||     ||     ||     ||
        __||_____||_____||_____||_____||_____||_____||_____||__
       |______________________________________________________|
```

> An MCP server that mirrors the skills and workflows of an industry-leading research institute, with academic rigour and private-sector pragmatism, for any MCP-capable client (Claude Code, Claude Desktop, Antigravity and others).

`research_mcp` encodes the **craft of research** as a set of reasoning tools, a curated knowledge base and a plugin of workflow skills. It is grounded in a defensible canon of methodological authority (see [`SOURCE_AUTHORITY.md`](./SOURCE_AUTHORITY.md)) so that its guidance is principled and consistent, not improvised.

One codebase runs as two profiles: a **server** that you host and reach over HTTP, and a **local** companion on your own machine for your notes, library and files. Discovery uses free scholarly APIs (OpenAlex, Crossref, arXiv, OSF) plus Unpaywall for open-access full text. HTML and PDF are converted to text **in-process** (no `pandoc` or `pdftotext` required).

```
   ~ . ~ . ~ . ~ . ~ . ~ . ~ . ~ . ~ . ~ . ~ . ~ . ~ . ~ . ~
```

## The research lifecycle

A great research institute does a handful of things exceptionally well, in sequence. `research_mcp` provides a tool, a skill, or both for each stage:

```
   scope ──▶ design ──▶ instrument ──▶ find & appraise ──▶ synthesise
                                                               │
   translate ◀── govern ◀── review ◀── analyse ◀──────────────┘
```

The methodology core is **domain-agnostic** (it works for any field), with an optional **HR / people-analytics lens** that adds presets, workforce-survey templates and a "translate findings into an HRLT or board brief" capability.

## Two profiles

`RESEARCH_MCP_PROFILE` selects the profile. The process refuses to start without it.

| Profile | Runs | Transport | Registers |
|---|---|---|---|
| `server` | on a host you control | Streamable HTTP at `/mcp`, stateless, `X-API-Key` required | 22 tools, 11 resources |
| `local` | on your machine | stdio, never listens on a port | 6 tools |

Register the server as `research` and the local companion as `research-local`.

```
server profile
│
├── research craft (11)
│     scope-question        sharpen a fuzzy idea into researchable questions
│     design-study          choose a fit-for-purpose design + validity threats
│     develop-instrument    build surveys/protocols with a reliability plan
│     plan-analysis         pick the analysis; guard against p-hacking/HARKing
│     appraise-evidence     risk-of-bias + GRADE appraisal of a study
│     appraise-source       credibility/provenance of a non-study source (CRAAP/SIFT)
│     synthesise-evidence   evidence table, heterogeneity, certainty of a body
│     check-reporting       validate against PRISMA(-ScR)/CONSORT/STROBE/COREQ/TRIPOD+AI/AGREE
│     peer-review           a rigorous, constructive reviewer report
│     assess-ethics         Belmont/Helsinki/integrity/open-science/responsible-AI
│     translate-to-practice turn findings into a decision-maker brief (BLUF)
│
├── retrieval and discovery (8)
│     fetch-url             retrieve web content (curl, wget, Scrapling, Chromium)
│     web-search            open-web discovery (Brave / SearXNG / DuckDuckGo)
│     search-literature     scholarly search (OpenAlex, Crossref, arXiv, OSF)
│     fetch-paper           paper: metadata + open-access full text (Unpaywall)
│     extract-from-pdf      text of a PDF at a web address
│     citation-graph        forward/backward citation neighbourhood of a paper
│     author-profile        researcher metrics and key works
│     export-bibliography   BibTeX / RIS / CSL-JSON via DOI content negotiation
│
└── HR / people-analytics lens (3)
      people-analytics-preset    frame an HR study (engagement, attrition, DEI…)
      workforce-survey-template  assemble a validated-style workforce survey
      governance-check           review an AI/data use against risk tiers + checklist

local profile
│
└── your machine (6)
      zotero-search         search your local Zotero library
      zotero-save           save a paper to Zotero
      vault-search          search your Obsidian vault
      vault-read            read a vault note
      vault-write-note      write a note into your vault
      extract-from-pdf      text of a PDF file on this machine

knowledge resources (server, 11)
      research://research-design       design canon + the four validities
      research://appraisal             risk-of-bias frameworks + GRADE
      research://reporting-standards   PRISMA(-ScR)/CONSORT/STROBE/COREQ/TRIPOD+AI/AGREE
      research://measurement           scale development, reliability/validity, surveys
      research://analysis              test selection, ASA p-value principles, qual coding
      research://synthesis             review types, synthesis methods, the SR pipeline
      research://ethics                Belmont, Helsinki, integrity, open science, AI use
      research://source-hierarchy      the 7-tier source-quality cadence
      research://practice-translation  evidence-based-management translation (HR lens)
      research://hr-lens               people-analytics presets and survey blocks
      research://governance            AI/data governance risk tiers + checklist
```

The data tools (`search-literature`, `web-search`, `author-profile`, `citation-graph`) also return machine-readable `structuredContent` alongside their text.

## Skills

The workflows ship as skills in [`plugin/`](./plugin). They replace the four MCP prompts that earlier versions registered; neither profile registers prompts now.

| Skill | Use |
|---|---|
| `research-retrieval` | which tool finds and reads a source, and when to use something else |
| `study-design-sprint` | idea, question, design, instrument, analysis, ethics |
| `systematic-review` | protocol, search, screen, appraise, synthesise, PRISMA |
| `evidence-brief` | rapid evidence assessment, then an audience-tuned decision brief |
| `peer-review-pass` | full manuscript review with deep dives |
| `playwright-cli` | interactive browsing on your machine (vendored from Microsoft) |
| `scrapling-official` | writing scrapers on your machine (vendored from Scrapling) |

The two vendored skills keep their licences and record their upstream commit; `scripts/sync-skills.mjs` updates them and shows the difference for review. They act on the machine the agent runs on, so they need `npm install -g @playwright/cli` and Scrapling 0.5.3 there.

## Retrieval

`fetch-url` escalates only as far as it must, cheapest first:

1. `curl`.
2. `wget`, when `curl` fails at the transport level.
3. Scrapling's stealth browser, for a blocked status (403, 429, 503) or a JavaScript challenge page.
4. Headless Chromium (Playwright), when the page came back thin because it renders in the browser.

Only `http` and `https` addresses that are not local or private are accepted. Bodies are capped at 25 MiB, the cache at 512 MiB, browsers at two at a time, and one call at about 150 seconds. A rung that fails adds a note and the best earlier response is returned. Scrapling reports no HTTP status or redirects, and the result says so.

## Install

```bash
git clone https://github.com/simonives/research_mcp.git
cd research_mcp
npm install
npm run build
```

`npm start` needs `RESEARCH_MCP_PROFILE`. The `server` profile also needs `RESEARCH_MCP_API_KEY`, and `scrapling` and `wget` on the path for the whole retrieval ladder. The container deployment below provides all of them.

## Deploy the server

The supplied deployment targets a Linux host with rootless Podman (Quadlet) on a Tailscale network.

```
           Tailscale address, one port
                      │
        ┌─────────────▼─────────────┐   research-outer     ┌──────────┐
        │ research-gateway          ├─────────────────────▶│ internet │
        │  forwarder  and  proxy    │                      └──────────┘
        └─────────────┬─────────────┘
                      │ research-internal (no route out)
        ┌─────────────▼─────────────┐
        │ research (MCP server)     │
        └───────────────────────────┘
```

The server container has no route out except the gateway, which resolves every name itself and refuses loopback, private, link-local, carrier-grade NAT and other non-public addresses, plus the host's own public addresses. Both containers run as a non-root user with a read-only root filesystem, a `noexec` temporary folder, no capabilities, `no-new-privileges`, and memory, swap, CPU and process limits. The gateway image holds only Node and `tini`, with no browser, curl or Python, and child processes of the server (browsers, curl, wget, Scrapling) receive an allow-listed environment without its keys.

On the host, from a clean clone:

1. Write a secrets file outside the clone, mode 600, one `KEY=value` per line with no quotes. It must set `RESEARCH_MCP_API_KEY` to a random value of at least 32 characters (`openssl rand -hex 32` makes one); the installer refuses a shorter key, and a file with an access control list. It may also set `RESEARCH_MCP_BRAVE_KEY`, `RESEARCH_MCP_SEARXNG_URL`, `RESEARCH_MCP_SEARCH_BACKEND` and `RESEARCH_MCP_CONTACT`.
2. Choose a free port above 1023 and install. Give the home public IPv4 address as the last argument, since a host behind NAT cannot detect it; the installer stops without it unless `EGRESS_NO_HOME_IP=yes` says the host has a public address of its own.
   ```bash
   deploy/install.sh <tailnet-ipv4> <port> <path/to/secrets.conf> [<home-public-ipv4>]
   ```
3. Allow the services to start at boot: `loginctl enable-linger`.
4. Check the running install:
   ```bash
   deploy/verify.sh <tailnet-ipv4> <port>
   ```

`install.sh` builds the image and renders the units in `deploy/quadlet/` into your user's Quadlet folder. Run it again after pulling changes, and when the host's or home's public addresses change, because the refused list is fixed at install time. A change to a `.network` file also needs that network removed with `podman network rm` first. The example subnet `10.89.40.0/24` appears in three unit templates; change all of them together if it is taken.

`verify.sh` checks the isolation from inside the containers: the proxy works, direct connections fail, local targets answer 403, redirects to loopback are refused in both browser rungs, and a forced Scrapling timeout leaves no processes. Its redirect and timeout checks use a public test service, which `VERIFY_REDIRECTOR` and `VERIFY_SLOW_URL` replace.

### Things to know

- **Proxy trust is by network position.** The proxy takes no credentials; whatever can reach it on the internal network may use it. Attach no other container to `research-internal` or `research-outer`.
- **`EGRESS_ALLOW_HOSTS` opens more than a port.** Set it in the environment when running `install.sh` to let the server reach a service you run, such as a SearXNG instance. An entry `host` is reachable on ports 80 and 443 and `host:port` on that one port, and either skips the private-address and refused-address checks. The gateway resolves names itself, asking public resolvers (1.1.1.1 and 9.9.9.9; set `EGRESS_DNS_SERVERS` to change them), so a name that only your LAN or tailnet resolves must be given as an address.
- **Traffic inside the tailnet is plain HTTP**, encrypted by Tailscale. The port is published on the Tailscale address only.
- **Retrieval uses the host's connection**, so sources reachable only from your own machine or VPN are not reachable from the server.

## Register the clients

Each machine registers the server itself, so no address or key lives in the repository. Replace every `<placeholder>`.

Claude Code:

```bash
claude mcp add --transport http -s user research http://<tailnet-address>:<port>/mcp --header "X-API-Key: <key>"

claude mcp add research-local -s user \
  -e RESEARCH_MCP_PROFILE=local -e RESEARCH_MCP_OBSIDIAN_VAULT=<path/to/vault> \
  -- node <path/to/research_mcp>/dist/index.js
```

Antigravity (`agy`), where flags come before the name:

```bash
agy mcp add --header "X-API-Key: <key>" research http://<tailnet-address>:<port>/mcp

agy mcp add --env RESEARCH_MCP_PROFILE=local --env RESEARCH_MCP_OBSIDIAN_VAULT=<path/to/vault> \
  research-local -- node <path/to/research_mcp>/dist/index.js
```

## Install the plugin

First remove any Scrapling or Playwright skill already in either client's skill folders, so each skill appears once.

```bash
# Claude Code
claude plugin marketplace add <path/to/research_mcp>
claude plugin install research@research-mcp

# Antigravity
agy plugin install <path/to/research_mcp>/plugin
```

The plugin carries skills only and no MCP configuration.

## Configuration

Configuration is supplied through environment variables. The `local` profile also loads a **gitignored `.env`** from the project root (see [`.env.example`](./.env.example)); anything already set takes precedence. The `server` profile reads no file, and `RESEARCH_MCP_PROFILE` is never taken from one.

| Variable | Profile | Purpose |
|----------|---------|---------|
| `RESEARCH_MCP_PROFILE` | both | `server` or `local`. Required |
| `RESEARCH_MCP_API_KEY` | server | Key that clients send as `X-API-Key`. Required |
| `RESEARCH_MCP_PORT` | server | HTTP port (default 8080) |
| `RESEARCH_MCP_HOST` | server | Bind address (default `0.0.0.0`) |
| `RESEARCH_MCP_PROXY` | server | Proxy that every retrieval rung connects through |
| `RESEARCH_MCP_CACHE_DIR` | server | Where retrieved files and API responses are cached |
| `RESEARCH_MCP_USER_AGENT` | server | Override the browser User-Agent |
| `RESEARCH_MCP_CONTACT` | server | Email for scholarly-API "polite pools" and the Unpaywall resolver. It is sent to those services; unset by default |
| `RESEARCH_MCP_BRAVE_KEY` | server | Brave Search API key for `web-search`; if Brave hits a quota, rate limit or outage, the search falls back to DuckDuckGo and the result says so (a rejected key still fails). Calls are spaced 1.1 s apart, or set `RESEARCH_MCP_BRAVE_MIN_INTERVAL_MS` |
| `RESEARCH_MCP_SEARXNG_URL` | server | SearXNG instance for `web-search` |
| `RESEARCH_MCP_SEARCH_BACKEND` | server | Force the backend: `duckduckgo` (keyless, best effort), `brave` or `searxng` |
| `RESEARCH_MCP_OBSIDIAN_VAULT` | local | Vault path for the `vault-*` tools |
| `RESEARCH_MCP_ZOTERO_URL` | local | Zotero local API base (default `http://localhost:23119/api`) |
| `RESEARCH_MCP_ZOTERO_LIBRARY` | local | Zotero library path (default `users/0`) |

Node's own `fetch`, used by the scholarly connectors and `web-search`, follows `HTTP_PROXY` and `HTTPS_PROXY` only when `NODE_USE_ENV_PROXY=1`. The supplied units set all three.

The gateway (`node dist/gateway/main.js`) takes its own variables, which the units and `install.sh` set:

| Variable | Purpose |
|----------|---------|
| `GATEWAY_LISTEN_PORT`, `GATEWAY_TARGET` | Inbound forwarder port and the `host:port` it forwards to. Required |
| `GATEWAY_PROXY_PORT`, `GATEWAY_PROXY_HOST` | Proxy port (default 3128) and the address it binds. Unset binds every interface |
| `EGRESS_ALLOW_HOSTS` | Comma-separated `host` (ports 80 and 443) or `host:port` entries, private ones included |
| `EGRESS_DENY_CIDRS` | Comma-separated public ranges to refuse as well |

> **Note on `web-search`:** keyless scraping (DuckDuckGo) is often blocked from a server address. For reliable search set `RESEARCH_MCP_BRAVE_KEY` or `RESEARCH_MCP_SEARXNG_URL`, or use the assistant's own web search for discovery and `fetch-url` to retrieve. Shadow libraries are deliberately **not** integrated; for paywalled works use Unpaywall open access or interlibrary loan.

Zotero tools need the Zotero 7+ desktop app running with its local API enabled.

## Source-quality cadence

Discovery spans peer-reviewed literature *and* the open web, governed by a 7-tier [source-quality cadence](src/lib/data/source-hierarchy.ts): syntheses, peer-reviewed, preprints, official or primary documents, expert secondary, interested primary, general web. Results are ranked so cited, peer-reviewed work outranks zero-citation preprints, but the cadence descends legitimately for novel or fast-moving topics (such as an emerging AI legal matter) where primary documents and expert analysis outweigh thin academic evidence. `appraise-source` weighs any non-study source by provenance and interest.

## Development

```bash
npm run build        # compile TypeScript into dist/
npm run dev          # run from source with tsx
npm run typecheck    # type-check without emitting
npm test             # unit tests, then both profiles end to end (offline, CI-safe)
npm run test:online  # + live connector checks (network)
```

The harness (`scripts/smoke-test.mjs`) drives the built server over MCP, HTTP for `server` and stdio for `local`, and asserts the contract of the tools and resources. Run it after any change. Contribution guidelines are in [`CONTRIBUTING.md`](./CONTRIBUTING.md).

## Knowledge integrity

This server makes claims about research methodology. When sources conflict, it resolves them using an explicit authority hierarchy documented in [`SOURCE_AUTHORITY.md`](./SOURCE_AUTHORITY.md). Contributions that enrich the knowledge base **must** follow that hierarchy.

## Built with Claude Code

`research_mcp` was designed and built with [Claude Code](https://claude.com/claude-code) (Anthropic), from the initial scaffolding through implementation, live testing and configuration, pair-built with its author. The methodology it encodes remains grounded in the human authorities catalogued in [`SOURCE_AUTHORITY.md`](./SOURCE_AUTHORITY.md).

## License

[MIT](./LICENSE) © 2026 Simon Ives
