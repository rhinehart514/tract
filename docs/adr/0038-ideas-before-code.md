# A business can start from words, and its ideas are statements

Status: building on `app/explore`, 2026-12-28. Waiting on Jacob.

Why: Tract began with a repo that already had something to sell. Jacob's direction is that it should help a
business with no customers yet: many directions explored at once, challenged before anyone commits, and a few
tried. Until now that took a repo, a promise and a buyer first.

Decided:

1. **`start` makes a business from a name and a wish.** It gets a new folder under `~/Tract` (or
   `TRACT_FOLDER`) with its own `.tract` file. It never takes over a folder that's there. It waits for a yes,
   each time.
2. **Goals, ideas and evidence have no tables.** Like packs and yeses given ahead, they're read back from
   settled wants (`src/env/ideas.ts`), so every client has them and nothing can drift from what was said.
3. **Evidence is a quote, and Tract checks it.** It opens the page and looks for the words. Found, it counts,
   once for each page. Not there, or the page wouldn't open, it's shown and doesn't count. This is the one
   thing kept beside the statements (`signal_quotes`). Tract doesn't judge whether the quote means what the
   agent says it means; the words and the link are there to read.
   A business's own records count too, apart (added 2026-12-29): evidence can name something brought in here in
   place of a page, and Tract looks for the words in it. They're shown as "your records", never added to what
   other people's pages say, since whoever brought one in could have written it.
4. **An idea's money is four guesses and a sum**, with who set them and where they come from. The app
   recalculates as you move them and keeps nothing until you say so.
5. **An agent looking for ideas may say three things**: `idea`, `evidence`, `assume`. It reads the open web, so
   Tract's own MCP server refuses anything else it says (`TRACT_SAYS`), whatever a page told it. No other run
   gets `say`.
6. **Trying an idea makes a version** with its buyer, promise and price, and looks for people daily within the
   budget. Nobody is contacted.
7. **The app**: businesses and their open goals down the left from 1024px; any things that say the same about
   themselves can be put side by side; what you can do with a thing sits under its name.

Limits:

- It checks public pages only. One behind a sign-in, or drawn entirely by script, comes back as couldn't be
  checked.
- Two agents can bring near copies of an idea under different names. Only the same name is refused.
- Two real runs so far. Looking: three ideas, eleven pieces of evidence, $0.66, under six minutes. Trying to prove
  one wrong: three more pieces, $0.15.

What this goes past: `docs/done.md` leaves new layouts until v1, and adr 0035 says the home is one column.

What would change this: ideas people try that evidence had called good and that nobody wants.
