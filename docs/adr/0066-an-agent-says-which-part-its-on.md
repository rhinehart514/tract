# An agent says which part of the product it's on

Date: 2027-01-02

Status: built, and not asked of agents yet. Waiting on Jacob.

## What was wrong

A screen that shows the whole product and who's working where needs to know where each agent is. Reading it from the files an agent touches was right 73% of the time and said nothing half the time, under the 85% set for it.

## The decision

**The agent says it, in the protocol it already speaks.** Kind `product-part` lists the parts, read from the code. Want `on-part` says one, or `none`, or `new` with a name. It needs no yes: it starts, sends and approves nothing, and adds no tool.

**It's that agent's word, and is shown as that.** "Claude Code said they're on this", standing `believed`. It never counts as work done, and lapses after four hours of nothing.

**The list is shorter than the map's own.** Near twins are one ("Unsubscribe" and "Bulk unsubscribe"), and each part says which folders its code is in.

**Each connection is its own session.** Two Claude Codes on one computer are one speaker everywhere else, and would have written over each other here. The server fills it in, so an agent can't speak as another's.

## What trying it said

Fresh merged changes from six public products, each turned into a short request by somebody who never saw the list. The agents worked in throwaway copies.

| | Right when it started | Right at the end | Said it before editing |
|---|---|---|---|
| Bar | 85% | 90% | 90% |
| Claude Code (Sonnet 5.6), 72 tasks | 82% | 83% | 100% |
| Codex, 34 tasks | 70% | 70% | 97% |

So agents reliably say, and aren't right often enough to be taken as fact. Checking what they say against the files they change caught 4 of 21 wrong ones and raised 9 false alarms, so nothing here does that.

## Not done

- Nothing tells agents to say it. The words tried were a note in AGENTS.md and CLAUDE.md, and the server's instructions.
- A request about two things can only be said as the last of them.
- Over HTTP each request is a fresh connection, so two agents with one key there are one.
