# Offers in front of real visitors

Not built. This is the largest gap between Cofork and its direction: nothing it does reaches a visitor, and it
can't hear one.

## What a person can do

"Try two ways of selling the inspection kit: $29 for the kit, or $49 with a call. Spend up to $100. Stop the
one that's clearly losing." They see both pages before anything is public, say yes once, and watch which one real people paid for.

## What Cofork owns and what it rents

| Part | Who | Why |
|---|---|---|
| Which offer a visitor was given, kept the same each visit | Cofork | It's half the record |
| Every visit, step and payment | Cofork, straight from the page and from Stripe | The agent being judged can't be the one that writes it |
| When it stops, and going back | Cofork | It's a limit |
| Hosting the page | Cloudflare first, by adapter | Can be scripted today without anyone's review |
| Checkout | Stripe payment links | Same |
| Flags and statistics inside a product that has PostHog | PostHog, by adapter | Already good |
| Making the page | Any agent | Cofork doesn't care which |

## An always-on home

The same Cofork, running on a small server the person owns or that we host. It serves pages at `/o/<offer>`, takes
events and Stripe's webhooks, and runs goals. The laptop app connects to it. The `.tract` file stays in the repo.

People's names, replies and addresses don't move there unless the person turns it on. Keys stay in the server's
own secret store and are never readable by an agent.

## An experiment

| Has | Rule |
|---|---|
| A question | "Which gets a deposit?", written before it starts |
| Offers | Each its own version, price and page. A control is optional before there's a product |
| Who sees it | Everyone, or a link's audience. A visitor keeps their offer by a first-party id for its whole length |
| What counts | One thing, picked first: paid, deposit, booked, replied, signed up |
| Money | From the goal it belongs to |
| It ends | On its day, its money, or one of the rules below |

**It says what it can learn before it starts.** From the money, a cost for each click and a rough rate, Cofork works
out how many visitors each offer gets. If that can't tell them apart it says so and offers fewer offers, a
stronger thing to count, or more money. 200 clicks over 50 offers is refused as an experiment and offered as 50
ideas.

**It stops one by itself only when** it has had its planned share of visitors and is clearly behind, or something is
broken: no events arriving, a page that's down, a price that doesn't match its checkout, refunds. Looking every day and stopping on
a good one is how people fool themselves, so a winner is only named at the end, or with a method made for
looking early (always-valid intervals).

**The answer** is one of: this one, neither, can't tell yet, it broke. With the visitors, the payments, the cost for each, and
what else changed that week. Worked out from the numbers when someone looks, and never written by anyone (adr 0034).

**Going back** is putting the earlier page back up. It takes seconds and needs no yes.

## Paid channels

One first. Google's campaign total budget is a real cap, so Google holds the limit too, though its official MCP can't make campaigns.
Meta has a campaign cap from $100 and [its own MCP](https://developers.facebook.com/blog/post/2026/07/16/meta-ads-mcp-server).
A channel that can't hold a cap can't be handed over.

## Done when

1. A page made by an agent is up at a public address after one yes, and one real visit shows in Cofork that the
   agent didn't report.
2. A visitor who comes back a week later sees the same offer.
3. A real payment arrives by webhook and lands on its offer within a minute.
4. Pulling the page, or a broken checkout, stops the spending without anyone looking.
5. An experiment too small to tell says so before a dollar goes out.

## What it needs from Jacob

A place to run (money), a domain, and a yes to people's data leaving the laptop.
