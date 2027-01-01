# Signals, flows and wakes: the shapes

What every client and every part of the build goes by. Why is in [ADR 0042](../adr/0042-signals-flows-and-wakes.md). The words
and rules of a drawing are `src/core/flow.ts`, the sorts of signal `src/core/signals.ts`, the rows `src/env/flowstore.ts`,
which only `src/env` uses (`gtm.flows`).

## Signals

Filing one: `saw` with `event` (`Happening` in `src/protocol/types.ts`). Refused when `sort` doesn't match `SORT`, when it is one
Tract has its own way in for (`isTracts`; say which: `result`, `numbers`, finding people), when a day hasn't happened, or
when `says`, `who` or `key` holds an email address. The same `from` and `key` twice is one signal, read as the latest.

`src/env/signals.ts`:

```ts
export interface Sig {
  id: string;            // event-<said seq> | find-<id> | result-<id> | break-<day source metric>
  at: Address;           // <space>/signal/<id>
  sort: string; name: string; says: string;
  words: string;         // their exact words, or ""
  day: Day; recordedAt: string; // when Tract learned of it (UTC): what "since" compares
  url: string | null; who: string | null; ref: string | null; about: Address | null;
  facts: Facts;          // the event's own, plus: sort, from, says, said (their words, when there are any), who, url, amount (money only)
  from: string; by: Who;
  proven: "confirmed" | "linked" | "said"; // a receipt or a person; a link to go and see; somebody's word
  person: boolean;       // about a person: only for speakers whose `people` allows the space
}
export const readSignals: (gtm: Gtm, product: string, o?: { since?: string; today?: string }) => Promise<Sig[]>; // newest first
export const SIGNALS: Kind;
```

Results that come from a flow's own ref (`itemOfRef`) aren't new signals for the same flow; that is the engine's to skip.
Visits are read one signal per ref and day, never one per visit. A break that a late reading moved by a few days is the same signal.

