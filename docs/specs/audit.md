# Today's code against the direction

2026-12-28, on this branch. Read from the code, with the checks and tests run. "There" means it works in the
code; it doesn't mean a stranger has used it.

**In short:** the ledger side is mostly there and is the hard part to copy. The live side isn't there at all: Tract runs
on one laptop, so no visitor can reach anything it makes and it can't hear from one. The way capabilities
describe themselves is half there.

## Section by section

| | Direction | Verdict | What's there | What's missing |
|---|---|---|---|---|
| 1 | Agents are interchangeable; Tract holds state, permission, execution, results | **Mostly** | One protocol of two verbs for every client; Claude Code and Codex both do Tract's work; state outlives any run | A third runtime (the evals ask for three). Execution is on the laptop |
| 2 | Twelve business things, linked | **Partly** | Business, goal, idea, evidence, asset, action. Offers, segments, customers and outcomes exist inside others | Offer, segment, customer, experiment and outcome as things of their own; links from a payment back |
| 3 | A registry of capabilities, exposed everywhere at once | **Partly** | Acts and packs: input, what happens, undo, spends. One entry reaches app, API, MCP and CLI | What it gives back, what it needs, how it's proven, how it's done so far |
| 4 | Experiment infrastructure | **Missing** | Versions with predictions, before and after judged from numbers, a money limit | Pages, who sees what, events from visitors, statistics, stopping by itself, going back |
| 5 | Goals that carry on | **First version, new** | Target, money, last day, allowed acts, rounds, any agent, take back | Laptop closed; most per sale; refunds; money held outside Tract |
| 6 | Agents working together | **Mostly** | Shared state, presence, what's open, trying to prove an idea wrong | Claiming a piece of work; disagreements that stay visible |
| 7 | Learning that carries over | **Early** | Conclusions from other businesses, closest first, matched on shared words. An embeddings table nothing uses | Finished experiments with size, cost, conditions and how sure; doing it again elsewhere |
| 8 | Seven surfaces | **Mostly, another shape** | Any kind of thing opens and can be acted on with no new code | Experiments and Results as kinds; see the PRODUCT.md note in [the overview](README.md) |
| 9 | Technology | **Half** | Postgres, append-only statements, modular monolith, typed schemas, scoped keys, signed yeses | Durable jobs that outlive the app, events in, versioned page releases, secrets kept from agents on a server |
| 10 | The six-step test | **4 of 6** | Need, offer, revenue, what's next | Deploying a page. Customers are won by hand |

Since this was read: signals, flows and wakes (adr 0042) add a way for something that happened to wake an agent,
while Tract is open. No verdict above has been re-scored for it.

## His five examples

| Example | How far it gets today | What stops it |
|---|---|---|
| Find people who'd buy | Problems, segments in words, quotes checked on their pages, people found | No live pages, so no measured customers |
| Test 50 ways to sell on $200 | 50 as ideas with sums | No pages or ads. And $200 can't tell 50 apart ([why](README.md#where-the-direction-needs-correcting)) |
| Discover products worth building | A goal, ideas, evidence, trying to prove them wrong | Doesn't watch markets over time. No purchase tests |
| Turn rivals' weaknesses into customers | Rival pages are kept and their changes noticed | Complaints and prices aren't watched. No migration tools |
| Each business helps the others | Conclusions carry over as reading | Nothing carries out what worked |

## Where it's exposed

1. **Everything rests on a laptop being open.** It's the first thing a buyer would hit.
2. **Stripe is read once a day, through an agent.** The number everything is judged by should arrive by itself.
3. **What a pack says it did is believed.** Only money is checked against its source.
4. **Agents over MCP are told apart by the name they give.** Fine on one laptop, not on a server.
5. **An older way in still exists**: the MCP tools beside the two verbs (37, down from 58), and a few app routes for
   settings, starting and recovering (adr 0036, 0042). The board's screens and routes are gone.
6. **Unmerged work overlaps this**: the control-plane branch (limits, 1,140 lines), #86 (an hourly market loop) and #110
   (search research). The limits here replace the first. The other two fit as things a goal may do.

## What the evals say

`pnpm evals`, before this work: 5 of 21 pass, 1 fails (a third agent runtime), 15 can't be proven yet. Goals don't
move that count: the ones about results need real businesses and time.
