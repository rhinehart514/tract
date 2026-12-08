# Each section says how it's doing, and a product starts where it is

Superseded in direction by 0023 (git for your market). The code stays until docs/done.md replaces it.

A board that only shows cards is a drawing. Dogfooding Buffalo Projects, the question was why
visualising the go-to-market is worth anything. It's worth something when the picture shows what
works, what doesn't and what nothing measures, section by section, and when it starts from what the
person has already done.

Decided:
- **Every section has a band at the top of its frame.** It shows its lead number in a few words
  ("644 visits", "1,182 found · +38 this week", "12 sign-ups") or "Nothing measured yet", and a bar
  for how many of its steps something measures. The numbers come only from what Tract already holds:
  a tool's readings on the section's cards (added up by label, history aligned from the latest), the
  results by ref on the copy tied to them, and its cards' lists. A quiet section never looks fine.
  The logic is in `src/core/sections.ts`.
- **The band opens the section** (`views/board/SectionSheet.tsx`). It holds:
  - number tiles with their trend and sparkline;
  - every step, with its stage and number;
  - blind spots, each with a Measure ask, plus Connect a tool;
  - what happened to its cards.
  
  Three asks work on the section as a whole (`sectionAsk` in `src/core/asks.ts`):
  - Explore proposes three different bets as idea cards, which the person keeps or undoes;
  - Observe reads it and answers without changing the board;
  - Measure records numbers where a connected tool can, or proposes a list rule.
- **Start asks where you are.** "Starting fresh" drafts from the code, as before. "Already selling
  it", the default, also files "Read what's already out there" (`catchUpAsk`) once the product
  exists. Claude reads the live site, searches for where the product has already gone, and pins real
  people, questions and rivals to the Market. It records numbers from connected tools and suggests
  copy that already went out. It reads only and contacts no one. The same ask is in ⌘K and in every
  section, for products already on Tract.
- **The home says how much of each product is measured.** A "Measured" column shows the steps with
  a number or a list, of all steps, so the portfolio shows its blind spots too. The row cache's
  version was bumped so kept rows gain it.

Why: the value of a visual go-to-market is seeing, in one place, which parts of the path to customers
are working, which are blind, and what to try next. Without numbers, the board is just the plan.

The cost: until a tool is connected or Claude has read what's out there, most sections say "Nothing
measured yet". That's the honest state and the first thing to fix.

Decided 2026-12-07.
