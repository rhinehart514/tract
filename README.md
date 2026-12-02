# gtm

The state, rules and execution layer for go-to-market. Any agent plugs in through MCP; any person reads it in seconds on a canvas.
GTM truth lives next to your code, is verified against it, and nothing reaches a buyer without a person's yes.

## Four contexts

| Context | Owns |
|---|---|
| **Product Truth** | The Offer (one primary promise, audiences, pricing), claims anchored to code, strategy rules, proposals |
| **Live Signal** | Signals, entities, buyer objections, market snapshots, results by ref |
| **Strategy Canvas** | Frames (channel content), their invariants, coherence alerts |
| **Execution & Safety** | The account ledger (locks, cooldowns, exclusions, hard stops), action batches, gated outbound adapters |

They change each other only through domain events (`CodeClaimChanged`, `ProspectReplied`, `ObjectionSpiked`,
`ConversionDropped`, `CompetitorShifted`, `FrameLive`, …). See [GLOSSARY-MAP.md](./GLOSSARY-MAP.md) and [docs/adr](./docs/adr).

## Invariants the system enforces

- An offer has exactly one primary promise.
- A claim is verified only while its anchor in the code matches what a person confirmed. When code changes it, the claim goes stale, every frame using it is blocked, and an alert appears.
- A frame can't be staged on an unverified claim (never overridable) or past a hard channel limit (unless a person overrides with a reason).
- One-to-one frames lock their account: no other frame, product or agent can touch it. Nothing touches an account in cooldown, in conversation with another product, a customer, or excluded.
- A reply cancels everything queued for that account.
- Nothing leaves without an approved batch, inside the daily cap and sending hours, through a gated adapter.
- Agents propose rules and offer changes; only a person commits them to git.

## Files

```
your-repo/gtm/
  gtm.md         offer: promise, audiences, safety caps, market URLs, kill line
  claims.md      - id: text (source: path#phrase)      cite as {id}
  claims.lock    what a person confirmed (committed)
  rules.yaml     strategy rules
  plays/*.md     plays: sources and the channel they call for
  outbox/        pages and heroes written by the repo adapter
```

People data (entities, signals, frames, ledger, results) lives in `~/.local/share/gtm/gtm.db`, never in git.

## Use

```bash
pnpm install && pnpm build
ln -s "$PWD/bin/gtm.mjs" ~/.local/bin/gtm

cd your-repo && gtm init           # adds gtm/
gtm claims                         # what the code still backs
gtm claims confirm --all           # confirm after checking
gtm find                           # run the plays' sources
gtm market                         # snapshot competitor pages
gtm results import results.csv     # ref,kind,value,at
gtm                                # the canvas at http://127.0.0.1:4317
```

Agents: `{ "gtm": { "command": "gtm", "args": ["mcp"] } }`. Read: `get_offer`, `get_signals`, `get_coherence_alerts`,
`get_canvas_frame`, `get_architecture`, `get_agent_requests`. Safe writes: `draft_frame`, `stage_action_batch`,
`propose_offer_change`, `propose_rule`, `propose_architecture` (writes a branch), `link_evidence`, `record_reading`, `resolve_agent_request`,
`record_result`, `record_buyer_signal`, `capture_market_snapshot`. Never exposed: approve, override, commit, confirm, send, merge.

The app is an IDE for distribution: Index, Canvas, Gallery and Compare work on the product's map in
`gtm/architecture.yaml` (what exists) and `gtm/branches/*.yaml` (possible futures). The agent bar files a request.
If the Claude Code CLI is installed, `gtm open` starts it headless for each request, with gtm's read and propose tools
and read-only access to the repo: no shell, no edits, no web. Otherwise any agent on `gtm mcp` picks it up. The answer
lands on the map as dashed changes: keep or skip each one in place, or keep all. Only your click writes production.

Connectors: gtm builds no integrations. Connect tools in Claude (claude.ai/settings/connectors: Vercel, Gmail, Stripe,
HubSpot and the rest), then turn each on per product in the app's Connectors view. Agents get only tools whose names
read (get, list, search…) and never ones that could change, send or expose secrets; a tool that can't be limited that
way (one catch-all `exec`) can't be turned on. Runs use Claude Code's restricted mode, so your own Claude settings and
allow rules never apply, and anything gtm didn't name is denied. Numbers land on map nodes as readings; notable
things land as finds. Only a person turns a connector on: no MCP tool can.

Try it: `cd examples/strelva && gtm register . && gtm find && gtm`.

## Gate

`pnpm check`: typecheck, lint, tests, build.
