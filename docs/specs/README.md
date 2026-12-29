# What Cofork is becoming, in specs

Jacob set this direction on 2026-12-28. These pages turn it into things that can be built and checked.
[audit.md](audit.md) holds today's code against each part of it.

> Cofork gives agents the ability to understand, change, experiment with and grow a business without
> rebuilding the infrastructure to do it every time. Cofork owns the commercial execution environment, not
> the intelligence operating inside it.

| Spec | What it settles | Today |
|---|---|---|
| [goals.md](goals.md) | A person hands a goal over once, with limits, and any agent carries it on | First version built |
| [live.md](live.md) | Offers in front of real visitors: pages, who sees which, what they did, when it stops | Not built |
| [capabilities.md](capabilities.md) | What anything Cofork can do has to say about itself | Partly there |
| [business.md](business.md) | The business as things agents share: segments, offers, experiments, results, what was learned | Partly there |

## The test for all of it

Jacob's: **can an outside agent discover a customer need, create an offer, deploy a page, acquire customers,
verify revenue and use that evidence to decide what to do next, entirely through Cofork?**

| Step | Today |
|---|---|
| Discover a need | Yes. Ideas with quotes Cofork checked on their pages |
| Create an offer | Yes. A version with its buyer, promise and price |
| Deploy a page | **No.** It can propose a page as a pull request in the product's own repo |
| Acquire customers | **By hand.** Words are drafted; a person sends them. A pack can spend, and there is no ads pack |
| Verify revenue | Yes: Stripe's receipt, read once a day, or a person's yes |
| Decide what's next | Yes, since goals can be handed over: a round reads the results and picks |

It passes when one run does all six on a real product with a real payment. Until then nobody may say it does.

## Why Cofork, when an agent has a terminal and a browser

The question that decides everything here. Each answer is judged by whether a very good agent could do it
alone, and whether someone already gives it away. Checked 2026-12-28.

| What Cofork would hold | Could an agent alone? | Already given away? | So |
|---|---|---|---|
| Results the agent can't write itself | No. It's the one being judged | Not across tools | **Own it** |
| One yes that holds: a budget, a deadline, allowed acts, enforced by something that isn't the agent | No. A promise to stop isn't a limit | Inside one vendor's agent: [Replit Missions](https://replit.com/blog/introducing-replit-missions), Nov 17 | **Own it, for every agent** |
| What worked in which conditions, over many businesses | No. It never saw them | Closed, inside ad platforms | **Own it**, but it needs hundreds of trials |
| Always being on | Not on its own | Common | Needed, not a reason to pick Cofork |
| Splitting traffic, flags, statistics | Yes | [PostHog](https://posthog.com/docs/model-context-protocol) and [LaunchDarkly](https://launchdarkly.com/changelog/experiments-for-agents/) let agents run experiments | **Rent it** |
| Pages, copy, checkout | Yes | [Lovable](https://lovable.dev/blog/introducing-growth-tools), [Replit](https://replit.com/blog/replit-agent-ads-commerce), [Stripe inside Claude](https://claude.com/resources/articles/claude-duet) | **Rent it** |

Self-reported results are the weak point of agents that run businesses: in
[Vending-Bench](https://andonlabs.com/blog/opus-4-6-vending-bench) what an agent says about itself and what
happened come apart. And companies selling "AI runs your company" have little to show: Polsia's founder put
churn near 50% in the first month and about one customer in ten at a dollar or more earned
([Mixergy, May 27](https://mixergy.com/interviews/is-polsia-a-250m-scam-i-asked-the-founder-to-his-face/)).

So the wedge is narrow and real: **the ledger every agent works against.** What was allowed, what was done, what
it cost, what truly came back. Everything else plugs into it.

**What could kill it:** Stripe, or the maker of the agent, shipping one record that carries an action to its
payment across tools. If that appears, build on it instead of beside it.

## Where the direction needs correcting

**50 offers on $200 can't be judged.** At $1 a click it buys 200 visitors, 4 for each offer. An offer that
converts 2% of people shows no sale at all 92 times in 100. Telling 2% from 3% takes about 3,800 visitors for
each offer, so 50 offers would cost about $191,000. $200 buys one honest question: two or three offers that are
very different, judged on replies, deposits and calls. Cofork should say so before it spends, and make the 50 as
ideas, where they cost cents. [live.md](live.md) makes it a rule.

**Goals can't outrun the evidence.** A round every hour on a product with nine visitors is a way to spend money.
A round a day, that may do nothing, is the default.

## Order

Each one is useful by itself and is what the next stands on.

1. **A goal handed over once.** Built.
2. **Somewhere that's always on.** Goals stop when the laptop closes and nothing can hear from a visitor.
   It's Jacob's call: it costs money and puts people's data on a server.
3. **Pages and what visitors did.** One offer, one page, one checkout, counted by Cofork and not by the agent.
4. **Two or three offers against each other**, with the rule above, stopping by themselves.
5. **One paid channel**, spending against a limit the ad platform holds too.
6. **What carried over** between businesses, once there are enough finished experiments to mean anything.

## Decisions only Jacob can make

Nothing here changes the six files he owns. These would, or go past an earlier decision:

1. **PRODUCT.md, section 3.** His direction names seven places: Explore, Business, Experiments, Goals, Assets,
   Results, Capabilities. PRODUCT.md says surfaces are "composable, not destinations in a sidebar", and section 8 protects
   that from agents. Read here as things you can open anywhere, not menu items. No change needed if that's right.
2. **PRODUCT.md, section 5.** The twelve business things sit on top of the ten there. Proposed sentence, to add
   after "can be a specialized composition of these primitives": *"Cofork ships these compositions: Business,
   Customer, Segment, Offer, Opportunity, Hypothesis, Experiment, Asset, Action, Outcome, Evidence, Goal."*
3. **ADR 0001: agents never send.** "Send approved campaigns" needs a new line. Proposed: *an agent may put out
   words a person approved, to an audience that person approved, within a goal they handed over. A first message
   to a stranger still takes its own yes.* Until he says so, nothing sends.
4. **ADR 0011: everything stays on one machine.** Step 2 above ends that for whoever turns it on.
5. **docs/done.md** parks generated pages until a stranger's branch gets its first merge. Steps 3 to 5 are those.
