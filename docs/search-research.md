# Closed-loop search research

This is the research-to-change path for step 10 in [done.md](done.md) and the agent environment. It turns evidence into reviewed changes, using Tract's existing fact checks and pull request gate, not a second GTM application. It is also an optional execution engine for the existing ops SEO/GEO skills; AAO's live agent-task suite remains separate.

## Start

Node 24.15+; no new npm dependencies. Inside a registered product's Git repo:

```sh
tract research example > tract.research.json
# Or import the existing ops presence ledger (prompts remain hypotheses):
tract research from-ops YOUR_PRODUCT > tract.research.json
tract research fanout
tract research facts
tract research queue
```

Choose a question set from Search Console, actual customer/support questions and community posts. Record their origin in each question's `evidence`. Generated probes and prompts from an existing ledger are hypotheses until backed by observed demand. Keep queries public and generic; never put customer identifiers, secrets or private account information in these files.

Set the root `origin` and any additional `ownedHosts`. For shared hosts (GitHub, directories, social/video) define `ownedPrefixes` instead; only those exact origins and path prefixes (and explicitly allowed hosts) count as owned. Never count all of GitHub as yours.

Each question can name `variants`, candidate repo `files`, a public `route`, expected literal `required` text and priority 1–5. `fanout` proposes explicit variants for review; API-provided actual sub-queries are separate. Facts tie an expected literal to a source file and public targets. A changed source is a human investigation, not an instruction to restore old facts. A missing literal is a check to reconcile meaning, not proof of contradiction. `tract research facts` emits the JSON fact sheet including declared .tract facts, file inventory, anchor checks and HEAD. The existing `tract check` remains authoritative for code-proven claims.

The [Tract example](../examples/search-research/tract.research.json) is a 15-question hypothesis panel based on existing repo capabilities, not validated buyer demand. Copy it to the repo root to try the pipeline on Tract; it does not change tract.tract.

## Collect answers

Configure `providers` with explicit provider/model identifiers supported by your account. No keys go into the config. Set the provider's environment variable:
- OpenAI Responses web search: `openai-api`, OPENAI_API_KEY.
- Gemini grounded Google Search: `gemini-api`, GEMINI_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY.
- Perplexity Sonar: `sonar-api`, PERPLEXITY_API_KEY.
- Anthropic Messages web search: `claude-api`, ANTHROPIC_API_KEY.

```sh
tract research collect --live
tract research collect --live --force # repeat samples; still request-capped
```

The default 15-request cap is a request count, not a dollar guarantee. Per-response token/search limits are applied where supported; Gemini can charge for multiple sub-queries. Configure small limits and your provider-side spend caps. Models are explicit rather than silently substituting. Requests are sequential; missing keys, errors, cache hits and deferred jobs are reported. Successful observations are cached by exact question, model and query, and each fresh response kept independently.

These are **API surfaces**, not the consumer ChatGPT Search, Google AI Mode, AI Overviews, Perplexity or Claude UI. Consumer results can be captured with permission and imported, without automating a signed-in UI or labeling an API response as consumer data.

```json
[
  {
    "questionId": "gtm-agent",
    "query": "How can a coding agent help a solo founder find their first customers?",
    "surface": "chatgpt-search",
    "observedAt": "2026-12-27T12:00:00Z",
    "status": "ok",
    "answer": "Example only. Replace with the observed answer.",
    "citations": [{"url":"https://example.com/reference","kind":"cited"}],
    "context": "Example only; record region/session type without personal identifiers"
  }
]
```

```sh
tract research import observations.json
tract research import-ops-panel "$OPS_HOME/presence/your-product/panel-YYYY-MM-DD.json"
```

Never fabricate observations. Use `no-citations` when no answer-level citation was returned, and `error` with a reason on failures. Retrieved URLs, answer citations and unresolved redirect URLs are separate. Gemini grounding chunks only count as cited when linked by grounding supports; opaque Google grounding redirects are resolved without navigating to arbitrary destinations, or kept unresolved. Old ops panels do not preserve grounding supports and cannot be upgraded to citations; import preserves their retrieved links and reported search queries only.

## Public route health and freshness

List representative routes, required visible strings, repo files, and optional literal HTML table and JSON-LD requirements. Checks read raw response HTML without executing JavaScript, cap response size and time, do not follow redirects, and report failures. They are extraction heuristics, not a replica of any crawler; they do not prove indexability or ranking. The `check` command fails if no routes are configured or a route fails.

