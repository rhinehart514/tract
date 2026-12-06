# Objects, representations and the shared interaction system

One of six parallel UX explorations. It asks what the commercial objects are, how each one should look
when it is shown on its own terms, how the same object appears in every other context without being
copied, and which small set of actions works on all of them. Exploration only; nothing here is built or
decided.

It builds on [primitives-and-capabilities.md](../primitives-and-capabilities.md) (the thirteen core
objects, one proposed-change shape, one decision record, typed refs) and
[experience.md](../experience.md) (select, ask, decide, history, compare). It does not repeat them.

Claims are marked **verified** (with a file), **assumption** or **speculation**.

## The starting point in code

- **The card is the object.** `ArchNode` in `src/core/types.ts` holds what a thing is (`kind`, `status`,
  `url`, `audience`, `perception`, `agentReadable`) and how it looks (`at`, `shape`, `area`, `image`) in one
  record (verified). An audience card and `Offer.audiences` are two unlinked things.
- **Looks are derived from kind and words.** `shapeOf` and `areaOf` in `src/core/shapes.ts` pick a shape
  from the kind, or from the label ("$295" becomes a number, a quoted line becomes a quote) (verified).
  So the split between object and look already exists in behavior, but not in storage.
- **Proof is matched to cards by word overlap.** `placeClaims` in `web/src/views/story/plain.tsx` puts a
  fact on a promise card when two stemmed words match (verified). That is a guess standing in for a link.
- **Selection is card ids.** `selection: string[]` in `web/src/views/ProductView.tsx` (line 182),
  `AgentRequest.selection: string[]`, and `scopeOf` filters conversations by card ids (verified).
- **Actions are written per surface.** `selectionBar` (one card: Edit, Ask Claude, Frame, Open, More;
  many: Frame them, Ask Claude, Delete) and `menuActions` in `ProductView.tsx`, a flat `commands` list for
  ⌘K, and `ContextTarget` in `web/src/components/signature/FreeCanvas.tsx` only knows card, link, frame
  and board (verified). Copy, facts, finds, runs and the bet each have their own panel and buttons.
- **Refs exist, informally.** `GateItem.ref` is a struct of optional ids
  (`{asset?, claim?, signal?, proposal?, card?}`), alerts carry `refs: string[]` like `claim:x`, and
  `Asset.card` points copy at a card (verified). `src/core/ref.ts` is something else: it adds `?ref=` to
  outgoing links.
- **Agents see tools, not objects.** `src/mcp/server.ts` declares `capabilities: { tools: {} }` and 29
  tools; no resources (verified).

## Objects and their native representations

An **object** is stored once, has an id, and is addressed as `kind:id` (`claim:price.pro`,
`entity:42`, `asset:hero`). A **representation** is one way of drawing it in one context. A
representation stores only where and how it is drawn (position, size, which view), never the object's
fields.

