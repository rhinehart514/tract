# External capabilities: AI architecture, agent interop, knowledge, provenance, observability

Round two, one of seven parallel investigations. Scope: what outside protocols, SDKs and services let
Tract stop hand-rolling, or do something it can't today, in AI architecture, agent interoperability,
knowledge, provenance, observability, evals and schedules. Nothing here is a plan. Round one's
discoveries ([synthesis.md](../synthesis.md) section 7) aren't repeated.

Every capability claim cites a Context7 library ID or URL. **Verified** means checked in docs through
Context7 or by running it on this machine on 2026-12-06. **Assumption** means reasoned, not checked.

Constraints carried in: agents never approve or deliver (ADR 0001); people data stays in SQLite on the
machine and truth stays in the `.tract` file (ADR 0002, 0007); one founder maintains it, so dependencies,
adapters and tools agents find at runtime beat custom code.

## 1. The short version

The most valuable finding: **the MCP spec now has a sanctioned way for a server to stop a tool call and
send the person to a URL the agent can't see into** (URL-mode elicitation, retried under the new
multi-round-trip pattern). That's ADR 0001's "only a person's click approves" written into the protocol.
The agent waits on the yes instead of being told to "give the person the link". Second: **cost per run,
a spend cap and structured results already arrive in the stream Tract parses** from `claude -p`. Tract
just throws them away today. Third: **FTS5 already ships in `node:sqlite`**, so Tract needs no embeddings
for a long time.

Ranked by value (what each adds to the six missing engines in synthesis section 1, against build and run
cost):

| # | Capability | Engine it feeds | Form | Cost to adopt | Verified |
|---|---|---|---|---|---|
| 1 | URL-mode elicitation + multi-round-trip requests (MCP 2026-07-28) | One way to say yes; one proposed-change shape | Protocol feature of the SDK Tract already uses | Small | Verified (spec), assumption (client support) |
| 2 | `total_cost_usd`, `modelUsage`, `num_turns`, `permission_denials`, `structured_output` on the CLI's result event; `maxBudgetUsd` | Cost and attention, measured; spend caps | Already-present dependency (Claude Code CLI) | Tiny | Verified (SDK docs) |
| 3 | Resource templates, `resource_link`, `subscriptions/listen`, `outputSchema` + `structuredContent`, tool annotations | Context delivered to whoever is working; typed refs | Protocol features of the SDK Tract uses | Medium | Verified |
| 4 | Per-server trust policy fed by the MCP Registry, tool annotations and the existing name filter | Governance and connectivity | Adapter over discovered tools | Medium | Verified (registry, annotation semantics) |
| 5 | FTS5 (bm25, porter stemming) in `node:sqlite`; sqlite-vec held in reserve | Context delivery; evidence search; nearest sibling | Built-in, no dependency | Small | Verified (ran it) |
| 6 | Claude Code's OpenTelemetry export, pointed at the person's own PostHog AI endpoint or nowhere | Observability, one timeline | Env vars on the spawn | Tiny | Verified (both halves), assumption (they map cleanly) |
| 7 | Decision records as labels + promptfoo `llm-rubric`, CI on prompt changes | The "no quality signal" risk | Dev dependency, not runtime | Small | Verified (promptfoo) |
| 8 | croner in-process + a schedules table with catch-up; GitHub Actions `schedule` for repo-only re-checks | Schedules and triggers | Dependency (croner); external (Actions) | Small | Verified |
| 9 | MCP Apps (inline UI with app-only tools hidden from the model) | Decide where the work happens | Protocol extension | Medium | Verified (spec), decision needed |
| 10 | Sigstore/GitHub artifact attestations on a generated facts file; W3C PROV as export vocabulary; C2PA on rendered media | Proof everywhere, made public | External service (Actions), standards | Medium | Partly verified |

## 2. What Tract hand-rolls today that these touch

All verified in code on this branch.

| Today | Where | Touched by |
|---|---|---|
| "Give the person `open_board`'s link"; the agent never learns what they decided except by polling `get_activity` | `src/mcp/server.ts` INSTRUCTIONS, `open_board` | #1 |
| 29 tools, every result `JSON.stringify`'d into one text block; no `outputSchema`, no annotations, no resources | `text()` in `src/mcp/server.ts` | #3 |
| `capabilities: { tools: {} }` only; three prompts | `buildServer` | #3 |
| A read/unsafe word list decides which connector tools are read-only | `isReadOnly` in `src/signal/connectors.ts` | #4 |
| Runner parses `stream-json`, keeps `result` text, drops cost, turns, denials | `watch` in `src/canvas/runner.ts` | #2, #6 |
| A 6-minute kill timer is the only limit on a run | `LIMIT_MS` in `src/canvas/runner.ts` | #2 |
| Database is `node:sqlite` `DatabaseSync`, opened without `allowExtension` | `src/shared/db.ts` | #5 |
| Nothing runs on a timer (synthesis, research.md) | none | #8 |