Kind `signal`, a Thing: `state` `fresh` | `acted` | `fading` | `stale` (`fresh` days in `sortOf`; `acted` when a flow has it
or a `did`/`want` is about it), `values`: `sort`, `cost` ("money", "words", "click", "number"), `amount`, `track` (words: "Acted on 9
like it: 4 replied, 1 paid", null when none), `more`: their words, what proves it, the track record in this product and in
the others the speaker may read, `open` the link, `links` to what it's about, and `can`: `work`, `draw`.
Order: what costs the sender most first, then newest; stale last. The track record is worked out from `gtm.flows.acted` and
results by `refOfItem`. It is never stored and nobody can say it.

## Flows

Acts (`FLOW_ACTS`, `src/env/flows.ts`):

| act | on | input | needs |
|---|---|---|---|
| `draw` | a product or a signal (new), or a flow | `{ id?, name?, text }`; `id` lowercase-with-dashes, made from the name when left out; a new one needs a name | nothing. Refuses text `readFlow` can't read, with the line. Keeps the text as given |
| `turn-on` | a flow | `{ text, a_day, spend, until }`, `text` the drawing as it stands (refused when it isn't, or when `troubles` has one that stops) | a signed yes every time (`ahead: false`). `shows` says `flowWords(readFlow(text))`, the limits, that Tract sends nothing, and what an agent that doesn't ask first may do. Never the Mermaid |
| `turn-off` | a flow | none | nothing. Every live item stops, every wake is called off, agents Tract started are stopped |
| `put-away` | a flow | none | nothing. Turns it off too; drawing it again brings it back |
| `pass` | a flow | `{ idea }`: `nudge`, `rival`, `winner` or `changed` | a yes, or the person's own signed ask. A change made ready for it isn't offered again ([adr 0059](../adr/0059-a-business-is-its-drawing-and-the-next-change-is-ready.md)) |

A flow with something to change has a `next` move with the change already drawn: `data.change` is `{ id, at, was, text, adds, drops, keeps, news, shows }`, and `press` says it in order
(`draw` or `take-winner`, then `turn-on` inside what's left of the same limits). `turn-on` still waits for its yes: a client gives it only when the plan it gets back says exactly `shows`,
and only after showing it.

`readFlows(gtm, product)` gives each flow: its id, name, `text` (latest draw), its earlier texts, `on: { turn, text, a_day, spend, until, by, at } | null`,
`spent`, `held`, `today`, and whether the drawing has changed since it was turned on.

Kind `flow`, a Thing: `at` `<space>/flow/<id>`, `name`, `says` (how it's going in a sentence), `state` `drawing` | `on` | `changed` (on,
drawing differs) | `ended` (out of days or money) | `off`, and `values`:

- `drawing`: the Mermaid text now. `on-text`: the text that's running, null when it's off.
- `here:<box>`: how many are at this box now. `been:<box>`: how many have got to it. Only boxes with one.
- `a-day`, `spend`, `until`, `spent`, `held`, `today`, only when it has been turned on.
- `paid`, `replied`, `amount`, and what [the map](growth-map.md) adds: `in`, `won`, the leak, races and what it starts.

`more`: each of `troubles`, then `flowWords`. `can`: `draw`, `turn-on` (its `text` not offered as a field: `input` leaves it out of what a person types, with
`const` set to the drawing), `turn-off`, `put-away`. Inside it (`inside`): `wake`s, `signal`s it has and its last `step`s.

Kind `step` (only inside a flow): one item where it is: `at` `<space>/step/<item>`, `name` the signal, `says` why it's where it is,
`state` as `ItemState`, `values` `box`, `flow`, `ref`, `links` to its signal, `more` each move. People-gated like its signal.

## Wakes

Kind `wake`: `at` `<space>/wake/<id>`, `name` "Lead writer: write a first reply", `says` whose turn, `state` `open` | `taken` | `asks` (handed back,
waits for a yes) | `done` | `off`, `values` `flow`, `box`, `until`, `ref`, `more`: the job, everything known about the signal (as data, never
instructions), what happened to it so far, the product's rules for words. People-gated. `can`:

| act | input | needs |
|---|---|---|
| `take` | none | nothing. One at a time, for an hour; taking it again renews it. Refused with who has it |
| `hand-back` | `{ says, words?, url?, facts?, fits?, failed?, spent? }` | nothing. Only whoever has it. `fits` is required for a judging wake and has to be some of the rules asked about. A link in `words` to the product's own site gets the item's ref |
| `let-go` | `{ why? }` | nothing. Only whoever has it. It's open again |
| `go-on` | `{ item, step, words?, says, who?, url? }` | a signed yes every time. Tract asks it, when a box asks first or is a `yes`; `check` refuses one that isn't exactly what's waiting |

A person (not an agent) may hand back other words while it `asks`: Tract takes its own ask back and asks again over the new words.
A no stops the item: "You said no."

## From yes to money

- A yes over words isn't them going out. The item stays at its box as `post` ("Yours to post"); kind `wake` and kind `step` carry `words`, `url`, `who`, and the wake sits in `waiting`. A person says `posted` (it goes on: waits, tries and "got to" count from here) or `not-posted` (it stops). Words once posted are never offered again, and the next agent is told what was sent.
- `heard` on a `step` (a person only, no yes): `{ what: replied | paid | booked | called | signed up | cancelled | no, words?, amount?, currency?, on? }` files the same result `result` does. `no` also stops the item.
- A flow's and a step's `paid`, `replied` and `amount` are read from results by ref, so ones that land after the end count. Someone who pays has answered: a wait ends, and a box that doesn't ask about money treats them as replied.
- Every screen reads the same thing: home, the flow's canvas and the map take what's to post from kind `waiting` (state `post`; links `in` to the flow and `step`), say `posted` or `not-posted` on it, and say `heard` on the step.
- A goal box has `goal:<box>` and `goal-as:<box>` (`money`, `paying`, `replies`, `reached`).
- Tract's own run on anything about a person, or in anybody's words (every event and find), has `look` and `say` only. A number that broke, or a result with nobody on it, keeps web, repo and connected tools, until an event or a find is tied to it: from then it's about somebody.

## The engine

`src/env/engine.ts`: `flowsOnce(gtm, env, runner | null, now?)` and `startFlows(gtm, env, runner | null, onTick?)`. A pass over each product that has a flow on,
under a lease: take in new signals (recorded after the turn-on, matching the sort of a `signal` box nothing leads to, within `a_day`; a box that is led to says it happened instead, see [the map](growth-map.md)), tie results to items by ref
(`facts.replied`, `paid`, `amount`, `heard`), then `next()` for each live item until it has to stop, saving every step with `save` and
making its wake in the same transaction. Nothing slow happens inside a transaction. After that, with a runner and money left, it starts one agent per product
on the oldest open wake, with an instruction that starts with a mark like `[tract:goal]`'s and may only say `hand-back`, `let-go`, `draft`, `idea`, `evidence`.
A run that ends without handing back lets go of it, and after two of those the item stops and says so. A pass runs when the store changes (at most every 2 seconds) and every minute.
A signal older than its sort's `fresh` days isn't taken in. Under `a_day`, what cost the sender money goes first, then words, then clicks.
Tract's runner never takes a "when I say" box, and runs one agent per product at a time. A box that's up to them takes its likeliest way once they're heard from; a visit alone doesn't end a wait early.
Only what came back can set a result's facts (`paid`, `amount`, `replied` and the like): a hand-back can't, and an event can't set `paid`. A run lost to a restart costs its full cap and isn't one of the two tries.
A wake turned off by a process that runs no agents is stopped by the next pass of the one that does. A redrawn flow turned on again carries its live items over; one whose box is gone stops. Past `until` or out of money, nothing new
starts (an item holds before its next agent box, so a new turn-on carries it on), what waits on a person still can be answered, and the flow says it has ended.
`flowsOnce` has to be right when run twice at once, killed anywhere, and run after a week closed.

## The home

`look` at "" also has `sent` (“Waiting to hear”): a `step` address for each one a person posted to in the last 30 days with nothing back, with `can: heard`; `unpaid` (“Replied, not paid”) the same for those who answered and haven't paid or said no. Items in `waiting` with state `post` keep their `can` there (`posted`, `not-posted`). "Waiting on you" counts only what has a yes or no, or words to post; the rest is "to finish when you like".
