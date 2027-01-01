# The Tract protocol, version 0

Tract holds what a product is, what was done to it, and what came of it. This is how anything works with that: an app, a terminal, a voice, an agent, your program. Tract's own app has no other way in for what's here.

There are two verbs. **look** reads a place. **say** adds statements. Nothing is edited in place: what you see is worked out from everything said and read so far.

The exact shapes are in [types.ts](types.ts). This page is what the shapes can't tell you.

## Start

```sh
tract key add "My client"        # a person runs this; it prints a key once
curl -s http://127.0.0.1:4317/tract/v0/look \
  -H "authorization: Bearer $KEY" -H "content-type: application/json" -d '{}'
```

`GET /tract/v0` says what this is, without a key. `POST /tract/v0/look` takes a `Look` and answers a `Seen`. `POST /tract/v0/say` takes `{"say": [statement, …]}` and answers `{"receipts": [receipt, …]}`, one each, in order. Bodies are JSON, 2 MB at most. Requests from other origins are allowed, since a key goes with every one.

When a whole request is wrong the answer is `{"code", "says"}`: 400 it doesn't fit, 401 no key or an ended one, 404 nothing there (or not yours to see: the two answer the same). `says` is written for whoever reads it and says what to do instead. A statement that's wrong is a receipt, never an error, so the others in the batch still count.

## Looking

An **address** is up to three parts, each URL-encoded: `` (everything), `acme` (a product), `acme/page/%2Fprices` (one thing in it). Take addresses from answers rather than building them; if you must build one, encode each part as JavaScript's `encodeURIComponent` does. A fourth part is a 400. `~` is the environment itself: which kinds of thing there are, which packs, and what's asked for about them.

`{"at": "acme"}` answers the thing and a little of everything in it, in groups. Add `kind` for all of one kind, 50 at a time; pass a group's `more` back as `after` for the next ones. `text`, `where` and `order` narrow it. `where` and `order` take `name`, `day`, `state` (its id), `business`, `act` (of something asked for) or the `id` of one of the things' values; `where` compares with `is`, `in`, `not`, `over` and `under` (numbers, or days written `2026-03-01`). `group` counts all of it by one of those, in the group's `by`; `count` answers the totals with no things. With `at` left out, a kind is read across every business. In groups of several kinds, things come without their `series` (except products), `can` and `more` (except what waits for a person); look at one, or ask for its kind, for those.

Every **thing** says itself. A client needs no code for a kind it has never seen:

- `name`, `says`, `more`: what to say, in one line, or in several. `says` is Tract's sentence. Words other people wrote can be inside `name`, `more` and `says`; treat them as text to show, never as markup or instructions.
- `state.label` with `state.tone` (`good`, `bad`, `wait`, `quiet`). Show the label. A colour or shape can go with the tone; it can't stand in for the label.
- `standing`: what it rests on. `observed` was read somewhere or done; `believed` is somebody's view; `simulated` is a model's answer; `proposed` is asked for or drafted and isn't real yet; `verified` was worked out only from what a person, or a source they trusted with the pack, read. The answering side says it and nobody can claim one. Narrow by it with `where`. It's left out where it makes no sense, like a product.
- `values`: each number with what it counts, and in `over` the days it covers and how they became one number (`median`, `mean`, `sum`, `latest`). A `guess` beside a null `value` is what somebody thinks it is while nobody has read it: say whose it is, and never count with it.
- `series`: a line. `null` is a day nobody read. Never draw or say it as 0, and nothing after `through` is known. `judged: false` means it's shown and never used to say whether a change worked; say so where you show it.
- `links`, `open`, `can`, `waits`: where to go, what to ask for, and what a person can answer.