## 3. MCP spec features (protocol 2026-07-28, TypeScript SDK)

Tract depends on `@modelcontextprotocol/server` 2.4.0. The current spec is 2026-07-28; the SDK repo has a
migration guide for it (`docs/migration/support-2026-07-28.md`). Whether 2.4.0 already ships it is an
**assumption** to check before relying on any of this.

Sources: `/websites/modelcontextprotocol_io_specification_2026-07-28` (changelog, client/elicitation,
server/resources, server/tools, basic/patterns/mrtr, basic/patterns/subscriptions, schema),
`/modelcontextprotocol/typescript-sdk` (docs/servers/tools.md, resources.md, elicitation.md,
input-required.md).

### 3.1 Elicitation and multi-round-trip requests: the person's yes as protocol

What changed (verified): 2026-07-28 removes server-to-client requests. A tool handler that needs input
returns `resultType: "input_required"` with `inputRequests`; the client gathers the input and retries the
original call with `inputResponses`, and the server carries its own `requestState` across retries. The SDK
exposes `inputRequired(...)`, `inputRequired.elicit(...)` and `ctx.mcpReq.requestState()`.

Two modes (verified):
- **Form mode.** A flat JSON Schema form; the client renders it and the answer passes through the client.
- **URL mode.** The client shows the full URL and domain, asks consent, and opens it "in a secure manner
  that does not enable the client or LLM to inspect the content or user inputs". Clients MUST NOT
  pre-fetch or auto-open it. Servers MUST NOT put a pre-authenticated URL in it. The old completion
  notification is gone; the client learns the outcome by retrying.

What it means for Tract:
- **URL mode is the yes channel.** A tool like `propose_offer_change` can return `input_required` with a
  URL to the exact item in Tract's own app. The person decides there, in Tract's origin, where the click
  is recorded as today. The agent's retry returns the outcome (kept, edited with the diff, or declined
  with the reason). ADR 0001 holds by construction: the decision never passes through the agent or its
  client, and no tool name needs the forbidden words.
- **Form mode never counts as a yes.** The answer flows through the client, and a headless harness
  (`claude -p`, CI) has no person in front of it. Use form mode only for inputs that aren't decisions:
  "which of these three audiences", "what's the price", "why did you skip this". Assumption: Tract must
  treat a form answer exactly like agent text.