The native representation is the one that shows the object as what it is, the view you would choose if
you had only one. The rule for designing each: show the thing itself first (the sentence, the page, the
person's words, the line toward the target), and its state as a consequence of that, not as a status
chip.

### The objects

The thirteen from the primitives exploration, tested against every domain file, plus four that came up
missing.

| Object | Stored today | Native representation, in one line |
|---|---|---|
| Product | `products` table, `.tract` file | Its bet line and its one number, with what waits on you underneath |
| Offer (per GTM) | `Offer`, file-wide | One paragraph a buyer would read: promise, price, who it's for, who it isn't for |
| Audience | `Offer.audiences`, audience cards, `You.buyer` | Their own words, stacked, under the one sentence naming them |
| Person or company | `entities` | Their face or logo, then what happened between you, in order |
| Rival (a company that competes) | `competitor` card, `company` entity, `market` signal | Their live page, with what changed since you last looked |
| Claim and proof | `Claim`, `Anchor` | The sentence, with its proof directly underneath |
| Evidence item | `signals`, `arch_evidence`, `Quote` | The excerpt in quotes, its source and its age |
| Copy | `Asset` | The words as they will appear where they go, facts marked inline |
| Surface | surface card, `surface_previews` | The page as it looks now, with its numbers along the edge |
| Bet | `Bet`, `PageInfo.bet` | A line from the start toward the target, ending at the test date |
| Decision | `Bet.log`, scattered | One sentence: what was chosen, why, and the count at that moment |
| Outcome | none (dropped in v3) | A mark on a timeline under the thing that caused it |
| Run | `agent_runs`, `runs`, `activity` | A span of time: who, what they were asked, what changed |
| Rule | `StrategyRule` | The rule applied to a real sentence: the word struck, the replacement in place |
| **Missing:** Number | `Reading`, per card only | A series with its source and period, read as "up 12 to 140 this week" |
| **Missing:** Relationship | none | The stages one person went through with one product, as a short row |
| **Missing:** Schedule | none | A sentence on the object it watches: "Re-check every Monday while the hero cites it" |
| **Missing:** Saved question | none | A column header with an answer in every row (after Clay's AI columns) |

Notes on the four additions:

- **Number** is separate from outcome. A number is a measured series (visits to a page, signups); an
  outcome is a result tied to a ref (this email produced two trials). Today a reading belongs to a card
  (`readings: Record<string, Reading[]>`, verified), so the same Stripe revenue can't sit on the bet and a
  surface at once.
- **Relationship** is the primitives exploration's missing piece for Revenue and Customers, kept as an
  object because people select it ("everyone who asked and wasn't told").
- **Schedule** is what "watch" stores. Without it, every monitoring idea becomes a feature.
- **Saved question** is a candidate, not a conclusion. It may be a kind of rule. It is listed because the
  table direction in experience.md depends on it.

Not objects: a check, alert or finding is derived from objects and shown as a mark on them; a proposed
change is a state any object can be in; a channel stays code (`src/core/channels.ts`); a frame is
purely a drawing; a GTM page is an arm of a bet.

### Native representations, sketched

**Claim.** The sentence, then its proof, then what depends on it.

```
Works offline, including search.                                    backed
  src/sync/store.ts:40-58  "if (!navigator.onLine) return localIndex.query(q)"
  confirmed Nov 28 · unchanged since
  cited by: hero · pricing page · 3 replies waiting
```

Stale is the same view with the old and new excerpt shown as a diff and the line "changed in a3f9, 2
hours ago". For a page proof (a rival's price) the proof line is the snapshot excerpt with the date it
was taken. The status word is the last thing you read, not the first.

**Bet.** A line toward a target, ending at a date.

```
3 landlords pay $295 by Jan 15                         4 of 10 · 40 days left
 0 ────●──●───●●──────────────────────────────────── 10
 Nov 1      ▲ kept testing, Nov 20 (2 of 10): "only 1 week of outreach"   Jan 15
            ·················· at this pace: 7 by Jan 15
```

Each logged call is a mark on the line with its reason. Dots are the daily tally (`Bet.tally`, verified).
The projection is dotted and labelled as a projection. This replaces the ring for the open bet; the ring
stays as the compact form (`GtmRing` in `web/src/views/board/Panels.tsx`, verified).

**Audience.** Their own words come first; the label is a heading.

```
Landlords with 5 to 30 units, self-managed
  "I spend Sunday nights chasing rent receipts"         r/Landlord · Nov 12
  "any app that just does the late fee for me?"          BiggerPockets · Nov 19
  "I'm not paying for another dashboard"                 email from Dana K. · Nov 22
  14 people · talk in r/Landlord, BiggerPockets · 2 rules apply · not: property managers
```

The quotes are evidence items linked to the audience, not copies. "2 rules apply" opens the rules scoped
to `audience:landlords`, which today are never applied to copy (`audience: "default"` in `src/app.ts`,
per the primitives exploration).

**Rival.** Their page as it is now, with the change since last time.

```
Baselane · baselane.com/pricing              snapshot Dec 5 · changed since Nov 28
  ┌ screenshot ──────────────────────────┐
  │ Pro  $19/mo  ~~$15/mo~~               │
  └───────────────────────────────────────┘
  Our sentences that mention them: "Half the price of Baselane" (pricing page) · now false
```

The rival is a company entity with a "competes" relationship; its page is a surface it owns; the price
on it is a claim whose proof is the snapshot.

**Copy.** Rendered as it will appear, with facts marked inline.

```
┌ Post on X ─────────────────────────────────────────────┐
│ Rent receipts now work offline[1], including search.   │
│ $295 a year[2] for up to 30 units.                     │
│                                          212 / 280      │
└─────────────────────────────────────────────────────────┘
 [1] claim:offline.search  backed      [2] claim:price.pro  stale since a3f9
 checks: length ok · no "leverage" · audience rules for landlords: 1 warning
```

An email shows as an email (to, subject, body), a hero as the top of a page, a listing as a store
listing. Checks sit under it, not in a side panel.

**Surface.** The page as it looks now, its state and its numbers along the edge.

```
rentready.app/landlords                   live · agents can read it
  ┌ screenshot ─────────────┐  visits 1,204 this week (+18%)   Vercel
  │                          │  signups 31                       PostHog
  └──────────────────────────┘  copy on it: hero (approved) · pricing (suggested)
```

**Person or company.** Who they are, then what happened, in order.

```
Dana K. · landlord, 12 units
  asked Nov 22 ── told it shipped Dec 3 ── tried Dec 4 ── ·
  "I'm not paying for another dashboard"   (evidence for: Landlords)
```

**Decision.** One sentence with the number at the time.

```
Nov 20 · you · kept testing at 2 of 10: "only 1 week of outreach"   then: 4 of 10 by Dec 6
```

**Outcome.** A mark under the cause.

```
launch post (published Dec 3) ──●── 41 visits ──●── 3 signups ──●── 1 paid ($295)
                                   Dec 3            Dec 4             Dec 9
```

**Run.** A span with its diff, cost and what came after.

```
Codex · "rewrite the hero for landlords" · Dec 2, 14:02-14:09 · 7 min · $0.41
  changed: hero, 3 pricing lines · added 2 cards · you reviewed in 2 min, kept
  after: signups -30% over 7 days (within noise at this count)
```

**Rule.** Applied to a real sentence.

```
say "use", not "leverage"          from your edits, 3 times · all products
  "Leverage your rent data" → "Use your rent data"
```

**Offer.** One paragraph, as a buyer would read it.

```
Rent receipts and late fees for self-managed landlords, $295 a year for up to 30 units.
Not for property managers or anyone over 30 units.
```

**Number, relationship, schedule, saved question.** A series with its source ("signups, 31 this week,
PostHog"); a row of stages; a sentence on the watched object; a column of answers.

Against the 2026-12-04 verdict (`design/verdicts/log.md`): every sketch above uses text, one image, a
line, and status words. None needs a tinted card, a sparkline on every number, or an icon in a coloured
square. The bet line and the outcome marks are the only charts, and each means something specific.

## One object, many contexts

The same object, in each place it can appear. Every cell is a representation of one stored object.

| Object | Native | Inline in copy | Row in a table | Dot in time | Node on the board | Terminal line | MCP resource |
|---|---|---|---|---|---|---|---|
| Claim | Sentence and proof | Underlined phrase with a footnote number | Text · status · proof source · cited by (n) | Dot when it went stale or was confirmed | A statement card showing the sentence and status | `price.pro  stale  pricing.ts:12  cited by 3` | `tract://rentready/claim/price.pro` |
| Bet | Line to target | "4 of 10 landlords" as a live number in a sentence | Says · n of target · days left · pace | Each call as a dot with its reason | The bet card, ring plus line | `bet  4/10  40d  on pace for 7` | `tract://rentready/bet/landlords` |
| Audience | Their words | The audience name, linking to it | Who · people (n) · where they talk · rules | When each quote came in | A person-shaped card with the top quote | `landlords  14 people  2 rules` | `tract://rentready/audience/landlords` |
| Rival | Live page with diff | "Baselane" linked, with the price we compare against | Name · price · changed on · our sentences about them | Each snapshot change | A company card with their logo | `baselane  $19 (was $15)  changed Dec 5` | `tract://rentready/entity/42` |
| Copy | As it will appear | Quoted, when one piece cites another | Kind · title · state · facts used · results | Approved, published, each outcome | A page card holding the copy | `hero  approved  2 facts  41 visits` | `tract://rentready/asset/hero` |
| Person | Stages and words | Their name in a reply | Name · stage · last contact · product | Each stage change | A face on the board, linked to an audience | `Dana K.  tried Dec 4` | `tract://rentready/entity/108` |
| Run | Span with diff | n/a | Agent · asked · changed · cost · kept | A span on the timeline | Faded changes on the cards it touched | `codex  hero rewrite  kept  $0.41` | `tract://rentready/run/r_19` |
| Outcome | Mark under its cause | "1 paid" next to the copy that caused it | Ref · what · value · date | The dot itself | A number on the card it belongs to | `post:launch  1 paid  $295` | `tract://rentready/outcome/77` |

How identity is kept:

1. **One stored place per object.** Claims stay in `facts`, copy in `assets`, audiences in the offer,
   entities in SQLite, as now. Nothing is stored twice.
2. **Representations hold a ref and their own placement only.** A board card becomes `{ref, at, size}`
   with optional free text for a note. Its label, status and picture come from the object. A card with
   no ref is a note.
3. **Editing any representation edits the object.** Renaming the audience on the board renames it in the
   table, the rule scope and every quote's heading. The change goes through the object's policy (direct
   for board-only fields, proposed for copy, facts, rules, offer).
4. **History, decisions, findings and outcomes attach to the ref,** never to a representation. Selecting
   the audience on the board or in the table shows the same history.
5. **Selection is a set of refs.** `AgentRequest.selection` becomes `["audience:landlords", "claim:price.pro"]`
   instead of card ids, so asking from a table row and from a card mean the same thing.
6. **The same ref in text, in the file and over MCP.** `{claim:price.pro}` inline in copy, `ref:
   claim:price.pro` on a card, `tract://<product>/claim/price.pro` as a resource. One parser.

## Interaction primitives

### Testing the starting list

| Started as | Verdict | Why |
|---|---|---|
| select | Keep | Everything else acts on the selection |
| multi-select | Merge into select | A selection is a set; one object is a set of one |
| expand | Rename: open | Show the native representation in place or in the panel |
| compare | Keep | Versions of one object, or siblings of the same kind |
| connect | Keep | Link two objects with a named relation (proves, answers, competes, cites, targets) |
| transform | Split: make, and view as | Making a new object from inputs is different from drawing the same objects another way. "View as" is a representation switch, not an action on objects, so it is a control, not a primitive |
| investigate | Merge into ask | An investigation is an ask whose answer is evidence items |
| verify | Rename: check | Re-read an object's proof against its source now |
| monitor | Rename: watch | Attach a schedule to an object |
| experiment | Drop, it composes | fork + watch + compare + decide |
| execute | Split: ask, and publish | Agent work is ask or make. Leaving Tract is publish, and only a person does it |
| ask | Keep | |
| decide | Keep | Yes, no, edit, or every one like this |
| reverse | Merge into history | "Go back to here" on any object's history |
| (missing) edit | Add | Direct change in place; the most frequent action of all |
| (missing) fork | Add | Try a variant without touching the original; exists as `fork_gtm` and "Copy of this one" |
| (missing) find | Merge into select | Finding by query produces a selection |

### The final list: thirteen

| Primitive | One object | A collection | Person | Agent (over MCP) | Objects that support it |
|---|---|---|---|---|---|
| **Select** | Make it the scope | Make the set the scope; by click, shift-click, drag box, or a query in ⌘K ("stale claims", "people who asked, not told") | Click, ⇧click, drag, ⌘K query, ⌘A | Passes refs; can return a query result as a suggested selection | All |
| **Open** | Show its native representation | Show the set as a table (same kind) or grouped list (mixed) | Enter, Space for a quick look | Reads the resource | All |
| **Edit** | Change it in place | Same field across all (rename a scope, retarget) | Double-click, E | Writes directly where policy allows, else proposes | All except outcome and decision (append only) |
| **Connect** | Link it to another with a named relation | Link every member to one target (pin 6 quotes to an audience) | Drag from the edge dot; "Link to…" in the menu | `link(from, to, relation)` | All except decision |
| **Compare** | Its versions side by side | Siblings side by side, aligned by field | Select 2+, then = | Reads both and returns the differences | Same-kind sets; any object with history |
| **Ask** | Agent works with it as context | Agent works with the set as context | A, then type | Receives the selection as refs | All |
| **Make** | New object from it (a reply from a quote) | New object from all inputs (a comparison page from 3 rivals and 4 claims) | M, then pick what to make | Returns a proposed new object citing its inputs | Inputs: all; outputs: copy, claim, rule, bet, schedule, card |
| **Check** | Re-read its proof now | Re-read all, report what changed | R | `check(refs)`; returns findings | Claim, copy, surface, rival, number, bet |
| **Watch** | Re-check on a schedule or on an event | One schedule for all | W, then "every Monday" or "when it changes" | Proposes a schedule; person accepts | Claim, rival, surface, number, bet, person |
| **Fork** | A variant to try (a GTM, a page of copy, an offer) | Fork the set together (offer, its copy and its bet as one arm) | ⌘D | `fork(ref)` | GTM, offer, copy, bet |
| **Decide** | Yes, no, edit, with the consequence stated | Yes to all, after a visible sample; "every one like this" | Y, N, E; ⇧Y for every one like this | Never | Proposed changes on any object; bet calls; findings |
| **History** | Its timeline, with "go back to here" | Merged timeline of the set, grouped by run or by person | ⌘I | Reads history; may propose a go-back | All |
| **Publish** | Send it out or write it into the repo, with what it touches stated | Publish all approved members, one confirmation | Button only, no single key | Never; prepares only | Copy, surface (by merge), reply (through Gmail drafts) |

Notes:

- **Decide and publish are the only two an agent never does,** which is ADR 0001 restated as two
  primitives. Every other primitive is shared.
- **Publish has no key on purpose.** It is the one action that can't be undone inside Tract, so it is a
  stated button ("Publish to src/pages/index.tsx, used by 2 facts") per `DESIGN.md`'s "ask before only
  what is big and hard to take back".
- **Make always produces a proposed object.** Its output cites its inputs by ref, so a comparison page
  made from three rivals stays connected to their snapshots and goes stale when they change.
- **Keys are proposals.** Today's keys: A ask, B bet, F frame, Enter open, Tab or K keep, U undo, ⌘K
  find, C add card, H pan, L step through links (verified, `KEYS` in `ProductView.tsx`). The list above
  keeps A, Enter and ⌘K and avoids C, H, L and F. Tab and K for keep become Y (decide yes).

## Single vs collection

A primitive on a collection is the primitive on each member, followed by one summary, except where the
collection is the point.

| Primitive | Single | Same-kind collection | Mixed collection |
|---|---|---|---|
| Select | One ref | Set of refs | Set of refs |
| Open | Native view | A table with columns for that kind | A list grouped by kind, each row in its compact form |
| Edit | Any field | Shared fields only | Not offered |
| Connect | One link | Many links to one target | Many links, relation chosen per kind pair |
| Compare | Versions | The main case | Not offered (nothing to align) |
| Ask | Context of one | Context of many | Context of many; the most common use |
| Make | One input | Many of one kind | The main case: quotes plus claims plus an audience into copy |
| Check | One | All, one summary ("2 of 9 changed") | All checkable members |
| Watch | One schedule | One schedule, many targets | One schedule, checkable members only |
| Fork | One | Together, as one arm | Together, when they belong to one GTM |
| Decide | One yes | Batch yes after a sample of at least 3 | Per kind: copy needs its own yes, board changes can share one |
| History | Own timeline | Merged timeline | Merged timeline |
| Publish | One | All approved, one confirmation | Not offered |

Three rules hold the table together:

1. **A collection of one kind opens as a table, always.** Selecting 12 copies, 40 people or 3 rivals and
   pressing Enter gives a table with that kind's columns. This is the table direction from experience.md
   arriving through selection rather than as a new home.
2. **A mixed collection is mainly an input.** You rarely edit or compare a quote, a claim and an audience
   together; you ask about them or make something from them.
3. **A batch decision always shows a sample first** and offers a stop on everything it covered (the
   synthesis's "the yes gets weaker as it scales").

## Composition examples

Each one combines primitives no screen was designed for. The person's steps and the agent's steps are
both shown.

### 1. Where are we weaker than three rivals (Research, Strategy, Creative)

1. **Select** three rival entities in ⌘K ("rivals"), ⇧-select.
2. **Compare**: a table aligned by their price claims, their snapshot dates, and our sentences about
   each.
3. **Ask** "where are we weaker". The agent reads the three resources and our claims, and returns
   evidence items: "Baselane has bank sync; we don't (no claim, no code)". Each finding cites the
   snapshot it came from.
4. **Make** "comparison page copy" from the selection plus our verified claims. The draft cites
   `{claim:offline.search}` and each rival's snapshot.
5. **Watch** the three pages weekly. When Baselane changes its price, the comparison sentence goes stale
   and the page waits for a yes again.

Nothing here is a "competitor analysis" feature. It is select, compare, ask, make, watch.

### 2. Answer everyone who asked for what just shipped (Customers, Revenue, Creative)

1. **Select** by query: "people who asked about offline, not told". Today's themes on signals and the
   proposed relationship stage make this a query.
2. **Connect** the selection to `claim:offline.search`, backed since commit a3f9.
3. **Make** a reply for each. The agent drafts 14, each citing the claim and quoting what that person
   said.
4. **Decide** with a sample: three shown in full, then "Yes to all 14 from this draft".
5. **Publish** as Gmail drafts. Each person's relationship moves from asked to told.
6. **History** on the claim now shows "told 14 people" as an event.

### 3. A price change, followed everywhere (Strategy, Revenue, Creative)

1. A commit changes `PRO_PRICE` from 29 to 39. **Check** runs on commit; `claim:price.pro` goes stale.
2. The person **opens** the claim: the old and new excerpt as a diff, and "cited by: hero, pricing page,
   launch email, comparison page".
3. **Select** all four citing copies from the claim's "cited by" line (one click selects all).
4. **Ask** "update for $39, and drop anything now false". The comparison sentence "half the price of
   Baselane" goes, because Baselane's snapshot says $19.
5. **Compare** each before and after, **decide** each (copy needs its own yes), **publish** the hero and
   pricing by PR.

### 4. Was that agent change a mistake (Experiments, Performance)

1. A number drops. **Open** the number: the series, with run spans under it.
2. **Select** the run under the drop. **History** shows what it changed.
3. **Compare** the number in the 7 days before and after. The view says "within noise at this count"
   when it is.
4. Instead of undoing, **fork**: the pre-run copy becomes a second arm.
5. **Watch** both for 14 days, then **compare** and **decide**. The decision records the count at the time
   and becomes an outcome on the run.

Experiments came out of fork, watch, compare and decide with no experiment object.

### 5. Which product to stop working on (Portfolio, Overview)

1. **Select** the three products' bets in the portfolio. Same kind, so **open** gives a table: says,
   n of target, days left, pace, minutes spent this month.
2. **Ask** "which one should I stop, and what would I lose". The agent reads each bet's history and
   outcomes.
3. **Decide** on one: "kill", with a reason. The decision is appended with the count at the time.
4. **Make** from the killed product's audience and evidence: a note on which sibling product fits those
   people. **Connect** the audience to the sibling.

### 6. Reach an audience where it already talks (Distribution, Research)

1. **Open** the landlords audience. Its quotes carry their sources: r/Landlord, BiggerPockets.
2. **Select** the quotes from BiggerPockets. **Make** a surface: "BiggerPockets forum profile and
   answer thread".
3. **Connect** the audience to the new surface (relation: reaches). The board shows it.
4. **Make** a post for that surface. Channel limits and the audience's rules apply (once copy is checked
   with its real audience).
5. **Decide**, then the person posts it themselves. The outcome comes back by ref.

### 7. A mixed selection into a hero (Creative, Strategy)

1. On the board, **select** a quote card, a claim card and the audience card, three different kinds.
2. The selection bar offers **Make** with targets that fit these inputs: hero, post, reply.
3. Make a hero. It opens next to the board in its native representation, quote paraphrased, claim cited
   inline, audience rules checked.
4. **Connect** happens on its own: the hero cites the three refs, so its "made from" line lists them.

### 8. An agent alone, overnight (Research, Creative)

1. A schedule on the Baselane page fires (**watch**). The agent **checks** it: the price changed.
2. It **selects** by query every claim and copy citing that snapshot, **asks** itself for fixes, **makes**
   proposed edits, groups them in one run.
3. Morning: one item waits on the person, "Baselane went to $19. 1 sentence is now false; fix drafted."
   One **decide**.

The agent used the same primitives as the person, minus decide and publish.

## Contextual affordances

What the selection bar, the right-click menu and ⌘K offer is computed, not written per surface:

1. Take the primitives every kind in the selection supports (the table above).
2. Add the **make** targets that fit the input kinds (quotes and claims can make copy; a rival can make a
   comparison; a person can make a reply).
3. Add **decide** when any member has a proposed change, a pending call or a finding.
4. Order by what that kind is usually for, show four, put the rest under More with their keys.

Today's `selectionBar` already shows four plus More (verified), so the budget fits the existing pattern.

| Selection | Bar shows | Under More |
|---|---|---|
| Nothing | Ask about this GTM · Find | History of the GTM, Fork the GTM |
| One claim | Check · Make copy · History · Watch | Edit, Connect, Compare versions |
| One claim, stale | **Decide: update the words** · Compare old and new · Cited by (4) | Check, History |
| One rival | Open their page · Compare with us · Watch · Make comparison | History, Connect |
| One copy with a suggestion | **Decide: Y keep, N reject** · Compare · Edit | History, Ask |
| One copy, approved | Publish (stated target) · Results · History | Fork, Ask |
| One run | Compare before and after · Keep or undo · Results | Fork from before |
| Three rivals | Compare · Ask · Make comparison page · Watch all | Open as table |
| Twelve copies | Open as table · Decide (with sample) · Check all · Ask | History |
| 14 people | Open as table · Make replies · Ask · Connect to… | Watch |
| Quote + claim + audience | Make (hero, post, reply) · Ask · Connect | Open as list |
| Two GTMs | Compare · Decide which to keep · Fork the winner | Ask |

The left column is the only thing a person needs to understand: they select, and the bar offers what
those things can do together.

## How new capabilities plug in

### What a new object kind must declare

| Declaration | Example for "listing" (an App Store or directory listing) |
|---|---|
| Where it is stored and its id scheme | `assets`, kind `listing`, `asset:<id>` |
| Its native representation | The listing as the store shows it: icon, name, subtitle, first screenshot |
| Its compact forms | Row columns, terminal line, timeline dot, card shape |
| Which primitives it supports | All but compare-with-mixed |
| Policy per field | Agent edits directly, or proposes |
| What check means for it | Facts cited still backed; store limits in code |
| What publish means for it | Written into the repo's store metadata, merged by a person |
| What it can be made from, and make into | From claims, quotes, screenshots; into a post |

Nothing else changes: the selection bar, ⌘K, history, the queue and MCP pick it up from these
declarations.

### What a new capability usually turns out to be

Most new capabilities are one of five things, none of which is a new screen:

| A new capability is usually… | Examples |
|---|---|
| A new proof source for check | Stripe prices, PostHog events, a rival's page |
| A new number source | Vercel analytics, App Store downloads |
| A new make target | Comparison page, listing, video caption |
| A new publish destination | A PR, Gmail drafts, a paused ad in the person's ad account |
| A new evidence source | A forum, a review site, support tickets |

Paid ads, as a test: an ad is copy of kind `ad` (limits in code, like channels); spend and clicks are
numbers; results are outcomes by ref; launching is publish into the person's ad account, paused until
they turn it on. No Ads tab.

### Rules that keep it small

1. **No new primitive unless three object kinds need it and it can't be composed** from the thirteen.
   Experiment, investigate and reverse all failed this test.
2. **No destination for a capability.** A capability is a primitive, a make target, a proof source or a
   publish destination. The only destination is history (one timeline).
3. **Representations store no object fields.** Only a ref and placement.
4. **Every agent output is a proposed change or a new object in the proposed state,** with its inputs as
   refs.
5. **Every person's call appends to the decision record,** whatever surface it came from.
6. **MCP grows by resource kinds, make targets and proof sources,** not by a tool per feature. Existing
   tool names stay as entry points (ask before renaming any).
7. **A new object kind must show where it appears natively before it ships.** If its native
   representation is a generic card with a title and a status, it is probably a field on another
   object.

## What the current code would need to change

All paths verified to exist.

| File | Today | Would need |
|---|---|---|
| `src/core/types.ts` | `ArchNode` holds domain and visual fields; `GateItem.ref` is a struct of optional ids; `Proposal`, `Asset.suggested`, `Brief.next`, `BoardChange` are four shapes; `Check`, `GtmCheck`, `CoherenceAlert` three; `Run` and `AgentRun` two | A `Ref` type (`kind:id`); `ArchNode.ref?`; `GateItem.ref: Ref`; one proposed-change shape; one finding shape; new `Decision`, `Outcome`, `Relationship`, `Number`, `Schedule`; `AgentRequest.selection: Ref[]` |
| `src/core/shapes.ts` | `shapeOf` and `areaOf` from node kind and label words | A registry from object kind to native and compact representations; `shapeFromWords` stays for notes only |
| `web/src/views/story/plain.tsx` | `COLUMNS` by `NodeKind`; `STATUS_IN_WORDS` per node kind; `placeClaims` guesses which promise a fact proves by word overlap | Explicit connect (relation "proves") replaces the guess; status words come from each object's declaration |
| `web/src/views/story/StoryCard.tsx` | Draws nine shapes from a card | Draws a card from its referenced object's compact representation |
| `web/src/views/board/parts.tsx` | `CardEditor` edits a card's label and one line | Edits the referenced object, through its policy |
| `web/src/views/board/Panels.tsx` | Layers listed by frame; GTM rings | Layers listed by object kind as well as frame; the ring stays the compact bet |
| `web/src/components/signature/FreeCanvas.tsx` | `ContextTarget` is card, link, frame or board | The target is a set of refs (plus frame and board for drawing actions) |
| `web/src/views/ProductView.tsx` | `selection: string[]` of card ids; `selectionBar` and `menuActions` hardcode card actions; a flat `commands` list; `scopeOf` by card ids | One affordance function over a set of refs feeding the bar, the menu and ⌘K; selection of refs from any view |
| `web/src/views/board/Compare.tsx` | Compares GTM pages only | Compare any same-kind set, aligned by fields |
| `src/mcp/server.ts` | `capabilities: { tools: {} }`, 29 tools | Resource templates `tract://{product}/{kind}/{id}`; tools return resource links; existing tools kept as entry points over the shared shapes |
| `src/core/ref.ts` | Adds `?ref=` to outgoing links | Name clash with typed refs; the link ref should become the copy's typed ref so outcomes join back |
| `src/canvas/GLOSSARY.md` | Defines "Block", "Live view" and "Area" as a labelled region | Out of date with the code (area is a colour label in `types.ts`); the 2026-12-02 verdict rejected "live views, areas" as made-up words |

## Tensions

- **The card is the object today.** Making cards references is what lets one audience appear on two
  GTMs, in a table, in a rule scope and over MCP. It also changes three things people rely on: editing a
  card where it sits now edits something shared, deleting a card is no longer deleting the thing, and
  the `.tract` diff gains `ref:` lines a person must resolve in their head. This is the key tension.
- **Rich representations against a quiet look.** The verdict asks for small, quiet type, colour only as
  a dot. A bet line, a rival's screenshot with a diff, and copy rendered as a post are all richer than
  today's cards. They stay within the verdict only if each picture is the thing itself, not decoration
  about it. Assumption, untested on screen.
- **Each rich representation invites its own controls.** A bet line wants drag-to-set-target; a rival's
  page wants highlight-to-quote. Every such control is a step back toward per-object interaction. The
  rule should be: special gestures may exist only as shortcuts to one of the thirteen.
- **Keys run out.** Thirteen primitives, a canvas with its own tool keys (V, H, C, N, F), and the queue's
  Enter-means-yes from experience.md. Enter can't mean open on the board and yes in the queue without
  confusing people.
- **Spatial memory against agents moving references.** If an agent connects objects, cards may appear on
  the board. The board stays trustworthy only if agents change objects and a person decides what is
  drawn.
- **Make on a mixed selection can feel like a trick.** Offering "hero, post, reply" for a quote, a claim
  and an audience requires a rule for what fits, or an agent guessing. A guess that is wrong once makes
  the menu untrustworthy.
- **Batch decide weakens the yes,** as every exploration found. The sample-first rule is a design
  answer; whether people read the sample is unmeasured.
- **Saved question may be one object too many.** It could be a rule, a schedule with an ask, or a
  column that belongs only to the table view.

## Questions

For Jacob:

1. Do board cards become references to stored objects (a data-shape change in every `.tract` file)? Every
   other idea here depends on it.
2. When a person deletes a card that references an audience, does the audience stay? (Proposed: yes; a
   separate "delete the audience" with its consequences stated.)
3. Is publish a primitive with no key, always a stated button? It slows the last step on purpose.
4. Does Enter mean open (board) or yes (queue)? Pick one meaning across Tract.
5. Can agents propose schedules (watch), or only people set them? Schedules are how agents act without
   being asked.
6. Is rival a role on a company entity, or its own kind? It changes whether a company can be both a
   partner and a rival.

For evidence:

- Put the claim, bet and rival native views in front of the founder as static screens before building
  any of the reference plumbing. If they don't land, the rest of this document is less valuable.
- Count, in a week of use, how often a selection mixes kinds. If almost never, make on mixed
  selections can wait.
- Check whether agents given resource links read them, or keep calling tools. This decides how much of
  the MCP change is worth making.
- Check whether every domain exploration's work can be written as compositions of the thirteen
  primitives. Any that can't is a candidate fourteenth, or a sign the domain needs something else.
