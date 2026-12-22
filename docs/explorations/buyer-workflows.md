# Exploration: how buyers work

How Tract learns the way a buyer's business does its work, so a founder can pick where to enter, know who
matters and ask better first questions. Explored 2026-12-22 with [the method](../exploration.md), then built
the same day: [adr 0031](../adr/0031-how-buyers-work.md) has what was decided. This page keeps the research.

Jacob's words: "tract should understand business workflows", "trying to learn workflows so we can
understand how to find wedges, enter into markets, find stakeholder relationships". Then: "it's fine to be
opinions", it should "sharpen" over time, be "AI native", and be built as a general dev tool.

**How this reads the ask:** the workflows are the buyers', in the markets a product enters. The other
reading, how we work ourselves, is mostly covered by traces and desire paths (`tract paths`, adr 0027).

## The answer

Give each group of buyers a record of **one job, step by step**: who does it, with what, where it goes wrong,
and how we know. The record does three things:

1. **It shows what we don't know.** Every step says whether someone who does the work told us, or an agent
   guessed.
2. **It picks the next question.** The biggest unknown on the step a branch enters at becomes the one
   question in the next first touch.
3. **It makes a wedge a testable bet.** A branch names the step it enters at. Real replies confirm or break it.

The loop is: guess the job, take a view on where to enter, ask about the weakest step, hear back, let the
record correct itself, revise the view, test it as a branch. The record is worth having only if it changes a question or a branch. If it becomes a
diagram people admire, it failed.

## What Tract had before

| Need | Today |
|---|---|
| Who the buyers are | A group of buyers is a name and one line (`Subject`, `src/core/types.ts`) |
| What they said | Finds with exact words, link and themes (`Signal`). Nothing says which part of their work it's about |
| Where each person stands | Asked, told, tried, paid, left (`src/core/relationships.ts`). That's their relationship to us, not their role |
| Who else matters | Partners, as "who could send them". No payer, no one who can block |
| Where to enter | A branch changes a buyer, promise or price. It doesn't say which step of their day it touches |
| What to ask | A first touch is their words and one question (`src/core/firsttouch.ts`). Nothing helps pick the question |

## What the research found

Five agents: discovery methods, wedges, stakeholders, existing tools, and a dry run. **Read** means the page
was opened. **Snippet** means only a search result was seen, so treat it as weak.

### 1. An agent can draft a workflow, but can't know it

The dry run asked an agent to rebuild how a small pest control company handles a rodent job, from public
sources only.

| Result | Count |
|---|---|
| Steps drafted | 10 |
| Steps with an operator or technician's words, first hand | **0** |
| Resting only on vendor text | 6 |
| Partly backed by a state rule | 1 |
| Inferred | 2 |
| Unknown | 1: the rodent work itself |

It looked complete. It was mostly software vendors describing the problems they sell fixes for. The one
operator quote was inside a vendor's guide.

This doesn't prove public sources are useless. Reddit, the trade press and review sites refused the agent,
and both Reddit archives Tract reads were down when I tried its own reader (one returned 500, the other
timed out). That route is **untested**. Hacker News had one relevant comment from someone who did the job.

It does confirm why [research.md](./research.md) rejected a market model: "an agent would fill the gaps with
unsourced text". The answer is that every detail carries its source, and a guess gives way to anything better.

### 2. People who do the work leave most of it out