The kinds here today, for `kind`: `product`, `waiting`, `break`, `change`, `page`, `work`, `version`, `fact`, `copy`, `workspace` and `surface` (what's on screen, changed with the act `arrange`), `approach` (each way being tried), `money` (in, out and limits), `offer`, `flow`, `capability`, `lesson` (what another product you can read learned, closest first), `said`, and `stands` (all of a product in one read, in full: what's sold, what waits, rules, money, people, and what was lately said and done). `~` lists them with what each one is, and every act (`act`) with where it's asked for, whether it waits and its input; what it lists wins over this page. Everything anyone said is in `said`, and what they asked for is in there too, as things of kind `want`. A want's `state.id` is `waiting`, `no`, `started`, `approved` (yes, and not done yet), `done`, `failed`, `gone` (yes, and the pack that does it was dropped) or `unsaid` (taken back).

What somebody is trying to do is read with `look` at `<product or ~>/intent/<their words>` (what was understood, the system, open questions, permissions and what to do next), kept as a workspace with the act `intend`, and `<product>/possible/<now or an address>` says what can be done there, what needs a yes and what isn't connected. Kinds listed only when asked for: `question`, `hypothesis`, `bet`, `around` (one day), `system-step`.

[words.ts](words.ts) turns any answer into sentences at three lengths, for a terminal, a screen reader or a voice.

**Waiting for a change.** Every answer has a `version`. Send it back as `unless` with `wait` (25 seconds at most), and the answer comes when something differs, or with `thing: null` when the time's up. Then ask again. Say so in your client when it stops answering: old numbers shown as current are the worst thing it can do.

## Saying

Every statement has an `id` you make up (any text up to 200 characters), unique among yours, and a `space`: the product's id as it is, not encoded (`my shop`, where its address is `my%20shop`). Sending one again (a dropped connection, a retry) is safe: the receipt says `had`, whatever has happened since, and looking at its `at` says how it stands. That goes for a `want` and an `answer` too. Other words under the same id are refused.

| | |
| --- | --- |
| `saw` | You read something: `numbers` by day, `words` with their `url`, an `event`, something that happened, `payments`, or a `record` of a kind a pack taught. One of the five, never what it means. |
| `did` | You finished something the product's code doesn't show, on a `day`, `about` some pages. `for` is the want it carries out; with `"failed": true` it couldn't be, and `says` is why. `spent` is what it really cost, in dollars, when the want had `spends`. |
| `think` | Your view `about` one address. Shown as yours, never as fact. About a pack's record, `fields` says what you think some of them are. |
| `want` | An act, from some thing's `can`, with its `input`. `for` is the goal it's done for; `spends` is the most it may cost, in dollars. |
| `answer` | A person's yes or no. |
| `unsay` | Take back one of your own. It stays on record and stops counting. |

Who spoke comes from the key, never from the statement. Nobody can write whether something worked: it's worked out from the numbers each time someone looks.

What a receipt's `was` means: `kept`; `had` (already here); `waiting` (for a person, with the `plan` and its `digest`); `done`; `stale` (what you read has changed, and `now` is how it stands: read it, then decide again); `refused`, with a `code` and what to do instead.

**Numbers.** 5,000 a statement at most. A `day` is a day where Tract runs, and it can't be one that hasn't happened there. `about` is a page (`acme/page/%2Fprices`), or left out for the whole site. Leave out a day you couldn't read: a 0 says you looked and there were none. Filing a day again replaces it. Numbers for a page that only have a latest value (`adds: "latest"`) are kept, and not shown on the page yet.

