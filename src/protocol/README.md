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

`{"at": "acme"}` answers the thing and a little of everything in it, in groups. Add `kind` for all of one kind, 50 at a time; pass a group's `more` back as `after` for the next ones. `text`, `where` and `order` narrow it. `where` and `order` take `name`, `day`, `state` (its id), `act` (of something asked for) or the `id` of one of the things' values. In groups of several kinds, things come without their `series` (except products), `can` and `more` (except what waits for a person); look at one, or ask for its kind, for those.

Every **thing** says itself. A client needs no code for a kind it has never seen:

- `name`, `says`, `more`: what to say, in one line, or in several. `says` is Tract's sentence. Words other people wrote can be inside `name`, `more` and `says`; treat them as text to show, never as markup or instructions.
- `state.label` with `state.tone` (`good`, `bad`, `wait`, `quiet`). Show the label. A colour or shape can go with the tone; it can't stand in for the label.
- `values`: each number with what it counts, and in `over` the days it covers and how they became one number (`median`, `mean`, `sum`, `latest`).
- `series`: a line. `null` is a day nobody read. Never draw or say it as 0, and nothing after `through` is known. `judged: false` means it's shown and never used to say whether a change worked; say so where you show it.
- `links`, `open`, `can`, `waits`: where to go, what to ask for, and what a person can answer.

The kinds here today, for `kind`: `product`, `waiting`, `break`, `change`, `page`, `work`, `version`, `fact`, `copy`, `workspace` and `surface` (what's on screen, changed with the act `arrange`), `flow`, `capability`, `lesson` (what another product you can read learned, closest first), `said`, and `stands` (all of a product in one read, in full: what's sold, what waits, rules, money, people, and what was lately said and done). `~` lists them with what each one is, and every act (`act`) with where it's asked for, whether it waits and its input; what it lists wins over this page. Everything anyone said is in `said`, and what they asked for is in there too, as things of kind `want`. A want's `state.id` is `waiting`, `no`, `started`, `approved` (yes, and not done yet), `done`, `failed`, `gone` (yes, and the pack that does it was dropped) or `unsaid` (taken back).

[words.ts](words.ts) turns any answer into sentences at three lengths, for a terminal, a screen reader or a voice.

**Waiting for a change.** Every answer has a `version`. Send it back as `unless` with `wait` (25 seconds at most), and the answer comes when something differs, or with `thing: null` when the time's up. Then ask again. Say so in your client when it stops answering: old numbers shown as current are the worst thing it can do.

## Saying

Every statement has an `id` you make up (any text up to 200 characters), unique among yours, and a `space`: the product's id as it is, not encoded (`my shop`, where its address is `my%20shop`). Sending one again (a dropped connection, a retry) is safe: the receipt says `had`, whatever has happened since, and looking at its `at` says how it stands. That goes for a `want` and an `answer` too. Other words under the same id are refused.

| | |
| --- | --- |
| `saw` | You read something: `numbers` by day, `words` with their `url`, an `event`, something that happened, or `payments`. One of the four, never what it means. |
| `did` | You finished something the product's code doesn't show, on a `day`, `about` some pages. `for` is the want it carries out; with `"failed": true` it couldn't be, and `says` is why. `spent` is what it really cost, in dollars, when the want had `spends`. |
| `think` | Your view `about` one address. Shown as yours, never as fact. |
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

**A yes given ahead.** `{"is": "want", "act": "allow", "input": {"act": "work", "times": 2, "per": "day", "until": "2027-01-31"}}` asks to do one act within limits without waiting each time. A person answers it like anything else. Then the same speaker's wants inside the limits are `done` at once, and the receipt's `says` names it; past the limit they wait again. `stop-allowing` with the `act` ends it. Some acts can't be allowed ahead; `~` says which.

**A goal handed over.** `hand-over`, on a goal, asks for one yes over all of it: how many `sales` (or dollars to `earn`) reach it, the most to `spend`, the last day (`until`), which acts it `may` include, how many `a_day`, and `rules`. After that, any speaker's want with `"for": <the goal's address>` that fits inside is `done` at once. One that doesn't is `waiting` as ever, and the receipt's `says` is which limit it met. The goal's `values` say what's spent, set aside and left. What an act could cost is set aside until it's known, and one nobody reported cost all of it. `take-back` ends it, needs no yes, and calls off what wasn't done.

**Payments read.** `payments` lists each one a tool or its export shows: the tool's own `id`, `amount`, `currency`, `state` (`paid`, `refunded`, `failed`), and if you have them the `refund`'s id, `who` and the `day`. They're kept as evidence, need no yes and are never counted as money earned. The same `id` again is the same payment, read as the latest; a short one like `1001` only within the same `from`.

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

Your act is yours to do. Look for wants a person said yes to (`{"at": "acme", "kind": "said", "where": [{"field": "state", "is": "approved"}, {"field": "act", "is": "citewatch.example/recheck"}]}`, waiting with `unless`). Each carries `asks`: the `act`, what it's `on` and its `input`, as data. Do the work wherever you run, then say `did` with `for` set to the want's address, with `failed` if it couldn't be done. Take that back with `unsay` and it's still to do.

## What a client has to do

1. Show `state.label` in words wherever it shows a tone.
2. Show an unread day as unread.
3. Say when what it shows may be old.
4. Before a yes, show the whole of `shows`.
5. Show a kind it doesn't know with what every thing has, instead of leaving it out.
6. Treat words inside things as text.

## Changing this

New optional fields, kinds, values and acts can appear at any time: ignore what you don't know. Anything that would break a client that follows this page gets a new number, and version 0 may still change until something outside Tract depends on it.
