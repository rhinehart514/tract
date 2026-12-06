# Time, agents and scale in the workspace

One of six parallel UX explorations. This one covers three things: how the workspace shows time
(what exists, what changed, what's happening, what's working), how a person and agents work on the
same objects, and how both hold up at 1, 10 and 100 products. It builds on
[synthesis.md](../synthesis.md), [experience.md](../experience.md),
[experiments-and-performance.md](../experiments-and-performance.md) and
[portfolio-and-overview.md](../portfolio-and-overview.md). It proposes nothing to build.

Claims are marked **verified** (with a file or source) or **assumption**.

## Where things stand (verified)

- **Time is shown in six places.** Claude's last change (`web/src/views/board/ChangeReview.tsx`),
  History (`History.tsx`), the Activity tab with runs, cards that keep changing, asks in flight and
  checkpoints (`Watch.tsx`, `ActivityPanel`), the replay bar (`ReplayBar`), catch-up (`CatchUp.tsx`) and
  `tract watch` in the terminal. Each has its own grouping and its own undo.
- **Runs already exist as the unit of agent work.** `begin_run` groups every write until the next one;
  writes without it join the agent's recent run (`src/mcp/server.ts`, `runOf`). A run can be kept or
  undone as one (`RunCard` in `Watch.tsx`).
- **Agents already read change.** `get_activity` takes `since` and returns every write from anyone: the
  person, other agents, the file edited by hand (`src/mcp/server.ts`).
- **Checkpoints and forks exist.** `save_checkpoint`, `restore_checkpoint` (never touches the person's
  cards) and `fork_gtm` (a copy the person can put beside the original in Compare).
- **"Since you last looked" is per product and per browser.** `lastSeen` lives in `localStorage`; under
  an hour away skips catch-up (`CatchUp.tsx`, `AWAY_MS`).
- **Change counts per card exist.** `activity.heat` counts changes per card since a time
  (`src/canvas/activity.ts`); replay makes the most-changed cards glow, and the Activity tab lists
  cards changed four or more times today as a sign the ask was under-specified (`Watch.tsx`).
- **A standing trust setting exists.** "Keep agents' board changes as they land" is a per-product
  switch; copy, publishing and sending still wait (`Watch.tsx`, `src/app.ts` `trusted`).
- **The local runner shows progress as plain sentences** ("Reading the board", "Suggesting new words")
  mapped from tool names, can be stopped, and has a six-minute limit (`src/canvas/runner.ts`, `SAYS`,
  `stop`, `LIMIT_MS`). It can never merge, approve or send.
- **The yes is per item.** The Gate is "the only list in Tract that asks for a click"; the server
  decides what's on it (`web/src/views/Gate.tsx`). ADR 0001 forbids any tool named approve, override,
  commit, confirm, send, execute or deliver (`docs/adr/0001-agents-never-deliver.md`).
- **Known honesty gaps.** The numbers strip flags any 20% drop and names the latest agent change as the
  cause (`dropOf`, `causeOf` in `Watch.tsx`). A url-backed fact never goes stale (`src/truth/anchors.ts`,
  per synthesis.md). Nothing records outcomes (`results` dropped in v3).
- **Notifications are already thin.** `useNotify` fires only while the tab is hidden, one per finished
  ask and one per batch of new waiting items, tagged so repeats replace each other (`Watch.tsx`).

The pattern: the pieces are right, and they live in panels about the objects rather than on the
objects.

## References