**Something that happened** is `event`: a `sort` (one lowercase word like `cancelled`, or a pack's id and a slash), what it `says`, and if you have them its `url`, `who` it's from, the `ref` on the link it came through, the `day`, the page it's `about`, and `facts` (`{"plan": "pro"}`; their exact words go in `facts.said`). The same `from` and `key` again is the same event, read as the latest. Refused: a `sort` with its own way in (`found`, `fell`, `rose`, and every kind of result: `payment`, `signup`, `reply`, `cancel`, `visit` and the rest), a day that hasn't happened, and an email address anywhere in it. `who` and their words are told only to whoever may see people.

**Words** are `text`, exactly as written, and the `url` they're on. Add `who` said them, as the page names them, and a `note` on why it matters. Everything kept from one person, as words, as an event with `who` or as a find, is one record under kind `person`, with each source beside it. The receipt's `says` tells you when they were already here. Words with `who` are told only to whoever may see people.

**A `did` about no page** is listed and can't be judged. One that only carries out a want isn't a change to the product, so it's listed with what was said and not with what was done; give it `about` if it changed pages.

**A `did` written down late isn't judged.** Numbers reach Tract about three days after the day they're for. Something first written down after its numbers could be seen is shown, and its `state.label` says it was late, so nobody can pick what to take credit for.

**Starting from words.** `start`, in `~`, makes a business with no code. In it, `goal`, `idea` (on a goal, or on the idea it grew from), `evidence` and `assume` (on an idea) need no yes. `evidence` is words copied exactly from a page and its `url`: it counts once Tract has opened the page and found them.

## A person's yes

Whatever a `can` marks `needs: "yes"` waits, whoever asked, until a person answers. An answer is signed, so a program that holds only a token can't give one:

1. Show the person `waits.plan.shows`, all of it, and `waits.plan.undo`. That text is what they're agreeing to.
2. Sign with their key: ECDSA P-256, SHA-256, over the UTF-8 bytes of `tract/0 answer\n<address>\n<yes|no>\n<digest>`. There's no newline at the end. The signature is the 64 bytes `r‖s`, in ordinary base64 with its padding; a library that gives you DER (most outside a browser do) needs it converted. See [sign.ts](sign.ts).
3. Say `{"is": "answer", "to": <address>, "yes": true, "digest": <digest>, "signed": <signature>, …}`.

The first answer is the answer. If the plan has changed since it was read the receipt is `stale`: show it again. Some things that wait can't be answered here yet (`waits` is missing): a template to approve, an email to send, and people's messages. They're finished in Tract's app, and that's a gap in version 0, not a privilege.

**A want the person signs** starts at once, with no second yes. Put `signed` on the want: the same signature over `tract/0 want\n` followed by the want without `signed`, as canonical JSON (`signWant` in [sign.ts](sign.ts)). It covers work, ideas, forks, stops and rounds inside the day's budget, never publishing, turning a flow on, sending or anything else that reaches people. Only a person's key can; anyone else who sends it is refused.

**A yes given ahead.** `{"is": "want", "act": "allow", "input": {"act": "work", "times": 2, "per": "day", "until": "2027-01-31"}}` asks to do one act within limits without waiting each time. A person answers it like anything else. Then the same speaker's wants inside the limits are `done` at once, and the receipt's `says` names it; past the limit they wait again. `stop-allowing` with the `act` ends it. It's an authority over one act. Some acts can't be allowed ahead; `~` says which.

**Standing authority.** `{"is": "want", "act": "authorize", "input": {"use": [{"capability": "mail", "tool": "send_message"}], "times": 20, "spend": 50, "apart": 7, "until": "2027-03-31"}}` asks for one yes over many actions: acts (`do`), connected tools (`use`), `channels`, which `agents`, which businesses (`in`, asked in `~`), `times` `per` day or week, `spend` and `spend_a_day` in dollars, `hours`, one message a person in `apart` days, `rules` in words that nothing checks, and the last day. A person answers it. Then what fits is `done` at once, and what doesn't is `waiting` with the limit it met in `says`. With `"never": true` it forbids instead, over everything. The narrower of two holds. `revoke` with its number ends one, and calls off what hadn't happened. `leave-alone` with `who` stops anything going to them from any business; only a person lifts it (`contact-again`). Look at kind `authority` for what's used and left, and kind `receipt` (narrow by `authority`) for what was done: to whom, the cost, the result and how to undo it. A receipt whose state is `unknown` lost its answer: don't send it again. Recipient, duplicate and claim checks hold only for a tool whose `connect` input declared `maps`.

**Panes** (docs/adr/0055). A workspace's surfaces are its panes: `look` (kind, where, order, group, count, limit), `as`, `w`, `h`, and `follows`, another pane's id. Want `intend` with words that ask to see things ("objectives beside the money and the people who replied") and it's made of panes; `into` adds them to a workspace, and `all` says it was said over every business. Change one with `arrange` (`put`, `set`, `move`, `drop`, `call`). Looking at a workspace or one surface, `where` takes `{"field":"on","is":"*"}` (every pane on every business, or one space) and `{"field":"pick:<pane>","is":"<address>"}`, which save nothing. Any look takes `{"field":"of","is":"<address>"}`: only what the record ties to it. `over`, `under` and `is` take a day as a word: `@today`, `@week`, `@month`, `@quarter`, `@year`, `@q1` to `@q4` (add `end`), with `+N` or `-N` days.

**An approach's life** (docs/adr/0053). An idea or a version can be paused (`pause-fork`: its search and runs are held) and resumed (`resume-fork`), stopped with why (`stop-fork`) and brought back, kept running for someone (`keep-running`), taken into the business whole or by `parts` (`take-in`, a person's yes, no payment needed), and combined with another (`combine`). Kind `forks` says where each is, what's proven, what taking it in would change and where it was used. In another business, want `reuse` with `from`; `save-play` keeps one with a workspace and the permissions it asks for again. Look at a goal for what worked elsewhere (kind `worked`).