| Field | Detail |
|---|---|
| Commercial capability | Agents can finish a GTM task in one go, including the person's call, instead of leaving work "waiting for a yes" that nobody sees |
| Domain objects | Proposed change, decision record, run |
| Sections | Every section; Overview's queue; Execution |
| Tract stops building | The "open_board then poll get_activity" loop; part of the four accept paths' plumbing for agent feedback. The decision record gains a structured why from the declined branch |
| Form | Protocol feature of an existing dependency |
| Constraints | Client support varies, so tools must still work without it (fall back to today's link). The agent's turn blocks while it waits; long waits need the tasks extension (3.4). The URL is `localhost`; the spec says SHOULD be HTTPS outside development |
| Composes with | #2 (a run's minutes-to-decision become measurable), decision record, Experience direction B (the queue) |

### 3.2 Resources, templates, `resource_link` and subscriptions: typed refs for agents

Verified: `registerResource` with a `ResourceTemplate` (`tract://{product}/claim/{id}`) and an optional
`list` callback; tools can return `resource_link` blocks that name an object without its bytes;
`resources/subscribe` is replaced by one long-lived `subscriptions/listen` stream with
`resourceSubscriptions: [uri...]`, and the server sends `notifications/resources/updated`. Round one
cited the template mechanism; what's new is the subscription stream redesign and that the SDK leaves
per-connection subscription bookkeeping to the server.

For Tract:
- One URI scheme for the thirteen primitives replaces 29 tool-specific shapes as the way agents address
  things. Write tools return `resource_link`s to what they changed, so the agent can re-read it.
- A coding agent can subscribe to `tract://{product}/checks` and hear when a commit made a fact stale,
  which is the "context delivered to whoever is working" engine without a hook per harness.
- Assumption: few harnesses act on resource updates mid-session today. Treat subscriptions as a bonus,
  and keep `get_activity`.

### 3.3 `outputSchema` + `structuredContent`, and tool annotations

Verified: `outputSchema` makes the SDK type-check the handler and validate `structuredContent` at
runtime, and advertises the JSON Schema in `tools/list`. Annotations: `readOnlyHint` (default false),
`destructiveHint` (default true), `idempotentHint` (default false), `openWorldHint` (default true). The
spec says clients MUST treat annotations as untrusted unless from a trusted server.

For Tract: the zod schemas already exist for inputs and for `ArchitectureSchema`; adding output schemas
is mechanical and lets clients (and Tract's own runner) parse results instead of re-reading prose. Mark
every `get_*` `readOnlyHint: true`, every `propose_*`/`suggest_*` `destructiveHint: false`, and nothing
`openWorldHint` except link checks. Harnesses use annotations to decide what to auto-allow (assumption
per harness), so this cuts permission prompts for the person.

### 3.4 Tasks extension

Verified: tasks moved out of core into the `io.modelcontextprotocol/tasks` extension, polled with
`tasks/get`, with `tasks/update` for mid-flight input, and servers may return a task handle unsolicited.
For Tract this fits two things: a request the local runner is answering (today the `agent_requests`
table plus `resolve_agent_request`), and a URL-mode yes that may take a day. Medium value, low urgency:
client support is the least mature of everything here (assumption).

### 3.5 Sampling, roots, prompts, auth

- **Sampling** (verified): still exists through MRTR, with `sampling.tools` capability; `includeContext`
  values other than `none` are deprecated. Tract would use it to ask the connected agent's model to do
  something (draft a variant) without its own API key. Low value: Tract already spawns the CLI, and
  sampling quality depends on the client's model choice. Skip for now.
- **Roots**: tells a server which folders the client works in. Would replace `process.cwd()` defaults in
  `start_product` and `list_products`'s "find the product for the current repo". Small, nice.
- **Prompts**: Tract already uses three. The "Skills over MCP" extension (verified as listed in the spec
  overview) could ship the start, status and ship steps as skills. Assumption on maturity.
- **Auth** (verified): OAuth 2.1, Protected Resource Metadata required, Client ID Metadata Documents
  preferred over dynamic registration (now deprecated). Only matters if Tract ever serves MCP over HTTP to
  remote agents (the facts endpoint in synthesis section 8). Then use the SDK's auth, never custom.
- **Stateless protocol and `server/discover`** (verified): no initialize handshake; every request carries
  version and capabilities. `who()` in `server.ts` reads `getClientVersion()`, which comes from the
  handshake; it would move to per-request `_meta` `clientInfo` (assumption on SDK API).

## 4. Discovering and governing other MCP servers

Today `connectors.ts` asks Claude Code which servers exist (from the `init` event: names and status only),
then filters tool names with two word lists. Synthesis decision 7 asks for a per-server trust policy.

Verified inputs available:
- **MCP Registry** (`/modelcontextprotocol/registry`, docs/reference/api/official-registry-api.md):
  `GET /v0.1/servers` with `search` (3+ characters), `version=latest`, `updated_since`, cursor paging;
  each record carries `_meta["io.modelcontextprotocol.registry/official"].status` and `isLatest`.
  Publishers may add only `io.modelcontextprotocol.registry/publisher-provided` metadata, 4KB max.
  Subregistries are expected to do richer search.
- **Annotations** (section 3.3): hints, untrusted unless the server is trusted.
- **promptfoo red-team plugins** for MCP (`/websites/promptfoo_dev`, red-team/mcp-security-testing):
  `mcp`, `tool-discovery`, `excessive-agency` plugins test for tool poisoning, hidden instructions in
  descriptions and cross-server exfiltration.

A policy that uses them without custom infrastructure (assumption on design, verified on inputs):

| Level | Who gets it | What agents may call | How it's decided |
|---|---|---|---|
| Off | Any server the person hasn't turned on | Nothing | Default, as today |
| Read | A server the person turned on for a product | Tools that pass the name filter; if the server is trusted, also tools with `readOnlyHint: true` | Person's toggle; today's grant table |
| Draft | Named servers (Gmail drafts, Stripe prices and payment links, GitHub PR comments) | Exact tool names whose result lands in the person's hands | Per-tool opt-in with a pinned server version |
| Never | Anything that sends, spends, deletes or publishes | Nothing, ever | Code, tested like ADR 0001's name test |

Trust is per server identity and version, stored in SQLite: registry name (namespace-verified, e.g. a
domain the publisher proved), the version at the time of the grant, and the hash of its tool list. A
changed tool list or description drops the server back to Read until the person looks (the "rug pull"
case promptfoo describes).

**Constraint that matters:** Tract never connects to claude.ai connectors itself; Claude Code holds their
OAuth. The `init` event gives tool names, not annotations or descriptions (verified from the code path,
`fromInit`). So annotation- and description-based checks need Tract to list tools through the harness, or
to connect directly to servers it can reach (local stdio and registry `remotes`). Until then the name
filter stays the floor. That's an honest limit, not a reason to skip the policy table.

Registry as discovery for the person, not for agents: when a product's stack mentions PostHog or Stripe,
the app can say "PostHog has an official MCP server" with the registry record, and the person connects it
in Claude. Agents adding servers to themselves at runtime is rejected (section 14).

## 5. The Claude runtime Tract already spawns

Tract runs `claude -p --output-format stream-json`. The Agent SDK is the same CLI as a library
(`/websites/code_claude_en_agent-sdk`). Verified facts about its result message:

| Field | What it gives Tract |
|---|---|
| `total_cost_usd` (includes subagents) and `modelUsage` per model with `costUSD`, tokens, cache reads | Agent dollars per run, the missing half of "cost per outcome" |
| `num_turns`, `duration_ms`, `duration_api_ms` | Effort per run without instrumenting anything |
| `permission_denials` | Every time an agent tried a tool the policy blocked: the governance log for free |
| `structured_output` with `outputFormat: {type: "json_schema"}` | A run's answer as validated data instead of the one-line `resolve_agent_request` text |
| subtype `error_max_budget_usd` (from the `maxBudgetUsd` option) | A hard per-run spend cap enforced by the harness |
| `terminal_reason` | Why a run ended, replacing the regex in `why()` |

The runner already parses the event (`ev.type === "result"`). Recording these is the smallest change in
this document with the largest effect: synthesis engine 6 goes from missing to present for every
app-started run. Assumption: the CLI flag spelling for the budget and schema (`--max-budget-usd`,
`--json-schema`) matches the SDK options; check `claude --help` before use.

Also verified, also relevant:
- **Hooks** (`PreToolUse` returning `permissionDecision: "deny"`) and `canUseTool`. Tract uses
  `--restricted` and `--allowedTools`; a PreToolUse hook is how a per-server trust policy would be
  enforced inside a run, with a reason the agent sees.
- **Claude API features through the claude-api skill** (Anthropic docs, cached 2026-11-03): citations
  return `cited_text` with character or page locations per document; Message Batches run at half price
  asynchronously; tool search defers tool definitions (Tract's runner already shows `ToolSearch`, so
  Claude Code defers Tract's 29 tools and descriptions are what get them found); Managed Agents offer
  scheduled deployments, rubric-graded outcomes and per-tool `always_ask` policies.
- **Citations as url proof** (assumption on design, verified on API): round one found url-backed claims
  never go stale because the fingerprint hashes the address. The code fix is a `url#phrase` anchor that
  re-fetches the page and checks the phrase, same as `path#phrase`. Citations are how an agent picks
  that phrase reliably: the cited span is the exact text to anchor on.

What Tract should not adopt from the API: it doesn't call the API directly, and adding an API key path
duplicates what the CLI does with the person's own Claude plan. Prompt caching, compaction and model
choice stay the CLI's job.

## 6. Knowledge and retrieval in local SQLite

Verified on this machine: Node 26.8.2, SQLite 3.53.4 inside `node:sqlite`, `create virtual table ...
using fts5(body, tokenize='porter unicode61')` works, and `bm25()` ranks; a search for "landlord"
matched "landlords". `node:sqlite` supports `allowExtension` and `loadExtension`
(`/websites/nodejs_latest-v24_x_api`), and sqlite-vec loads into it with `sqliteVec.load(db)`, supports
metadata columns filtered during KNN, and shows hybrid FTS5 + vector search in its examples
(`/asg017/sqlite-vec`).

**Does Tract need embeddings? Not yet.** The corpus per product is small: tens of facts, hundreds of
signals, a few dozen pieces of copy. FTS5 finds candidates, and the agent reading them does the semantic
judgment better than a vector distance. Embeddings cost a model download or an API key, a re-index on
every model change, and a native extension to ship per platform.

When they'd earn their place (assumption): cross-product matching at 10+ products ("which product does
this signal fit", nearest-sibling starts, deduplicating the same ask said 40 ways). Then sqlite-vec in the
same file, with vectors as a cache that can be rebuilt, never as truth.

**Knowledge graph:** Tract already is one. Typed refs (`claim:x`, `audience:y`) plus edges between cards
plus evidence pins are nodes and edges; SQLite recursive CTEs walk them. A graph database or a GraphRAG
pipeline adds a second store to keep in sync. Rejected.

| Field | Detail |
|---|---|
| Commercial capability | "What matters for this file, card or task" in one read tool; search across every signal and quote |
| Domain objects | Evidence item, claim, copy, audience |
| Sections | Research, Creative, Customers, Overview |
| Stops building | Any substring matching in `get_signals`-style reads; no embedding pipeline |
| Form | Built-in |
| Constraints | FTS5 content must be synced with source tables (triggers or contentless tables). The `.tract` file isn't in SQLite, so facts and copy need indexing on read (cheap at this size) |
| Composes with | #3: a `tract://{product}/context?for=src/pricing.ts` resource template backed by FTS5 |

## 7. Provenance standards

Tract's promise is "every claim and asset traces to proof". Three standards could make that legible
outside Tract.

| Standard | What it is | Verified | Fit |
|---|---|---|---|
| Sigstore keyless signing, in-toto statements, GitHub artifact attestations | A CI job signs a statement about a file (subject digest, predicate) with the workflow's OIDC identity; anyone verifies with `gh attestation verify` or `cosign verify-attestation` | Verified: `/websites/sigstore_dev` (in-toto statement shape, custom predicates with cosign, GitHub OIDC identity), `/websites/github_en_actions` (`actions/attest@v4` with `subject-path`) | High for the public facts page and facts endpoint: "these 12 facts were checked against commit abc123 by this repo's CI" becomes checkable by a buyer's agent without trusting Tract. Custom predicate inputs on `actions/attest`: assumption. Private repos may need a paid GitHub plan for attestations: assumption |
| W3C PROV (PROV-O, PROV-JSON) | A vocabulary: entities, activities, agents; `wasGeneratedBy`, `wasDerivedFrom`, `wasAttributedTo` | Standard (w3.org/TR/prov-o), not checked through Context7 | Medium. Tract's run, decision, evidence and copy map onto it one to one. Use it as the export shape of a claim's proof trail, not as storage |
| C2PA content credentials | Signed manifests embedded in images and video, with actions such as `c2pa.created` and custom assertions | Verified: `/contentauth/c2pa-node` (`ManifestBuilder`, custom assertions, ingredients, local ES256 signer with a timestamp server) | Medium-low now. When Satori and Remotion render assets, a custom assertion can carry the claim ids and the approval. Requires a signing certificate; a self-signed one won't show as trusted in validators (assumption). Matters more as AI-content labeling rules tighten |

How they compose: the `.tract` file plus its confirmations are the source; CI renders a facts file,
attests it with Sigstore, and the public page links the attestation; images rendered from approved words
carry C2PA assertions pointing at the same fact ids; PROV-JSON is the download for anyone who wants the
trail. None needs Tract to host anything, which matters for the synthesis contradiction that public
proof "needs hosting".

## 8. Observability and cost

Verified:
- Claude Code exports OpenTelemetry metrics (tokens, cost, sessions, tool decisions), log events (each
  prompt, API request, tool result) and traces (beta, needs `CLAUDE_CODE_ENHANCED_TELEMETRY_BETA=1`) when
  `CLAUDE_CODE_ENABLE_TELEMETRY=1` and OTLP exporters are set (`/websites/code_claude_en_agent-sdk`,
  observability). In TypeScript, `env` replaces the inherited environment, so spread `process.env`.
- The OpenTelemetry GenAI conventions define `invoke_agent` and `execute_tool` spans and
  `gen_ai.usage.input_tokens`, cache token attributes and `gen_ai.conversation.id`; all are at
  "development" stability and moved to a separate GenAI conventions repository
  (`/open-telemetry/semantic-conventions`).
- PostHog accepts OTLP traces at `https://us.i.posthog.com/i/v0/ai/otel` with a project token, and
  `$ai_generation`/`$ai_span`/`$ai_trace_id` events by manual capture (`/llmstxt/posthog_llms_txt`).
- Langfuse self-hosting needs web and worker containers, Postgres, Redis, ClickHouse (8 GiB minimum) and
  blob storage (`/websites/langfuse_self-hosting`).

What to do with that:
1. **Own the minimum:** store the result-event fields from section 5 on the run, and the person's
   seconds from open to decision on the decision record. Name columns after the GenAI conventions
   (`input_tokens`, `cache_read_input_tokens`, `conversation_id` = run id) so an export later is a
   rename, not a mapping project. This is the "one timeline" with cost on it.
2. **Let the person's own tools do the rest:** if they connected PostHog, the runner passes the OTLP env
   vars and every agent run lands in their PostHog LLM analytics next to their product's events. The
   join from run to outcome then happens in PostHog by ref. Assumption: PostHog renders Claude Code's
   span names well; check before promising it.
3. **Never run an observability stack.** Langfuse self-hosted is five services. Rejected for a
   laptop-first tool.

## 9. Evals: judging quality, not only truth

Tract checks whether copy is true, never whether it's good (synthesis section 13). The labels already
exist: every keep, edit, skip and override on suggested copy, and every undo of a run, is a human
judgment with a reason. That's the scarce part of any eval.

Verified (`/websites/promptfoo_dev`): `llm-rubric` assertions with any grader provider (including
Anthropic models) and pinned grader settings; tests loaded from CSV or Google Sheets; and a GitHub Action
that comments before/after results on PRs (`/promptfoo/promptfoo-action`).

Design (assumption):
- **Offline, for Tract's own prompts.** `promptFor`, `startSteps` and the ship steps are code. Export
  decided suggestions (input context, agent output, person's verdict, their edit) as a CSV with people
  data stripped. promptfoo replays a prompt change against them; the rubric is "would the person have
  kept this" plus deterministic checks Tract already has (claims verified, channel limits). Runs in CI on
  PRs that touch prompts. Dev dependency only.
- **Online, as an amber check, never red.** An LLM judge scoring a draft against the product's voice and
  past keeps can show "likely to be edited" next to a suggestion. It never blocks, because a judge isn't
  proof and ADR 0001 keeps the call with the person. Show its agreement rate with the person's past
  decisions next to it, so its weight is earned.
- **Managed Agents outcomes** (rubric-graded iterate-until-it-passes, verified in the claude-api skill)
  is the hosted version of the same idea. Rejected for now: it moves repo and context to Anthropic's
  sandbox, and Tract's CLI runs already work.

Braintrust and Langfuse evals: rejected as hosted services the founder must also run or pay for; promptfoo
is a CLI and a file.

## 10. Schedules and "when X, do Y" without a workflow builder

Synthesis rejects a workflow builder: triggers belong on the object ("re-check this page weekly while a
decision depends on it"), proposed by agents and accepted as proposed changes.

Verified:
- **croner** (`/hexagon/croner`): zero-dependency cron with IANA timezones, `protect` against overlapping
  runs, `catch` for errors, `startAt`/`stopAt`, `maxRuns`, `paused`, `unref`, and `previousRuns()`.
- **DBOS** (`/websites/dbos_dev`): durable workflows that resume from the last completed step, and
  `DBOS.createSchedule` with `automaticBackfill` of missed runs and `cronTimezone`. SQLite as its system
  database is documented for Python and Go; for TypeScript it's an **assumption**.
- **GitHub Actions** `on: schedule: - cron:` (`/websites/github_en_actions`).
- **Managed Agents scheduled deployments** fire a hosted agent session on cron (claude-api skill).

| Option | Fits local-first solo? | Why |
|---|---|---|
| croner in the Tract server + a `schedules` table + catch-up on start | **Yes, first** | One small dependency. Each trigger is a row on the object it concerns (`ref`, cron, last run, next run). On boot, anything overdue runs once (not once per missed tick). Tract isn't always running; catch-up is the honest answer |
| GitHub Actions `schedule` running `tract ci` | **Yes, for repo-only checks** | Url proofs, link checks and stale facts need only the repo. Runs while the laptop sleeps, costs nothing on public repos, opens an issue or a PR the person merges. This is "hosted re-checks" without Tract hosting anything |
| DBOS | Later, maybe | Worth it only when a chain of steps must survive a crash mid-way. Tract's triggers are single steps that are safe to rerun |
| Inngest, Trigger.dev, Temporal | No | Each needs a server or a cloud account to receive events; Temporal needs a cluster. Not checked in depth; rejected on shape (assumption) |
| Managed Agents scheduled deployments | Not now | Runs in Anthropic's sandbox, away from the SQLite people data (ADR 0002). Fits a future hosted tier |
| OS launchd / cron starting `tract` | Fallback | Works, but it's per-OS setup the founder supports by hand |

Composes with: #2 (a scheduled agent run gets a budget cap), #1 (a scheduled run that needs a decision
waits through a URL elicitation or lands in the queue), the outcome record (a schedule's run is a run).

## 11. Agent-to-agent protocols

A2A (`/websites/a2a-protocol`, specification appendix B, verified): agents publish an Agent Card at
`/.well-known/agent-card.json` and collaborate as opaque peers on tasks; the spec itself positions MCP for
tools and data and A2A for peer delegation.

Verdict: **not relevant now.** Tract's agents are the person's own coding agents talking to Tract over
MCP; Tract isn't an agent others delegate to, and it doesn't delegate to remote agents. A2A would matter
only for the H3 "facts endpoint that buyers' agents query", and even there a read-only MCP server or a
plain signed JSON file (section 7) is simpler. Revisit if buyers' agents standardize on Agent Cards for
vendor discovery (speculation).

## 12. MCP Apps: a decision, not a recommendation

Verified (`/modelcontextprotocol/ext-apps`, `/websites/apps_extensions_modelcontextprotocol_io`): servers
ship HTML UIs (`ui://` resources) that render in sandboxed iframes inline in Claude, ChatGPT, VS Code,
Goose and others. Tools marked `_meta.ui.visibility: ["app"]` are hidden from the model: the host MUST
NOT list them to the agent and MUST reject app calls to tools without `"app"`. Apps can push context to
the model with `updateModelContext` and post a user message with `sendMessage`. Hosts enforce a CSP that
blocks undeclared network domains.

The opportunity: the decision queue, a fact with its proof, a diff of proposed copy, rendered right where
the person is already talking to Claude, with buttons that call app-only tools. That would put Experience
direction B (the queue) inside every MCP host for free.

The tension with ADR 0001: an app-only "keep" tool is invisible to the agent, but the click happens in a
host's iframe, and Tract trusts the host's enforcement rather than its own origin. URL-mode elicitation
(3.1) keeps the click in Tract's own app. Options:
- Apps show and explain; the yes stays a URL into Tract. Safe, and still removes a context switch for
  everything except the click.
- Apps carry the yes for low-stakes kinds (keep a board change) and URL mode for anything public (copy,
  facts, prices). That's the per-kind policy table synthesis already proposes.

Only Jacob can pick. Either way, the name test needs to stay: an app-only tool must still never send.

## 13. How these compose

| Combination | First order | Second order | Third order |
|---|---|---|---|
| URL elicitation + result-event cost + decision record | Each agent run ends with the person's answer attached, its dollar cost and the person's seconds | Cost per kept change, by kind of work and by agent | The queue ranks by value per founder-minute with real numbers |
| Resource templates + FTS5 + subscriptions | One `context` resource per file or card | Coding agents get the facts that a file touches as they edit it | Drift is caught while coding, not at commit |
| Trust policy + registry + permission denials + PreToolUse hooks | Agents can use more of the person's tools safely | Denials show which tool an agent wanted, i.e. which capability to grant | Stripe price drafts and PR comments open up under Draft level without loosening Never |
| Decision records + promptfoo + structured output | Prompt changes are tested against what the person actually kept | Quality gets a number next to truth | Template approval (synthesis decision 1) can cite a measured keep rate |
| GitHub Actions schedule + url#phrase proofs + Sigstore attestation | Facts backed by web pages go stale on time | A signed, dated facts file per commit | Public proof pages and agent-readable facts without Tract hosting |
| Satori/Remotion + C2PA + fact ids | Rendered assets carry their claims | A screenshot of a social card can be traced back to proof | Proof reaches media, not only text |

## 14. Rejected

| Option | Why not |
|---|---|
| Form-mode elicitation as approval | The answer passes through the agent's client; a headless client has no person. It can't carry ADR 0001's yes |
| Agents adding MCP servers to themselves at runtime from the registry | Tool poisoning and rug pulls are documented attack paths (promptfoo). Discovery is for the person to act on |
| Trusting third-party tool annotations alone | The spec says they're untrusted unless the server is trusted. Floor stays the name filter |
| Sampling as Tract's model access | Quality and cost depend on the client; Tract already spawns the CLI with the person's plan |
| A2A | No peer agents to talk to (section 11) |
| Embeddings and sqlite-vec now | Small corpus, FTS5 plus the agent's judgment is enough; extension shipping and re-indexing cost |
| Graph database, GraphRAG | Tract's refs and edges are already a graph in SQLite |
| Langfuse self-hosted, Braintrust | Five services to run, or another paid account; PostHog the person already has, or nothing |
| Inngest, Trigger.dev, Temporal | Need a server or cloud to receive events; Tract's triggers are rerunnable single steps |
| Managed Agents (scheduled deployments, outcomes, hosted sandbox) | Moves repo and context to a hosted sandbox, away from SQLite people data; revisit for a hosted tier |
| Claude API directly (memory tool, programmatic tool calling, batch) inside Tract | Duplicates the CLI and needs an API key; programmatic tool calling doesn't support MCP tools (claude-api skill). Batch fits only if Tract ever runs bulk judging itself |
| Memory tool | The `.tract` file and SQLite are the memory; a third store would drift |
| W3C PROV as storage | A vocabulary for export; storing triples loses the file's readability |

## 15. Decisions only Jacob can make

1. **Is a URL-mode elicitation into Tract's app the canonical yes?** It changes how every write tool
   ends, and it's the cleanest reading of ADR 0001 found so far.
2. **May an MCP App's app-only button ever count as a yes,** and for which kinds?
3. **Per-run spend cap default,** and whether a capped run that stops mid-way keeps its partial work.
4. **Does agent cost and telemetry ever leave the machine** to the person's own PostHog? It contains
   prompts in full-content mode; metadata-only is the safe default.
5. **Should repo-only re-checks run in GitHub Actions,** making the repo, not the laptop, the thing that
   keeps facts true overnight?
6. **Should the public facts file be signed** (Sigstore attestations), making "verified" checkable by
   strangers and their agents?

## 16. What wasn't verified

- Which harnesses (Claude Code, Codex, Cursor, T3 Code) support URL elicitation, MRTR retries, resource
  subscriptions, the tasks extension or MCP Apps today. Everything in sections 3 and 12 depends on it.
- Whether `@modelcontextprotocol/server` 2.4.0 implements protocol 2026-07-28.
- Exact `claude -p` flag names for the budget cap and JSON schema output.
- How PostHog displays Claude Code's spans; DBOS TypeScript on SQLite; custom predicates on
  `actions/attest`; attestation availability for private repos; C2PA trust-list requirements.
- Nothing was implemented or run against Tract's own server.

## Sources

Context7 library IDs used: `/websites/modelcontextprotocol_io_specification_2026-07-28`,
`/modelcontextprotocol/typescript-sdk`, `/modelcontextprotocol/ext-apps`,
`/websites/apps_extensions_modelcontextprotocol_io`, `/modelcontextprotocol/registry`,
`/websites/code_claude_en_agent-sdk`, `/websites/nodejs_latest-v24_x_api`, `/asg017/sqlite-vec`,
`/open-telemetry/semantic-conventions`, `/websites/langfuse_self-hosting`, `/llmstxt/posthog_llms_txt`,
`/websites/promptfoo_dev`, `/promptfoo/promptfoo-action`, `/hexagon/croner`, `/websites/dbos_dev`,
`/websites/github_en_actions`, `/websites/sigstore_dev`, `/contentauth/c2pa-node`,
`/websites/a2a-protocol`. Claude API facts from the bundled claude-api skill (Anthropic docs, cached
2026-11-03).

Key URLs: modelcontextprotocol.io/specification/2026-07-28/changelog,
modelcontextprotocol.io/specification/2026-07-28/client/elicitation,
modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr,
registry.modelcontextprotocol.io/v0.1/servers, code.claude.com/docs/en/agent-sdk/cost-tracking,
code.claude.com/docs/en/agent-sdk/observability, posthog.com/docs/ai-observability/installation/opentelemetry,
promptfoo.dev/docs/red-team/mcp-security-testing, docs.dbos.dev/typescript/reference/methods,
docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations,
a2a-protocol.org/latest/specification, www.w3.org/TR/prov-o.
