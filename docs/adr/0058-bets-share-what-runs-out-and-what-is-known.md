# Bets share what runs out, and what is known

Date: 2026-12-31

## What was wrong

Agents working on one business knew too little about each other. Across ten businesses, three ways each, 23% of their searches repeated one that was already done. The same work kept as plain notes gave 218 verified results for $1.29; Cofork gave 182 for $1.90, which is 0.56 times as much per dollar. Nothing said which of several ideas deserved the next hour or dollar, and nothing said when one should stop.

Jacob asked for three general primitives on 2026-12-31, not features for one business: shared research, resource allocation, and evidence-based continuation.

## The decision

**What's been looked into is one shared answer.** An agent says what it's about to find out (`look-into`) and is told which of it is its own to do, which somebody is on, and what's known. It says what came of it (`found-out`), nothing there included. Kind `research` shows each question as open, held, known, nothing there, out of date, or changed underneath: an answer read from a file stops holding when the file changes. It covers a search, the code, a rival and a sum alike. `src/core/research.ts` works it out on read; there's no table.

**Each bet says first what would justify going on.** `set-terms` on an idea gives its steps (what's counted, how many, by when) and what ends it. What's counted fits the bet: replies for a sale, clicks for a search page, signups out of visits for a product, introductions for a partner, cost for each customer for an ad. Once it has begun only the person can change it. Whether it's met is worked out from the numbers (`src/core/terms.ts`), and "can't be told yet" is said as that.

**Five things that run out are shared between an objective's bets.** Agents' work, money, the person's decisions, people to write to, and time. The person gives them once (`give-resources`, which needs their yes). `src/core/allocate.ts` shares them in rounds: everyone starts small and equal, and each step shown doubles what a bet may use. An agent asks for a turn (`take-turn`) and is told which bet is next, what it may use and why. One turn in four goes to whichever has had the fewest.

**The five are never added into one score.** A decision has no price in dollars. Where two bets are level, the one that has asked less of the person goes first, whatever the other cost.

**Going past a share is refused when it's asked for**, on any route an agent has. The person's own asks aren't limited.

**What an agent writes down is told apart.** A result counts toward a bet when it carries its source's own id, and is shown as "on an agent's word". Money counts only once a person or its own tool confirms it.

**An agent's slips in form are put right, not refused.** `src/env/meant.ts` moves what was put in the wrong place. A real run showed agents losing up to four turns on one message. What still can't be read is refused with an example to copy.

## What was considered

- *One bar for every bet, such as a reply.* It starves search, product and partnerships, which show something else first.
- *A score from a model of how promising each is.* It can't be checked, and it would sound sure.
- *A bandit that picks by estimated odds.* With a handful of turns a bet, the estimates are noise. Doubling on shown steps needs none, and explains itself in a sentence.
- *A log of searches.* It stops repeats and says nothing about what's known, what's still open or whether it still holds.

## Not done

- A bet's terms can't count records of a kind the business was taught (adr 0056).
- A person has no form for terms: an agent writes them, or they're typed as JSON.
- Nothing is learned yet from how earlier shares turned out, and nothing crosses from one business to another. That needs the owner's permission, outcomes that compare, and a guard against conclusions from unrelated markets.
- Work still stops when no agent is connected.
