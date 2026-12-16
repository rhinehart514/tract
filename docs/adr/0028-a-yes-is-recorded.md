# A yes counts only where Tract recorded it

Builds on 0001 and 0027 (least privilege on every surface an agent can reach).

Decided 2026-12-16:

1. **The CLI refuses a person-only command inside an agent harness.** Confirming, adding, moving or
   dropping a fact, merging a branch, resuming a community, saying what shipped, sharing people,
   setting the budget, merging subjects and starting a change an agent proposed (`personOnly` in
   `src/core/guardrails.ts`). A harness is known by a variable it sets in its agent's shell
   (`HARNESS_VARS`, each with its source). `--yes` doesn't get past it; the message names the exact
   command to ask the person to run. Outside a harness nothing changed.
2. **Every yes is recorded in the store with where it came from** (`truth_yeses`, `src/truth/yeses.ts`):
   app, api, terminal, or "before". An approval in the `.tract` file counts only when a yes for those
   exact words is recorded. Otherwise the copy reads "approved outside Tract, needs your look" in the
   Inbox and its panel, and nothing is sent, published or delivered on it.
3. **Upgrading keeps what was approved.** The migration marks every product Tract already knew; the first
   time each one's copy is read, the approvals its file holds are recorded once as "before". A product
   registered after that (a file an agent wrote) starts with none. A teammate's yes counts when it
   arrived through git in a commit by the teammate the approval names (adr 0027, sharing through the repo).
4. **The API records and flags.** A yes request without the browser's Sec-Fetch marks still goes through
   (the browser tests drive the API that way) but is recorded as "api" and leaves a line in Activity
   from "Not the app".
5. **`tract start` and `tract guard` write the harness's own rules** where it has them: Claude Code's
   `.claude/settings.json` `permissions.deny`, merged with what's there, for those commands and for
   `Edit(**/*.tract)`.

What this can't stop, said plainly: an agent runs as the person. It can unset the variables, call tract
another way than its deny rules match (`sh -c`, a full path), write the file with another program, read
the launch key from the served page and fake the browser's headers, or import Tract's own code and write
the store. What it buys: no quiet yes. Every way around it is a deliberate rule-break, and the file route
(the easiest one) no longer works at all. Fact confirmations are recorded but not yet checked against the
file, because Tract itself locks facts the code proves without a click; checking those is the next step.