| Product | What it does with time or agents | Take | Leave |
|---|---|---|---|
| Datadog Change Overlays | Deployments drawn as markers on the timeseries graphs that query the affected service; a filter for only the faulty ones; clicking a marker opens what it changed ([docs](https://docs.datadoghq.com/dashboards/change_overlays/?lang_pref=en)) | Changes drawn on the number they might have moved, scoped to that number | Automatic "faulty" verdicts at small counts |
| Figma version history | Autosaves grouped and expandable; named versions can't be deleted; restoring makes a new checkpoint so nothing is lost; no built-in side-by-side compare ([help](https://help.figma.com/hc/en-us/articles/360038006754), [forum](https://forum.figma.com/t/compare-versions-in-version-history/3725.rss)) | Going back is itself a change you can go back from | A history you can see but not compare |
| GitHub Copilot coding agent | Always opens a draft PR; session log linked from the PR; a person can steer mid-run and the input is picked up after the current tool call; a stop button ([logs](https://docs.github.com/en/copilot/using-github-copilot/coding-agent/using-the-copilot-coding-agent-logs), [changelog](https://github.blog/changelog/2025-11-27-a-mission-control-to-assign-steer-and-track-copilot-coding-agent-tasks/)) | Steering without stopping; work always arrives as a draft | A separate "mission control" page for agents |
| Cursor background agents | Work on a separate branch; follow-up, check status or take over; agents fix CI on their own PRs but not on commits a person pushed ([docs](https://docs.cursor.com/background-agent), [release notes](https://cursor.com/docs/release-notes/cloud-agents.md)) | Agents stop touching what a person has touched; take-over is one step | Team members can't add follow-ups to someone else's agent ([forum](https://forum.cursor.com/t/collaborate-with-the-team-on-agents/165248)) |
| Claude Code checkpointing | Every prompt makes a checkpoint; `/rewind` or Esc twice; bash edits and some subagent edits aren't tracked ([docs](https://code.claude.com/docs/en/checkpointing)) | One gesture to go back, at the size of one ask | Silent gaps in what undo covers; say them |
| Devin | Session timeline you can scrub, with checkpoints to restore; a successful session turned into a reusable playbook; knowledge that misled the agent is flagged ([playbooks](https://docs.devin.ai/working-with-teams/using-playbooks), [session insights](https://docs.devin.ai/product-guides/session-insights)) | A good run becomes a standing instruction; instructions that went wrong are marked | The session as the main artifact |
| Linear triage | Triage rules act on incoming items by their properties, in order, with conflicts shown; responsibility rotates and skips people out of office ([docs](https://linear.app/docs/triage)) | Standing rules visible where items arrive, with conflicts shown | A triage inbox as one more place |

## Time in the workspace

The principle across all eight: time is a property of each object, drawn on the object, and the same
records feed one history you can scrub. No feed is the primary surface.

### What exists

- **Shown as:** the objects themselves, each with an age line in its corner ("added 3 weeks ago by
  Codex", "proof checked today"). No count tiles.
- **Where an object came from** is one line: by hand, from a run (with the ask, in quotes), from a fork,
  from a template. Hover shows the run.
- **Ideas versus real:** cards already carry status `idea` (`runner.ts` prompt). Ideas draw lighter; a
  card that becomes real draws solid. That is the only visual difference.
- Verified pieces: `at` on nodes, `run` on activity lines. Age display is an assumption.

### What changed

- **A change mark on the object.** A small dot on any card, fact, copy chip or bet that changed since
  you last looked, coloured by who (you never get a mark for your own edits). Selecting the card shows
  the before and after inline, word-level for sentences, field-level for cards, with "go back to
  before". The mark clears when you select the object or when you say "mark all seen".
- **Removed things leave a trace for a while.** A deleted card leaves a faint outline in its place
  until you've seen it, then fades. Hover shows what it was and who removed it. Today removal shows only
  in lists (`ChangeReview`, `RunCard`).
- **Before and after for a whole run** is the board drawn with that run's edits highlighted and
  everything else dimmed. Pressing and holding a key shows the board as it was before the run. This is
  how Figma's restore and Cursor's per-file review feel, but in place.
- Replaces: ChangeReview as a panel and the Activity tab's "every write" list (assumption).

### What is happening

- **Live progress sits on the object being worked on.** When a run is working on a card, the card shows
  a thin outline and one line under it from the runner's plain sentences ("Reading your copy",
  "Suggesting new words", `SAYS` in `runner.ts`). New cards draw as outlines that fill in when the run
  writes them. When the run has no selection, the line sits on the bet.
- **One line in the top bar** says how many runs are working ("Claude on 2 cards, Codex on the launch
  post"). Clicking it selects those cards. No panel.
- **Elapsed time and limit:** the line shows minutes elapsed; the runner already stops at six minutes
  (`LIMIT_MS`). Past four, it says so.

### What is being investigated

- **An open question is an object, not a chat.** When a person asks "why did signups drop?", the ask
  attaches to the number it's about (the reading) with a "looking into this" line. The answer lands on
  the same number as a short note with its evidence, and stays there with its date. Today asks live in
  the conversation (`AgentThread.tsx`) and as `write_brief` notes on cards; the note on the card is the
  right half, the conversation is the part to demote (assumption).
- **Investigations expire.** A note older than its evidence (the reading moved again since) draws
  faded with "written before the last 3 readings".

### What is working

- **Forecast against actual, on the bet and on each piece of copy.** The bet card shows the forecast
  range as a band and the actual count as a line through it (forecasts from
  experiments-and-performance.md, idea 8). The language is "inside the range", "above", "below", never
  a confident "working".
- **Changes drawn on numbers.** Every reading's history gets marks for: copy that went out, commits
  that touched a fact's proof, runs that changed the card, the person's own edits, bet calls. This is
  Datadog's change overlay applied to GTM numbers. Clicking a mark selects the object. All marks in the
  window are shown, not only the latest agent's (fixes `causeOf`).
- **"Working" needs a pass line that can be told apart from noise** (experiments idea 2 and 5). Below
  that, the bet says "too early to tell" with the count needed.

### What is failing

- **Checks draw on their object.** A red check is a red ring on the card, fact or copy it's about, with
  the reason on hover. The checks pill stays as the count. Verified: checks already carry a card id
  (`checkLine` in `server.ts`).
- **A drop is flagged only when it's unlikely under recent history** (Poisson against the last 12
  values, experiments idea 2). Otherwise the number is just drawn, no red.
- **Failed runs** leave their partial writes visible on the board with a dashed outline and "Codex
  stopped here: couldn't load the pricing page", and two actions: undo what it did, or ask again.

### What needs attention

- **Waiting items pin to their objects** (exists: pins on cards) and the one queue is a filter over the
  workspace: "show me only what waits on me". Same objects, different visibility. Not a second list.
- **One order everywhere:** what expires first (a reply someone is waiting on, a bet past its date),
  then what blocks other work (a fact copy depends on), then everything else.
- **The count is honest about cost:** "4 things, about 5 minutes" (assumption: minutes from the
  person's past click times, synthesis section 1 item 6).

### What became possible

- **Something new in the code, a new signal, or a fact that now has proof** can unlock work. It shows
  as a light "now possible" line on the object it unlocks: "Offline mode shipped in a3f9. 14 people
  asked for it." with one action ("draft the replies"). Verified pieces: facts tied to commits,
  signals, `replyAsk` in `Gate.tsx`.
- These are not waiting items. They don't count, don't notify and fade after a week if ignored. That
  keeps "what needs attention" short.

### Decay and freshness

- **Every fact and every number has an age** and a kind of proof. Code proof is re-checked on every
  commit (verified). Url, rival-page and quote proof should carry a "last checked" date and draw lighter
  as it ages (needs content fingerprints, synthesis section 2).
- **Decay is a visual weight, not an alert.** Stale things fade; nothing turns red for being old unless
  copy that's out in the world depends on it.

### One history you can scrub

- **The six time surfaces become one record with groupings** (after Patchwork, cited in
  experience.md): by run, by person, by object. Selecting an object filters the history to that object.
- **The scrubber is the replay bar, permanently at the foot of the board but collapsed to a thin line**
  with marks for runs (segments), your edits (dots) and "you were last here". Dragging it redraws the
  board at that time (exists in `ReplayBar`). "Go back to this" makes a new entry, so going back can be
  undone (Figma's rule).
- **"Since you last looked"** is the part of the line after your marker, shaded. Pressing Play steps
  through it, which is today's catch-up. It moves from browser storage to the server so it follows you
  across devices and works across products (assumption: needs a seen-at per person).

## Agents on the same objects

The principle: the conversation is a side channel. The artifact is the object changed, with the run
that changed it attached.

### Direct through selection and context

- **Select, then ask.** The selection is the scope (verified: `scopeOf` in ProductView, `r.selection`
  in the runner prompt). The ask box is anchored to the selection, not to a chat panel.
- **Context comes with the selection.** The agent receives the selected objects plus their history
  (the last few changes and who made them) and any standing instructions on them. Today the runner
  sends node ids and the last six asks (`historyOf`); object history is not sent (verified).
- **Multi-select across kinds** (two cards, a fact and a piece of copy) is one scope.

### Watch work appear in place

- Covered above under "what is happening": outlines on cards being worked on, new cards drawn as
  outlines, one plain line per card. The runner's step names already exist (`SAYS`).
- **Agents don't move what you placed.** New cards from a run go into empty space near their frame; a
  run that wants to rearrange proposes it as a separate step ("Tidy this frame?"). This protects spatial
  memory, the risk named in experience.md.

### Interrupt and redirect

- **Stop** is on the card's progress line and in the top-bar line (exists: `stop` in `runner.ts`).
  What it did so far stays, marked as a partial run.
- **Redirect without stopping.** Typing into the ask box while a run works on the same selection adds
  to that run; the agent picks it up after its current step. This is GitHub's steering, which picks up
  input after the current tool call (verified, GitHub changelog). Tract would need the runner to accept
  input mid-run; today it spawns `claude -p` with a fixed prompt (verified), so this is a real change.
- **Editing a card while an agent works on it** wins. The agent's later write to that card is dropped
  and the run says "left 'Pricing' alone, you were editing it". Verified pattern: runs already leave the
  person's cards as they are (`change.kept`). Cursor does the same for CI fixes on human commits.

### Compare alternatives

- **Ask for two.** "Try two ways" makes two forks (`fork_gtm` exists), and Compare shows them beside
  the original (exists). For copy, two drafts show as two chips under the same card, with a selector.
- **Compare is always the same three columns at most:** before, option A, option B. Differences
  highlighted at word or card level.
- **Never rank by pace when the options didn't run at the same time** (synthesis section 14 item 10).

### Inspect evidence

- **Every claim an agent makes is clickable to its source:** a signal, a reading, a line of code
  (`path#phrase`, verified as the fact proof format). Hover shows the quote; click selects the signal
  card or opens the code line.
- **Evidence has the same age marks** as anything else. An agent's suggestion based on a 3-month-old
  rival page says so.

### Understand changes

- **Every run has a one-sentence why** from the agent (exists as `change.why`) and the ask it came from.
- **Per object, "why is this like this?"** shows the last change, its run, its ask and its evidence.
  This is the history filtered to one object, read top to bottom.

### Accept, reject and reverse

- **Board changes:** keep or undo per run, per card, or by the standing trust switch (exists).
- **Consequential work** (copy, sends, publishing, prices) waits for a yes on the object itself; see
  the next section for forms.
- **Reverse:** everything inside Tract can be undone; things that left Tract can't. The rule should be
  stated on every yes: "This can be undone until it's sent" or "This can't be undone after you send it
  from Gmail." Verified: `mail` puts drafts in Gmail; the person sends.
- **One undo rule:** going back to a point never touches another person's cards, and makes a new entry.
  This replaces four of the six undo paths (experience.md).

### Standing instructions attached to objects

- **An instruction lives on the object it's about:** "keep this fact true when the pricing code
  changes", "draft a reply to every signal that asks for offline mode", "check this rival's page every
  Monday". It shows as a small line under the object with its last run and next run.
- **It is the same as an ask, with a trigger:** a commit, a new signal matching a filter, a reading, a
  date. Verified pieces: the commit hook, signals, `record_reading`. Missing: schedules and events beyond
  four (`src/shared/events.ts`, synthesis.md).
- **It runs as a normal run** and its output follows the normal rules (board changes by the trust
  switch, copy waits for a yes).
- **A good run can become one.** After a run you keep, "do this whenever..." turns it into a standing
  instruction (Devin's playbook from a session). Each instruction shows how often its output was kept;
  one whose work is mostly undone is marked, like Devin's "misleading knowledge".
- **Conflicts show where they arise:** two instructions on the same card that would change it
  differently are both shown on the card (Linear surfaces rule conflicts the same way).

### Moving between doing it yourself and delegating

- **The same object, the same actions.** Editing a card by hand and asking an agent to edit it end in
  the same history entry shape; only the "who" differs. Today both land in activity (verified).
- **Take over a run:** at any point, "I'll finish this" stops the run and keeps its partial work as
  your draft. Cursor offers take-over as one step.
- **Hand back:** "finish this like I started" sends your partial edit plus its diff as the ask.
- **Doing it by hand teaches:** an edit you make to an agent's draft before saying yes is kept as an
  example on the standing instruction or template it came from (synthesis: "rules from every no").

## Forms of yes and their risks

ADR 0001 holds for all of them: no tool lets an agent say yes, and every outbound step ends in the
person's hands. These forms change how much one click covers.

| Form | What one yes covers | What the person sees first | Risk | Guard |
|---|---|---|---|---|
| Per item | One piece of copy, one reply, one fact change | The thing as it will appear, its facts, its audience | Fatigue at 10+ products; yes without reading | Show time spent; a yes faster than reading time is logged (assumption) |
| Per run | Every board change in one run | The board with that run highlighted | Hides a bad card in a good run | Per-card undo inside the run (exists); show count of removed cards prominently |
| Standing trust switch | All future board changes on one product | Nothing at the moment; history after | Drift: many small changes nobody read | Covers board only, never copy or sends (verified); a weekly "what trust let through" line |
| Per batch with a sample | N similar items (14 replies) | 3 picked at random, plus the most different one, plus counts of facts used | The sample misses the bad one; the batch goes to real people | The person reads the sample before the button activates; every item carries "pause the rest" until sent |
| Per template | Every future item from a template, for a period | Past items from it, how many were kept or edited, a sample of the next | One yes reaching thousands of people; decay as facts change | Expires (a week or N items); any fact it uses going stale pauses it; per-item undo until sent |
| Merging a PR | Files: pages, listings, the `.tract` file, rules | The PR diff, plus Tract's checks as a CI result | A 40-file PR approved in 30 seconds; review fatigue; merge by someone without Tract | CI fails any unproven sentence; copy in the PR still needs its own yes unless the template covers it; the PR body lists every sentence that reaches a buyer |

Notes:
- **Per item and per run already exist** (Gate, RunCard). The trust switch already exists for board
  changes only (verified).
- **Batch and template are where ADR 0001's intent can erode** without breaking its letter. The yes is
  still a person's click; it just stops being a read (synthesis section 13).
- **A merged PR as yes fits engineers** and puts the yes where they already work. It fails founders who
  don't review PRs (experience.md direction C).
- **Every widened yes should narrow itself when something changes:** a fact going stale, an outcome
  dropping, an edit rate rising on its items. The person reconfirms. (Assumption, not built.)

## Observable without noise

Rules:

1. **Show change on the object, not in a list.** A list of changes exists only as the scrubbable
   history and as `get_activity` for agents.
2. **Nothing interrupts unless it waits on you and expires.** System notifications only for: a reply
   someone is waiting on, a run that failed, a widened yes that paused itself. Today's `useNotify` is
   close (hidden tab only, tagged); it should drop "Claude finished" when nothing waits on you.
3. **Group by run, never by write.** One run is one mark, one line, one decision.
4. **Your own changes are never marked as new to you.**
5. **Things that are possible don't count.** Only what waits on you has a number.
6. **Every flag must survive a noise check.** No red for a drop inside normal variation; no named
   cause when several changes came before it.
7. **Silence is a state, said once.** "Nothing waits on you. 3 runs kept themselves under trust this
   week." Then nothing.
8. **Age fades, failure rings.** Stale is lighter, failing is red, new has a dot. Three visual states,
   used the same on every object.
9. **No agent management page.** Agents appear as "who" on objects and runs, and as standing
   instructions on objects. There is no list of agents to manage.
10. **A summary is earned by absence.** Catch-up only after an hour away (exists) and only if something
    changed that isn't yours.

## Across scales

| | 1 product | 10 products | 100 products, small team |
|---|---|---|---|
| Orientation | The board with change marks; open, see dots, act | The portfolio as rows, one per product, each with its own change marks and a count of what waits; open on this, not on the busiest product | Same rows, filtered to exceptions by default: red checks, stale proof, bets past date, paused templates |
| Navigation | Select on the board; ⌘K | ⌘K across products; clicking a row opens that product's board with its marks | ⌘K plus filters by kind ("every reply", "every bet past date") across products |
| Time | One scrubbable line on the board | The same line across products: one segment per run, coloured by product; "since you last looked" across all | Same, grouped by kind of work rather than product; per person seen-at |
| Agents | Runs on cards; trust switch per product | Standing instructions shared across products ("keep pricing facts true" on every product's price fact) | Instructions owned by a person, visible to all; "taken by" on waiting items |
| Yes | Per item | Per batch with a sample, per run | Per template with expiry; merging a PR for files |
| Cross-product knowledge | n/a | A note on an object can say "the same thing happened on Strelva in October" with a link | Patterns surface as suggested standing instructions ("12 products changed their hero this way; 3 kept it") |
| Who decided | You | You | Every decision stored with a name; history grouped by person |

What doesn't change with scale: the object actions (select, ask, decide, history, compare), the three
visual states, the run as the unit, and ADR 0001.

What does: at 10 the board stops being the home (experience.md, assumption); at 100 the unit of
review moves from item to kind, and decisions need names (touches ADR 0002's one-machine assumption).

## Tensions

- **Change marks versus a calm board.** At 100 products with agents on standing instructions, every
  card has a dot every morning. Marks must clear by viewing a whole product or kind at once, or they
  turn into noise again.
- **Live progress versus spatial memory.** Watching cards appear in place is the screenshot moment, but
  each appearance moves the person's map. The rule "agents never move what you placed" limits how much
  agents can tidy.
- **Steering mid-run versus the runner's design.** The runner is a one-shot `claude -p` with a fixed
  prompt and restricted tools (verified). Steering needs a long-lived session, which widens what can go
  wrong while a person is away.
- **Widened yes versus ADR 0001's intent.** Every form beyond per item makes the yes faster and
  thinner. The guards (samples, expiry, self-pausing) add back some of the reading, and some of the
  clicks.
- **One history versus two stores.** Board history is in the `.tract` file in git; activity and runs
  are in SQLite (`src/canvas/activity.ts`). A single scrubbable line needs one model, and "since you
  last looked" across devices needs a server-side seen-at per person.
- **Forecasts on objects versus honesty.** A forecast band makes "what's working" visible, but at small
  counts most bands are wide enough to say nothing, and an anchored forecast biases how the result is
  read (experiments-and-performance.md).
- **Standing instructions versus "nothing leaves without a yes".** An instruction that drafts replies
  to every matching signal fills the waiting list on its own. Standing instructions need a weekly
  limit per instruction, or they reproduce the approval queue they were meant to avoid.
- **The biggest one:** the more agents do continuously, the less a person looks, and the less the yes
  means. Showing time on objects helps the person who opens the board. It does nothing for the person
  who only clicks yes in a queue. The design has to make reading the shortest path to yes, not the
  longest.

## Questions

1. Can the runner accept input mid-run, or does redirecting always mean stop and ask again?
2. Where does "last seen" live: per browser (today), per person on the server, or in git?
3. Does the trust switch extend to anything beyond board changes, such as fact proof fixes that
   change no words?
4. Which widened yes is acceptable first: batch with a sample, or template with expiry?
5. Does merging a PR count as the yes for copy inside that PR, or only for board and rule files?
6. Do standing instructions belong in the `.tract` file (versioned, shared) or in the database
   (private, per person)?
7. Should removed cards leave a visible trace, and for how long?
8. At what number of products does the board stop being where people start? Measure from click logs
   rather than assume 10.
9. Is a person's edit to an agent's draft before yes allowed to be stored and reused as an example,
   given ADR 0002's limits on people data?
10. Who can stop or redirect another person's agent run on a shared product?