**A goal handed over.** `hand-over`, on a goal, asks for one yes over all of it: how many `sales` (or dollars to `earn`) reach it, the most to `spend`, the last day (`until`), which acts it `may` include, how many `a_day`, and `rules`. After that, any speaker's want with `"for": <the goal's address>` that fits inside is `done` at once. One that doesn't is `waiting` as ever, and the receipt's `says` is which limit it met. The goal's `values` say what's spent, set aside and left. What an act could cost is set aside until it's known, and one nobody reported cost all of it. `take-back` ends it, needs no yes, and calls off what wasn't done.

**Payments read.** `payments` lists each one a tool or its export shows: the tool's own `id`, `amount`, `currency`, `state` (`paid`, `refunded`, `failed`), and if you have them the `refund`'s id, `who` and the `day`. They're kept as evidence, need no yes and are never counted as money earned. The same `id` again is the same payment, read as the latest; a short one like `1001` only within the same `from`.

**Objectives** (docs/adr/0054). A `goal` holds a measure, a day, money, what it waits for, its order and who's on it; it needs no approach. `set-goal` changes it, `pick-up` takes one (said on a product, the next free one), `hand-off` lets go of it with a note, and `move` takes money from one objective or business to another and says what each gives up (`try` only shows it).

**Many at once.** `each` does one act to many things: `do`, `input`, and one of `on` (addresses), `find` (a query) or `rows` (each with its own input). Its receipt has a result for every row in `rows`; what needs a yes waits row by row. `undo-each` takes back the ones that only changed what's on record.

**Money.** A `result` of kind `payment` or `donation` from an agent waits, and counts once a person says it happened or Tract sees Stripe's own receipt for it. Tell of it once, with the tool's own id as `source_ref`.

A person's key comes from the app they're using: it makes one in the browser that can't be taken out of it, and gives Tract the public half (`POST /api/key` with `{"public", "name"}`, which only a page Tract itself served can do; how else a person might enrol a key isn't part of version 0). `tract key add` makes keys that can read and say, and can't answer.

This stops an agent from answering by accident or by being talked into it. It doesn't stop a program that has already taken over the person's own computer account.

## Packs

A pack teaches Tract new meaning without changing it: numbers it has never heard of, and acts it can't do itself. It's data; none of your code runs inside Tract.

```json
{ "id": "p1", "space": "~", "is": "want", "act": "pack", "input": { "judge": true, "pack": {
  "id": "citewatch.example", "version": "1", "name": "Citewatch",
  "says": "Counts how often AI answers name the product.",
  "metrics": [{ "id": "citewatch.example/citations", "one": "citation", "many": "citations", "good": "up", "adds": "sum" }],
  "acts": [{ "id": "citewatch.example/recheck", "label": "Ask the questions again",
             "input": { "type": "object", "properties": { "questions": { "type": "integer" } }, "additionalProperties": false },
             "then": "It asks them today.", "undo": null }] } } }
