# An environment is one thing: a workspace of panes

Date: 2026-12-31

## What was wrong

Words that asked to see several things were read as an aim. "A place to plan Q1: objectives beside the money and the people who replied" made the usual drawing and a card of records that mentioned "place". Across fifty businesses it sat loading, because every business was worked out before anything was shown. Aims set on a business weren't objectives, approaches were all called "New GTM", and nothing picked in one view narrowed another.

## The decision

A workspace (0043) holds panes. A pane is a surface: a `look` over any kind (where, order, group, count), a form (`as`), a size (`w`, `h`), its place in the order, and optionally `follows`, the pane whose picks narrow it. No second model and no migration: a kept workspace reads as before.

One table says what each kind is as a pane (`src/core/panes.ts`): what people call it, the conditions it takes and on which fields, and how it follows. A new kind joins by adding a row. The sentence reader and the following both read that table.

Following is worked out from the record when something is picked (`src/env/ties.ts`), never written. An objective holds its ideas; an idea is the version it's tried as; a version holds its copy, offer and people; copy holds who it went to and what came back. Picking one keeps what's under it and what it's under, and nothing beside it. Where the record ties nothing closer than the business (claims, pages, the drawing, what was done), the pane narrows by business. When nothing is tied, the pane says so rather than showing everything.

A sentence that only asks to see things is read by plain code (`src/core/panesaid.ts`) before anything about a business is worked out. A question, an aim or an instruction goes where it went. What wasn't understood is said once, and no word is ever matched against what's on record as a fallback. Anything richer is still an agent's work, through the same `arrange`.

An aim set on a business (the bet's passing number, and the last one said with `aim`) is listed with the objectives, with where it stands read from the system's own step. An approach nobody named is given a name from what makes it differ, on read.

Three kinds were missing as panes: `approach`, `money` and `offer`. All are read from what's already kept.

A sentence that orders something (money moved, authority given, this screen on another business, a new approach, the last change undone) is read first, by `src/core/saidact.ts`, and never becomes a page. The app shows it filled in from the words and a person presses the button (`web/src/lab/input/Commands.tsx`); `intend` refuses it and names the act to ask instead. Typed "undo", ⌘Z and the bar's button take back the same last change (`web/src/lab/shell/undo.ts`). The bare home is always every business.

## What follows

- Person, agent and sentence make the same thing: `intend` (with `into` to add to one), `arrange`, `workspace`, `reuse`.
- How it's looked at without saving is a look's `where`: `on` (every business, or one) and `pick:<pane>`.
- Days can be said as words (`@month`, `@today-7`), so a kept pane stays right next month.

## Not done

- Agent session spending isn't a row of money: it's only known as a total.
- A lesson and a check aren't tied to anything closer than their business.
- The reader is word matching. On 36 sentences set aside before it was written it read 31 right and left all 12 non-requests alone; the same person wrote both halves, so it flatters. On 38 new ones written after a later round of fixes it got 24 right on the first run, 4 partly and 10 wrong; most of those were fixed after, so only the first number measures it.
- Panes can't be filtered by what's missing (no money, no date, never written to): the reader says so.
