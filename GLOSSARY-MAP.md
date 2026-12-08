# Glossary Map

Tract is go-to-market as code: each product's strategy in a `.tract` file next to its code, any agent plugs in, any person can read it in seconds.

## Contexts

- [Product Truth](./src/truth/GLOSSARY.md): what you sell and who it's for, verified against the code
- [Live Signal](./src/signal/GLOSSARY.md): reality outside the repo: signals, buyers, the market
- [Strategy Canvas](./src/canvas/GLOSSARY.md): what waits on a person (the gate), and whether everything said still agrees

## Relationships

- **Product Truth → Strategy Canvas**: `CodeClaimChanged` marks the claim changed; copy that uses it can't be approved, and `check_board` flags the cards that show it
- **Product Truth → Strategy Canvas**: `ClaimRevised` (a person changed a fact's words or proof, or dropped it) pins a flag (by `tract`) on copy already out that still says the old words, until it goes out again
- **Live Signal → Product Truth**: `SignalsDismissed` (the same reason three times) becomes a rule proposal
- **Copy → Live Signal**: sending a reply marks the signals it answers
- **Live Signal + Product Truth → relationships**: a person's stage (asked, told, tried, paid, left, quiet) is derived in `src/core/relationships.ts` from their signals, the copy that went to them and the results tied to them, joined in `src/app.ts` when read; nothing about it is stored or typed
- **Shared**: contexts reference each other by id only (signal, entity, copy); queries go through narrow ports
- **Product Truth ↔ Live Signal**: a rival or partner subject (in the `.tract` file) matches a company entity (in the database) by domain, joined in `src/app.ts` when read

## Words people see

The app uses plain words for someone new to GTM: a Signal is a **find**, an Asset is **copy**, dismissing is **not for us**, a claim is a **fact**, a claim's anchor is its **proof**, the gate is **waiting on you** (one list, `Decisions`, wide or narrow), and a claim that is verified is **backed**, an audience subject is a **group of buyers**, and a rival is an **alternative**. Relationships are **people**, listed by stage (**asked**, **told**, **tried it**, **paid**, **left**, **quiet**); a shipped change that answers asks is **N people asked for X. It shipped**.

On the board, after a design file: a product has one board, with **frames** (named regions you draw) holding cards; a frame can set its own promise, price or offer for the copy inside it (an older file's GTM pages fold into such frames, adr 0024). A card is a **value** (the promise, the price, the offer, a fact or a group of buyers), a **fact**, **copy** drawn in its real frame, or a **number**; a note is a **comment** on a card or a frame. The lines between cards are drawn from what they point at (a value **used** by copy, a fact that **proves** it, a number that **counts** it).

The product has one **offer** (its promise, price, offer line and who it sells to). In copy, a named value reads as **{price}** in the words and is shown filled in under **As it reads**; a template is copy **filled in for many**, approved with **Approve the template** after **Read these first**; a pull request is **Open a pull request**.