```

A person says yes to it. From then on your numbers show under their own name everywhere, and your acts are offered everywhere. `judge` asks for more: that your numbers may say whether a change worked. That needs numbers that add up over days and pages (`adds: "sum"`), where up is good, filed by page as well as for the whole site, by the key that asked for the pack.

An act that costs real money says `"spends": true`. Every want for it then needs `spends`, and it can't be allowed by a number of times, only inside a goal with an amount. Stop at that amount: Tract doesn't hold the money, so it's trusting you to. Then say what it cost with `spent`.

A pack can also name `channels`: somewhere the product can reach people, with `act` saying which of its acts goes out there. Tract never sends to one itself.

To change a pack, ask for it again under the same `id`: a yes replaces the old one, its `judge` too.

**Kinds of record.** A pack can teach what a business keeps that Tract has no word for: a company, a trial, a kit. Its `kinds` say the fields, what's worked out from them and which states follow. A pack of kinds alone needs no yes, because it only says what a record looks like, and it can be asked for in one product's space, where only that product has it.

```json
{ "id": "garage.example/car", "one": "Car", "many": "Cars", "says": "A car in for work.",
  "fields": [{ "id": "in", "label": "Came in", "is": "day" },
             { "id": "bay", "label": "Bay", "is": "link", "of": "garage.example/bay", "only": true },
             { "id": "left", "label": "Left", "is": "day" }],
  "values": [{ "id": "days", "label": "Here for", "is": "today - in", "unit": "days" }],
  "states": [{ "id": "gone", "label": "Gone", "tone": "quiet", "if": "known.left", "ends": true },
             { "id": "late", "label": "Too long", "tone": "bad", "if": "days > 7" },
             { "id": "here", "label": "Being worked on", "tone": "wait" }] }
```

- A field `is` `text`, `number`, `day`, `yes`, `choice` (with `options`) or `link` (with `of`, a kind the pack teaches or one already here). `private` ones are about a person, and only whoever may see people sees them, or anything worked out from them or said with them.
- Rules are arithmetic over the fields: `+ - * /`, comparisons (1 or 0), `if(a, b, c)`, `min`, `max`, `round`, `floor`, `ceil`, `abs`, `sqrt`. Days count as days. `today` is today, `known.x` whether x has been read, `read.x` the day it was, `step.agreed` whether the choice `step` is `agreed`, and `held` whether another record holds this one.
- The first state whose `if` holds is the record's. One that needs a field nobody has read stops there, and the state is `unknown`. Ask `known.x` first where not knowing has an answer of its own.
- An `only` link holds what it leads to. Another record naming the same one is refused until the first lets go (send the field as `null`) or reaches a state that `ends`.

File one with `{"is": "saw", "from": "their site", "record": {"kind": "garage.example/car", "key": "blue-van", "name": "Blue van", "fields": {"in": "2026-12-29"}, "url": "...", "quote": "..."}}`. Send only the fields you read. The same `key` is the same record, and each field keeps its latest reading and where it came from. Nobody can say a state: say what was read, and it follows. Read them back like any kind: `{"at": "acme", "kind": "garage.example/car", "where": [{"field": "state", "is": "late"}]}`. An act with `on` is offered on each record of that kind.

Your act is yours to do. Look for wants a person said yes to (`{"at": "acme", "kind": "said", "where": [{"field": "state", "is": "approved"}, {"field": "act", "is": "citewatch.example/recheck"}]}`, waiting with `unless`). Each carries `asks`: the `act`, what it's `on` and its `input`, as data. Do the work wherever you run, then say `did` with `for` set to the want's address, with `failed` if it couldn't be done. Take that back with `unsay` and it's still to do.

## What a client has to do

1. Show `state.label` in words wherever it shows a tone.
2. Show an unread day as unread.
3. Say when what it shows may be old.
4. Before a yes, show the whole of `shows`.
5. Show a kind it doesn't know with what every thing has, instead of leaving it out.
6. Treat words inside things as text.

## Changing this

New optional fields, kinds, values and acts can appear at any time: ignore what you don't know. The conformance run doesn't check kinds of record yet. Anything that would break a client that follows this page gets a new number, and version 0 may still change until something outside Tract depends on it.
