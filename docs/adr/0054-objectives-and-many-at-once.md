# 0054: Objectives, and many at once

The spec (docs/specs/operating-environment.md) asks for one person to hold hundreds of objectives in one business or fifty, without being walked through them one next move at a time.

## Decided

- **A goal is the objective.** It gains a measure, a day, money, an order, what it waits for, the businesses it spans, a state (open, paused, done) and who has it. It needs no approach. There is no second kind and no table: each change is a statement, replayed in the order things were settled (`src/core/objectives.ts`, `src/env/ideas.ts`).
- **Agents don't duplicate each other.** `pick-up` holds one for a few hours; said on a business it takes the next free one. It says first and reads again, so two processes reaching together get two different ones. `hand-off` lets go with a note, and can keep it for somebody by name for a day.
- **One query for every kind.** `look` takes `where` (`is`, `in`, `not`, `over`, `under`), `order`, `group`, `count` and pages, over one business or all.
- **One way to change many.** `each` says an ordinary want for every row, from addresses, a query or rows with their own input. Every row is held to what it would be alone. `undo-each` takes back the ones that only changed what's on record; it leaves out anything that could have reached outside, and money moved.
- **Moving money says what's given up.** `move` needs the person's yes; `try` answers without moving anything. A goal handed over with a signed limit isn't changed this way.
- **A form is how a set is drawn, not another copy of it.** A surface keeps its query, what's selected and why when its form changes, and leaves the selection and the reasons behind when it's used in another business.
- **`next` is a view.** It lists several lines of work and says what they take from each other.
- **A harness is listed few tools.** Every tool's definition is read into every turn. `tract mcp` lists `look`, `say`, `start_product`, `get_checks` and `more`; the rest are reached through `more` and still answer to their names. Tract's own runs set `TRACT_TOOLS=all`.

## Not decided

- Whether a picked-up objective should be let go of when its agent's run ends, and not only when the hold runs out.
- The new forms (`table`, `steps`) are kept by the protocol; the app still draws them as a list.