Three surgeons teaching a procedure omitted 71% of knowledge steps, 51% of action steps and 73% of decision
steps. Prompting raised what they described from 44% to 66%
([Sullivan et al. 2014](https://pubmed.ncbi.nlm.nih.gov/24667500/), abstract read). It's three people in one
field, so take the direction, not the numbers.

So asking "how do you do this?" isn't enough. Ask about the last real time, then what happened between two steps.

### 3. A handful of conversations finds the pattern

In one study, 34 of 36 common themes appeared by the sixth interview
([NN/g on Guest et al.](https://www.nngroup.com/articles/interview-sample-size/), read). Another reached 91%
of topics by the ninth, but needed 16 to 24 to understand the conceptual ones
([PMC9359070](https://pmc.ncbi.nlm.nih.gov/articles/PMC9359070), read). Five to nine people per group of
buyers is a fair first target.

### 4. Wedge advice agrees with itself, but isn't proven

Investors' and practitioners' criteria overlap: start beside the current tool, take money already being
spent, finish one whole job, have a next step to grow into.

- Bessemer: a wedge that lives "alongside" the incumbent, then offers a way off it
  ([read](https://www.bvp.com/atlas/roadmap-ai-systems-of-action)).
- Sequoia: start where the work is already outsourced, because the budget and the willingness exist
  ([read](https://sequoiacap.com/article/services-the-new-software)).

No study was found that predicts which wedge expands. One found no support for niche entry among new ventures
with little capital ([Bamford et al. 2009](https://emerald.com/insight/content/doi/10.1108/S1074-7540(2009)0000011003),
abstract only). No evidence was found that re-keying, waiting or spreadsheets predict adoption.

So a computed wedge score would be false precision. An agent's opinion is honest about being one: it says
what it rests on and what would prove it wrong, and it's revised as more is heard.

### 5. Four kinds of people matter, and small firms are thin

Buying models repeat the same roles: who pays, who does it, who can stop it, who vouches. Published group sizes
(5 to 16 people, Gartner, snippet) describe larger companies. No measured size was found for firms under 50,
where "the owner decides after asking peers" is a fair guess and no more.

Limits that bind here:
- LinkedIn bans scraping profiles ([read](https://www.linkedin.com/legal/user-agreement)).
- US email law has no exception for business email
  ([FTC, read](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business)).
- In the EU, people must be told you hold data about them that came from elsewhere, within a month at most
  ([Article 14, read](https://gdpr-info.eu/art-14-gdpr/)).

### 6. Nobody found does this for a market you're not in

| Tools | Whose work they learn | From | Give back |
|---|---|---|---|
| Scribe, Tango, Mimica, Celonis, Skan | A company's own staff | Screens, event logs | Guides, process maps |
| screenpipe | Yours | Your screen | Repeated steps |
| Dovetail, Listen Labs, Outset | Customers | Interviews | Themes, quotes |
| Clay, Unify, Common Room, Gong | Accounts | Intent, calls, enrichment | Lists, signals, contacts |

The gap is a workflow for a business you're **outside** of, with each step's source, stored locally and open to
any agent. Confidence is medium: it rests on vendor pages, and Apollo and 2026 research agents weren't checked.

### 7. Bad memory makes agents worse

Agents copy past records, including wrong ones. In one study, keeping every run scored 55% against 68% for a
fixed set of 100 records, and strict filtering reached 71%
([arXiv 2505.16067](https://arxiv.org/html/2505.16067v2), read). A guess stored as knowledge gets repeated,
so how we know travels with every detail.

## Seen in scored runs

Job `learn-work` gives a fresh agent four sources about covering a sick call: two owners who do it differently,
a scheduling company's page quoting an owner, and a city rule. It passes when nothing from the seller counts
as a buyer's word, both owners' accounts survive, no one is said to pay on nobody's word, and there's a view.

- The first run failed, and the tool was at fault. It refused an owner's own post because the agent had filed
  it under its community, with no way back. The agent then marked both owners as "a page".
- It also folded both owners into one detail under one person's source. The tool now says to send a second
  entry for the same step, and the check catches it.
- After both fixes `learn-work` passed every time: 7 of 7 with Claude Code (sonnet), 2 of 2 with Codex. It's one
  seeded case, so it shows the tool can be used right, not that it always will be.
- Telling agents to learn "on every job" made another job worse. `first-touch` failed 3 of 8, because the
  agent went looking at the buyers' work and skipped the post it was answering. Now learning is for finding people,
  reading replies and choosing where to enter, never while writing copy. `first-touch` then passed 16 of 18,
  against 15 of 16 on main the same day.

## The case against

- **It can become a way to avoid selling.** A better map of the buyer doesn't send a message. This earns its
  place only if the first message gets easier to write and better answered.
- **A plain Claude thread can draft the same ten steps.** The draft is worth nothing. The value is the record of who
  confirmed what, and that needs real replies.
- **It suits some products more.** A trade has a repeated job. A one-off purchase may not. So it's optional, and
  `tract start` doesn't ask for it.

## Next

1. **The screen, "How they work".** Drawn options first. Until then, `tract work` prints it.
2. **Named people.** Dana backed the "quote" step, so Dana can show as someone who does it, worked out when read
   and never written to the file.
3. **Do the step for them.** Once a view holds, the first thing a buyer sees is that step done on their own case.
4. **See the work itself.** A screen recording or an export a buyer shares beats any description.

## What would change my mind

- **Stop if** after five real conversations no detail changed and no branch changed.
- **Stop if** Jacob can't tell first touches drafted with the record from ones drafted without it.

## Not verified

- Whether operators talk about their work where Tract can read it. Both Reddit archives were down.
- Any wedge condition as a predictor. The evidence is advice and success stories.
- Buying-group size in small firms, and referral conversion rates (vendor figures only).
- The dry run is one job, one agent, 8 searches and 15 page reads. Another trade could go differently.
