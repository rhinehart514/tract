# Tract keeps what happened, and works out what each change did

Status: built 2026-12-27, waiting on Jacob. Sits under 0033 as its "verify and learn" step. Not yet a
reason to rebuild the rest of Tract around it: see what the tests said.

Why: on 2026-12-23 Buffalo Projects lost about 89% of its Google views. Tract said nothing: it had 51
decisions waiting on the person and no idea the site had broken. The numbers were already on the computer.
Agents had looked them up 289 times and each session threw them away when it ended.

Decided:

1. **Two things are kept, and only ever added to:** numbers read about a site from outside, and things done
   that git can't show. Code changes are read from git each time.
2. **Nobody writes a verdict**, person or agent. It's worked out on read, against the rest of the site and
   how much those pages move anyway. It says "can't tell" when it can't, and never judges across a day the
   whole site broke.
3. **Numbers arrive by listening** to tools agents already use, not by integrations. Tract holds no key.
   Only days, paths and counts are kept, never a search or a person. `tract record` takes numbers from
   any other command.
4. **Numbers belong to a site**, not a product, so one product's quiet days can say whether another's fall
   hit everyone.

What the tests said (2026-12-27, Sonnet, real products, few runs):

- **Listening works.** Past sessions alone gave 55,054 numbers across five sites in 20 seconds. The day,
  size and pages of the fall came out right, and the one real repair among 862 changes was picked out.
- **It did not make agents answer better.** Asked directly about traffic, two agents with it and two
  without (both had Search Console) got the same answers in the same minute.
- **It did not make agents notice more.** Asked only "what should I work on?", three of three without it
  found the fall themselves, once told Search Console was there. All three with it knew the repair can't be
  judged until January 3 and said not to pile on more changes; none of the others did.
- **It was wrong once.** It said a November rewrite hurt its pages. It couldn't see the pages that rewrite
  reached through a shared file. It now names the pages it counted and says when shared code changed too.

So what it has earned is telling the person without being asked, and knowing when an answer is due. What
would show it deserves more: over a month, changes started, stopped or left alone because of it. If nobody
can name one, take it out.

Known gaps: only Google Search Console is understood; a page behind a component is unknown; a change with
no page (a price, an email) is shown, never judged.
