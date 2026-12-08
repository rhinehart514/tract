# Strelva by hand, 2026-12-08 to 2026-12-22, everything out at once

Two weeks of running Strelva's go-to-market through Tract before more Tract code depends on guesses.
The question: does a post in one channel bring agency sign-ups we can trace to it, and which channel?

## Setup (done 2026-12-08)

- Strelva PR 680 (https://github.com/Strelva/strelva-app/pull/680, branch `tract/dogfood`):
  - a sign-up names the link that brought it (`?ref=` kept on pageviews and added to the waitlist lead as
    "From link: <ref>"). Without it no Strelva result can ever be traced. Needs Jacob's yes: it loosens
    the public analytics privacy filter to keep one short id.
  - `strelva.tract`: promise and offer as the site says them, five facts tied to code, the live
    homepage, three draft posts and a sign-up count per post.
- The board was built with this branch's Tract against a throwaway store, because the installed Tract
  (~/Projects/tract, ui/agent-thread) can't read the new file shape.

## The test

| Post | Channel | Angle | Link |
|---|---|---|---|
| x-small-changes | X | Tiny client changes every month | strelva.com/?ref=x-small-changes |
| bsky-care-report | Bluesky | Every change lands on the care report | strelva.com/?ref=bsky-care-report |
| li-owner-yes | LinkedIn | The owner's yes is the slow part | strelva.com/?ref=li-owner-yes |

Suggested bet (Jacob writes the real one in the app): "One of these channels brings 3 or more agency
sign-ups traced to its post by 2026-12-22. If none does, posting isn't the channel; try direct outreach."

## Everything at once (added 2026-12-08)

Not one angle at a time: four kinds of agency client, each with an X post, a LinkedIn post, a Reddit
question and a cold email, all drafted the same day (16 pieces, ids `x-|li-|rd-|em-` + `rest`, `dental`,
`home`, `realty`). Same product and promise; only the client's everyday asks change. Market pull picks the
winner: on Dec 15, any kind of client with no visits gets cut, and the leader gets the next ten posts.

## What Jacob does

1. Merge PR 680 (it deploys the site change).
2. Read the three posts in Tract, change what's wrong, approve them.
3. Post each one himself, all in the same two days, with its link (strelva.com/?ref=<copy id>). Send the
   cold emails to agencies he picks for each kind of client. Tract never posts or sends.
4. Press "It's live" on each once that lands in Tract (results loop build); until then note the time here.

## Daily check (scheduled, 9:00)

Reads, never writes: PR 680 state, Vercel Analytics pageviews for `?ref=` on strelva.com, and waitlist
leads whose message has "From link:". One line per day below, and a line in the Tract thread.

## Tract bugs found while doing this

- `tract init` wrote placeholder text as the buyer and offer, took the repo description as the promise,
  and added a line to Strelva's AGENTS.md without saying so.
- `start_product` and `tract init` say "Not a git repo" in a git worktree (the first-run build fixes it).
- `start_product` adds the buyer line again as a "default" audience next to the audiences given.
- `start_product`'s next step points at propose_architecture, the old whole-board write.
- `begin_run` takes `prompt`, while the MCP instructions say "what they asked"; the first call failed.
- Checks fail copy that only has suggested words ("Headline 0/10 words", "Fits X: 0/280"): a suggestion
  waiting for approval reads as broken copy.
- No number can add up a group of copy (all posts for one kind of client), so totals by kind of client
  and by channel are done by hand in the daily check.
- There's no frame for a LinkedIn or Reddit post; both are drawn as a link card.
- Writing 16 pieces meant 16 separate calls; there's no "same piece, four kinds of client" step.
- A comment mentioning "PR 680" is flagged as a number with no trail.

## Log

- 2026-12-08: board built, PR 680 open (draft), posts drafted, nothing out yet.
- 2026-12-08: went wide: 16 more drafts across four kinds of agency client; daily check now rolls up by
  kind of client and by channel.
