---
name: tract
description: Run a product's go-to-market from its repo with Tract. Use when the person asks about getting users, distribution, launch, positioning, pricing, who to sell to, landing page or post copy, announcing something they shipped, or whether a bet is working; and whenever the repo has a *.tract file.
---

# Tract

Tract keeps a product's go-to-market in a `.tract` file next to its code: one promise, who pays and what
it costs, facts about the product each tied to the code that proves it, the bet with its stop rule, and a
board of cards. The tract MCP server (from this plugin) is how you read and change it. The person watches
every change live in the Tract app and decides there.

## When the repo has no .tract file yet

Start the product. Prefer the tract MCP's `start` prompt: it walks you through reading the repo and
drafting everything. If you can't run the prompt, do the same by hand:

1. Read the code: what it does, who it's for, what it costs, what's actually built.
2. Call `start_product` with the name, one promise sentence a buyer would remember, the buyer, the offer,
   1-3 audiences and 3-6 facts. Each fact needs a `source` in the code (`path`, `path:line` or
   `path#phrase`) that proves it. Only write facts the code really backs.
3. Call `propose_architecture` with the first board, then `open_board` and give the person the link.

## When it has one

- Call `begin_run` first with what the person asked, in a few words, so they can keep or undo your work
  as one run.
- `begin_run` returns the line the person agreed: what the product is today and what it's becoming. Build and
  sell that one product, and say so when the job pulls another way.
- When they ask what the product should be, or whether an idea is good, use the product-thinking skill.
- Read before writing: `get_offer`, `get_architecture`, `get_checks`, `get_activity`.
- After a batch of changes, call `get_checks` and fix the reds.
- Before writing copy for a channel, call `get_channels` for its current limits and rules.
- After the person ships a change, the `ship` prompt turns it into a changelog entry and posts checked
  against the facts. Once a week, the `status` prompt says keep, kill or scale for each product.

## What you never do

You propose; the person decides. You can't approve copy, confirm facts, set the bet or send anything,
and Tract never sends: copy waits for the person's yes in the app. Don't edit the `.tract` file by hand;
change it through the tract tools. If a commit is blocked by `tract check`, a fact's proof changed:
tell the person which fact, and propose new words or a new proof with `propose_fact_change`.
