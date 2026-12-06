# Evaluation: Tract against real products

Four evaluations ran on 2026-12-06, each on isolated copies, never on real data:
- [RodentRadar](./rodentradar.md)
- [Buffalo Projects](./buffalo-projects.md)
- [Tract on itself, with the agent loops](./tract-and-agents.md)
- [100 heterogeneous businesses](./hundred.md)

Round 2, the same evaluations rerun on `main` after the fixes, with both rounds side by side: [round-2.md](./round-2.md).

Total agent spend was about $1.90. This page ranks what they found, names the few pieces of work that matter, and sets the order of work. It replaces adding foundation. The architecture is enough; its utility isn't yet.

## The verdict

Tract understands a product quickly. It showed RodentRadar's claims with their proof in about 25 seconds. From a bare clone it proved 4 of Buffalo Projects' 5 facts in 28 seconds.

But on all three real products, it hasn't yet moved a number:
- **Nothing it made could reach a buyer.** Its own checks blocked a good reply.
- **A sale or a visit couldn't be traced back.** RodentRadar drops the ref before checkout, Buffalo's analytics strips it, and connector discovery found no tools at all.
- **The biggest levers were in the product's own code,** and Tract had no way to hand them over.

At 100 products, every read recomputes the whole portfolio: 6.6 seconds for the home, 852KB for `get_portfolio`. Your attention breaks first: 972 decisions are waiting, and 61% of them don't need you one at a time.

## Measurements

| Measure | RodentRadar | Buffalo Projects | Tract | At 100 |
|---|---|---|---|---|
| Time to first useful view | ~25s | 28s from a cold start | not measured | home 12–19s |
| Time to first work done for you | ~1 min, then blocked by a check | strategy, then stuck as an idea | 15s, wrong in one sentence | not measured |
| Manual steps (avoidable / total) | 12 / 17 | many: setup, facts, no counter | not measured | ~1,500 setup actions |
| Results that came back | 0: ref lost before checkout | 0: no tool measures the site | 0: discovery finds no tools | not measured |
| Bet can count itself | no (no connector) | no (GA4 strips ref; weekly math wrong) | no (counting products wasn't possible) | bookings, calls, donations, listings never count |
| Same thing shown in several places | days left: 71 vs 72 | money words on a free product | "Checks pass" next to a 447-character post | 48 identical decisions |

## The five pieces that matter

Each is one reusable piece across every product. These are the workflows that move numbers.

1. **Count it.** Bind a bet to its number once: what counts, from which source, and whether it's a total, a weekly rate, distinct products or returning visitors. Tract proposes the binding and the source from what's connected and from the product's code. A number nobody can count is a decision ("add PostHog to buffaloprojects.com"), not a silent "not measured".
2. **Find and answer.** Agents with web search find people asking, group them by theme, check each theme against the code, and draft the replies. It reaches you as one decision per theme with a template yes, then goes out through your accounts. Relationships update from it.
3. **Ship and tell.** What shipped becomes a changelog and posts, checked and sized for each channel. They publish as a PR or as prefilled links. Tract notices the merge and tells the people who asked.
4. **Change the product.** When the lever is code (carry the ref through to Stripe, keep `ref` alongside UTM tags, offer the weekly email outside the map), an agent prepares a pull request in the product's repo. Your merge is the yes (ADR 0010).
5. **Prove it.** On register and on change, facts are re-proved against the code, and agents propose code proof for docs-only facts. Only real judgment calls reach you, like "every kit gets a review" versus "only night 1".

## Designed out for 100 businesses

| Constraint | Design change |
|---|---|
| Whole-portfolio recompute on every read and change | Store each product's row and decisions; recompute only the product that changed; page and cap every agent read |
| 972 decisions, 48 identical | Group by shape across products ("48 products: check facts on every commit. Set it up for all?"); settled decisions expire; one yes covers a batch |
| Setup per product | Grants, hooks and defaults set once for the portfolio; facts re-proved automatically |
| 100 dirty repos | Tract keeps `.tract` changes as one tidy commit or a PR per product, at a time you choose (needs your call) |
| No portfolio spend cap; pulls one at a time, only while the app is open | One daily budget for the portfolio; parallel pulls with limits; a schedule that runs without the app |
| An agent on one product can read another's customers | MCP access scoped to the product or business being worked on |
| Nothing learned carries over | Channels as shared subjects across the portfolio; channel results compared, with scope and decay (ADR 0016) |

## Order of work

1. **Now:** unblock measuring and executing.
   - Connectors found through the Agent SDK, counting products, counting zero, one date, merge detection.
   - Web search for agents, what shipped as agent input, no size cap, list numbers no longer blocking, X length, unresolved placeholders blocking approval, finds grouped by theme.
2. **Next, in parallel:**
   - **Change the product and prove it.** Code levers handed off as PRs, plus re-proving facts on register. Started.
   - **Count it.** Bindings, rates, returning visitors, and wording that fits free products.
   - **The 100-business constraints.** Incremental portfolio, capped reads, grouped and expiring decisions, MCP scoping.
   - **Two bugs that block the app.** The empty notification layer covers the top bar, and agent runs lose their final answer.
3. **Then:** run the same three evaluations again and compare the numbers in the table above.