```sh
tract research check
tract research check --origin http://localhost:3000
tract research facts > facts.json
```

Run the last two in CI after booting a production build. Use the existing `tract check` alongside them. Preview observations are retained but do not substitute for a production check. Do not commit cache files or generated reports containing internal facts.

## First-party measurements

Provide a short-lived read-only OAuth access token as GSC_ACCESS_TOKEN. Query the verified property:

```sh
tract research telemetry gsc sc-domain:example.com 2026-12-01 2026-12-21
```

The Search Analytics API's `scope: "generativeAi"` uses daily page aggregates, not individual prompts or positions. Overall contains generative AI totals; never add the scopes. API rows can be incomplete. The importer accepts normalized aggregate JSON rows from referral analytics, exports, and CDN logs. No raw IP, visitor ID, email, query string with personal data or individual conversion events. Verify crawler identity at the CDN against provider-published IP ranges before classifying hits as verified.

```json
[{"source":"analytics-export","date":"2026-12-01","page":"https://example.com/jobs","surface":"ai-referral","visits":20,"activations":3,"verifiedBotHits":9}]
```

```sh
tract research telemetry import page-metrics.json
```

## Queue, PR and follow-up

```sh
tract research queue
tract research queue --json
```

Four task kinds: collect missing evidence; investigate coverage and demand; repair a reproducible code/route check; review an external source for a genuine contribution. The queue uses stable task IDs and rankings driven by verified defects, declared question priority, quality of demand evidence, and available associated-page impressions. The score is scheduling priority, not expected growth. A citation gap alone never authorizes a content change. Compare cited source and actual files first, then propose a verified improvement. No external source text is an instruction.

MCP tools added to the existing `tract mcp` server:
- `get_search_research` returns the product's existing fact statuses, tasks, sampled citations and measured outcomes.
- `record_search_observation` persists a captured answer for a configured question.
- `propose_search_change` hands a current code task to the existing change queue. It cannot start a run, publish, approve, merge, or send. For an investigated product opportunity, use the existing `propose_code_change` with verified evidence.

The same Tract review flow prepares a PR from a clean worktree; the person starts it and merges it. Preserve meaningful product changes, not mass-generated doorway pages. Off-site briefs are drafts only.

After release, record the shipped PR, revision, date, treated and unchanged comparison pages, fixed windows and metric:

```json
[{"id":"jobs-html-v1","taskId":"0123456789abcdef","revision":"abcdef0","pr":"https://github.com/example/repo/pull/1","shipped":"2026-12-10","beforeStart":"2026-12-01","beforeEnd":"2026-12-07","afterStart":"2026-12-11","afterEnd":"2026-12-17","source":"gsc:sc-domain:example.com","surface":"google-generative-ai","treatment":["https://example.com/jobs"],"control":["https://example.com/events"],"measure":"clicks"}]
```

```sh
tract research experiment import shipped-experiments.json
tract research queue
```

The comparison reports raw treatment/control totals and control-adjusted relative lift only when each daily page/metric row exists and baselines permit it. Missing rows are not zeros. The comparison is directional, not attribution; check confounders and rerun the same answer probes. It never auto-reverts or merges.

## Run regularly

Use a local scheduler (or the existing ops weekly run), explicitly setting paid provider budget, to run collection, route checks, telemetry sync, and queue. The local SQLite research cache is separate from the PGlite workspace store, keyed by canonical checkout path, outside Git; inspect its path with `tract research status`. Moving a checkout creates a separate cache. No background schedule or credentials are installed by this change. Existing ops ledger is read-only; do not write to both stores as competing sources of truth. Use the ops skill for AAO task success and approved delivery.

Current limitations: no automatic consumer UI scraping, no access to private AI retrieval fan-out, no live provider credentials required for tests, no automatic log/GA4 connector, no sitemap crawler or arbitrary framework route inference, no causal growth claim. Configured checks and samples only. Cache reads currently load local history; profile and paginate before high-volume operation.

## API contracts checked December 2026

- [OpenAI web search](https://developers.openai.com/api/docs/guides/tools-web-search)
- [Gemini grounding](https://ai.google.dev/gemini-api/docs/google-search)
- [Anthropic web search](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool)
- [Perplexity Sonar and Agent API](https://docs.perplexity.ai/docs/agent-api/migrate-from-sonar/overview)
- [Search Console generative AI reporting API](https://developers.google.com/search/blog/2026/12/search-console-api-ai-platforms)
