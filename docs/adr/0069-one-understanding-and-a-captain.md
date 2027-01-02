# 0069. One understanding of the product, and a captain that acts on it

Status: built on a branch. Not yet run on a real product: every check so far used a stand-in for Claude Code.

## The decision

**One understanding, worked out when it's looked at.** Kind `whole` (`src/env/whole.ts`) is the product at one of three distances: all of it, one part (`look` at a part), or one piece of work at its own address. It arrives by itself when a coding agent starts, under 9,000 characters. Every line is `fact` (code, git or a tool), `said` (a person's own words) or `agent` (an agent's word). A direction nobody has agreed is never passed on: an agent hears that one waits, not what it says.

**An agent reads what the code reader can't.** The code reader only draws Next.js. For everything else the captain reads the product once (`src/core/reading.ts`) and says its parts and what's missing. Every claim names files, and one that names files that aren't there is thrown away. It's drawn marked as an agent's reading. Later only parts whose files changed are read again. On Next.js the code stays the source, and the reading only adds what each part does.

**One captain a product, off until a person turns it on.** The plan they say yes to is `captainTerms` (`src/core/captain.ts`), and the same sentences are beside the button, so one signed press is a yes to what was read. It wakes on what changed, found by plain code comparing what was with what is. Nothing different means no model runs.

**Every gap becomes a move, and it starts on the best one.** Moves (`env_moves`) are one ranked list. One agent at a time does work that can be undone: code on a branch here, words to send, something found out. The captain reads what came back, Cofork runs the repo's own tests, and only work that holds is brought, with the one yes it needs. At most three finished things wait at once. Yes to code merges it into the branch the person's copy is on, only when nothing of theirs is unsaved and it fits. Nothing is pushed.

**It learns from the answers.** No and "do it differently" take a reason. A turned-down idea isn't brought again unless something real happened since, and then it says what.

## What holds it, in code

| Limit | Where |
| --- | --- |
| $5 and 4 pieces of work in 24 hours unless the person says otherwise, money set aside before a run starts, Cofork's own daily budget on top | `roomOf`, `jobCap`, `gtm.budget.take` |
| Only a person's signed press turns it on, raises its limit, answers it or tells it something | `src/env/captainacts.ts` |
| Pause and off stop what's running at once | `haltCaptain` |
| What it starts can't start anything, and what it writes never wakes it | `jobOf`'s short list of acts, `ownRequests` |
| It can't send, spend, merge, put live or connect | no such act is in reach of its runs |
| Words from users, the web and the repo are fenced, and lines that read as orders are taken out | `cleanOutside` |

When Claude Code can't start, nothing is counted as used, the screen says why, and it tries again every two minutes.

## Turned down

- **Writing the understanding into AGENTS.md.** Free everywhere, stale on every branch, and it puts customers' words in git.
- **A model that answers questions about the product.** Money on every question, and it blurs who said what.
- **Handing agents packets of work.** Makes Cofork a task list. One part stayed: work arrives with its why.

## Not done

- It runs on Claude Code only.
- Nothing measures yet whether its moves got anyone users. Whether work helped is still worked out from the numbers (0034).
