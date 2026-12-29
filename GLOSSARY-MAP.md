# Glossary Map

Cofork is go-to-market as code: each product's strategy in a `.tract` file next to its code, any agent plugs in, any person can read it in seconds.

## Contexts

- [Product Truth](./src/truth/GLOSSARY.md): what you sell and who it's for, verified against the code
- [Live Signal](./src/signal/GLOSSARY.md): reality outside the repo: signals, buyers, the market
- [Strategy Canvas](./src/canvas/GLOSSARY.md): what waits on a person (the gate), and whether everything said still agrees
- The environment (`src/env`, over the four): signals, flows and wakes (docs/adr/0042), answered through the protocol's two verbs

## Relationships

- **Product Truth → Strategy Canvas**: `CodeClaimChanged` raises an alert; copy that uses the claim can't be approved
- **Product Truth → Strategy Canvas**: `ClaimRevised` (a person changed a fact's words or proof, or dropped it) resolves that fact's alert, and flags copy already out that still says the old words until it goes out again
- **Live Signal → Product Truth**: `SignalsDismissed` (the same reason three times) becomes a rule proposal
- **Copy → Live Signal**: sending a reply marks the signals it answers
- **Live Signal + Product Truth → relationships**: a person's stage (asked, told, tried, paid, left, quiet) is derived in `src/core/relationships.ts` from their signals, the copy that went to them and the results tied to them, joined in `src/app.ts` when read; nothing about it is stored or typed. Their **thread** (what they said, what went to them, what came back), the **promises** dated in copy that went to them, and who it waits on (**waiting on you**, **no answer yet** after 24 hours) are derived the same way in `src/core/thread.ts`. A result typed as one sentence ("Dee replied") is read in `src/core/said.ts`
- **Signals → flows → wakes**: `src/env/signals.ts` reads finds, results, breaks and filed events as one kind; `src/env/engine.ts` moves each along the flows that are on and makes a wake when it's someone's turn. Rows are in `gtm.flows`; the drawing's words are `src/core/flow.ts`
- **Shared**: contexts reference each other by id only (signal, entity, copy); queries go through narrow ports
- **Product Truth ↔ Live Signal**: a rival or partner subject (in the `.tract` file) matches a company entity (in the database) by domain, joined in `src/app.ts` when read

## Words people see

The app uses plain words for someone new to GTM: a Signal is a **find**, an Asset is **copy**, dismissing is **not for us**, a claim is a **fact**, a claim's anchor is its **proof**, the gate is **waiting on you** (decisions only, one count everywhere: the top bar, the rail, the product menu, the home; setup and warnings are **checks** or **setup**), and a claim that is verified is **backed**, an audience subject is a **group of buyers**, and a rival is an **alternative**. Relationships are **people**, listed by stage (**asked**, **told**, **tried it**, **paid**, **left**, **quiet**); a shipped change that answers asks is **N people asked for X. It shipped**.

The **map** is every loop in every business on one picture (docs/specs/growth-map.md). A **signal** is something that happened that should change what's done next: said on screen as what happened, with what it **cost** whoever sent it (money, words, a click) and what proves it. A **flow** is what should happen when something happens: a drawing of **boxes**, **turned on** with a signed yes and three limits (how many a day, how much, until when), and **turned off** without one. A **wake** is one turn of work waiting for an agent or a person: **taken** for an hour, **handed back** or **let go**. What waits for your yes is **waiting on you**; what was done with nobody asked is **done without you**.

The product's `.tract` file holds **main** and its **branches** (one is open), each with cards. What was written on the old board and its notes page is read-only, as the `card` kind.

Each branch has its own **offer** (its promise, price, offer line and who it sells to, or the product's). In copy, a named value reads as **{price}** in the words and is shown filled in under **As it reads**; a template is copy **filled in for many**, approved with **Approve the template** after **Read these first**; a pull request is **Open a pull request**.

Since adr 0032 the center is the product: its **mission** (where the person says it's going), its **line** (what it is today and what it's **becoming**), its **areas** (parts a user would name) and a branch's **version** (what the product is there). In the code these are `becoming`.

The market side is git for your market (adr 0023): **main** (what's proven), a **branch** (a bet on one change from main, buyer, promise or price, with a **prediction**: a number by a date), **checks** (a real person's reply, ask, call, signup or payment against a branch), an **ask**, and **merge** (a payment folds a branch into main). A first message to someone is a **first touch**.

Before there's a product (adr 0038): a **goal** is **what you want**; an **idea** is one way to reach it, **only a guess** until pages back it; **evidence** is **what pages say**, for or against, and counts once Cofork finds the words there; trying an idea makes it a version.

A goal agents work on by themselves (adr 0039) is **handed over**, and a person can **take it back**. One go at it is a **round**, shown as **Work on it now**. Money it could still cost is **set aside**.

A **workspace** (adr 0043) is what's on screen around one thing somebody is trying to do. What's in it is a **surface**: ideas laid out, a comparison, a model, a preview, agents at work, what backs it. A **fork** is a copy that goes its own way, of a workspace, a surface or a loop.

What's brought in from outside (adr 0044) is a **source**, and each row, reply, request or part of it an **item**; on screen it's called by its own name and counted in its own words (rows, replies, requests, parts). A surface **folds** to its one line and **opens** again; **at a glance** is all of them folded (adr 0045). A page anyone can open is **live**: it's **put live** and **taken down** (adr 0046).

## Retired words

The app's controlled vocabulary: one word per thing. A retired word still means what it meant in old
docs, threads and an agent's memory, so this table points it at the word in use. Nothing the app shows
says a retired word: `tests/vocabulary.test.ts` reads this table and fails if one comes back.

| Retired | Use instead | Why |
|---|---|---|
| GTM, GTMs | branch (main is the first) | Since adr 0023 a GTM page is a branch; the screen said both for one thing |
| Said it | Asked | A person's stages are asked, told, tried it, paid, left, quiet |
| To look at, Needs you, to decide | Waiting on you | Four names for what waits on a person |
| Board | Map | The old board is gone (adr 0042); every loop in every business is the map |
| Write the bet, Finish the bet, Count the bet | Write the prediction, Finish the prediction, Count it | A branch is the bet; its prediction is the number by a date. Three names for writing it was one too many |
| No branch called yet | No prediction has reached its date yet | "Called" was a poker word for scoring a prediction |
| Pass line | What counts as passing | A bet's stop rule, in plain words |
| No bet yet | No prediction yet | What's missing is the number by a date, not the bet |
