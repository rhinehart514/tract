# GTMs are pages of the product's file

Extends 0007. A product's `.tract` file holds several go-to-markets the way a design file holds pages. One is open: its board is the file's `board` (with its `history`), so everything that reads or edits the board (the app, Claude over MCP, undo) works on the GTM the person is looking at. The others sit under `pages`, each with its own board and Claude's changes to it. `page` names the open one. Opening another swaps it in. Adding one starts blank or copies the open one, without Claude's changes to undo.

Why: people want to try more than one way to sell the same product (landlords at $295, pest pros in packs of 40) without branches, copies of the file or a database. Keeping the open page as the file's board meant no reader had to learn about pages, and Claude Code works from whichever GTM is open. The cost is that opening a page writes the file, so the open page shows in a diff; that's also how a coding agent knows which GTM you mean.

Old versions (`versions`, from before Claude edited the board directly) are brought forward once: Claude's are applied as changes you can undo, and a person's become pages.

The board also gained **frames** (named regions a person draws; a card is in the frame that holds its corner, and Tidy draws one per lane) and two optional fields per card: its **shape** (entity, quote, page, metric, bet, statement, stage, channel, container, note) and its **area** (portfolio, intelligence, strategy, distribution, creative, revenue, customer, experiments, operations). Unset, both follow from what the card says and its kind (`src/core/shapes.ts`), so old files look right without a migration.
