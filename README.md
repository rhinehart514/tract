# gtm

Find people worth talking to, write to them yourself, approve the exact text, and see what fed what.
Works like Pen: plain files in each product repo, a local app, and an MCP server for agents.

- **In the repo (`gtm/`, committed):** `gtm.md` (message, pillars, buyer, disqualifiers, offer, kill numbers),
  `claims.md` (every number or fact a message may use, with its source), `voice.md`, `plays/*.md`.
- **On your machine (`~/.local/share/gtm/gtm.db`, never in git):** people, cards, drafts, every send, every click, the run log.
- **Agents (MCP):** read the truth, add signals, attach suggestions and critiques, log outcomes, propose rules.
  There is no tool to approve or send. Only your click in the app does that.

## Use

```bash
pnpm install && pnpm build
ln -s "$PWD/bin/gtm.mjs" ~/.local/bin/gtm   # once

cd ~/Desktop/strelva && gtm init strelva Strelva   # adds gtm/ and one pointer line in AGENTS.md
gtm find                                          # run the play sources
gtm                                               # open the app at http://127.0.0.1:4317
```

Agents: add to your MCP config

```json
{ "gtm": { "command": "gtm", "args": ["mcp"] } }
```

Try it without touching a product repo: `cd examples/strelva && gtm register . && gtm find && gtm`.

## How sending works

Approve binds the exact recipient, subject and body. Edit anything and the approval is gone.
"Open in Gmail" opens a filled-in compose window; you press send there. "I sent it" records the touch.
Nobody gets more than one email a week across all your products.

## Checks on every message

Under 100 words, one question, no links on a first email, more "you" than "I", a short plain subject,
every figure backed by `claims.md` (unbacked figures block approval), nothing from `voice.md`'s Avoid list.

## Gate

`pnpm check` runs typecheck, lint, tests and the build.
