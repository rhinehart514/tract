# Whole-product UX directions

Five fundamentally different directions for Tract's experience, each run through the same three
scenarios and compared. They draw on everything in this folder: the running product
([brownfield.md](./brownfield.md)), pen.dev ([pen-dev.md](./pen-dev.md)), other products
([references.md](./references.md)), the object model and interactions
([objects-and-interactions.md](./objects-and-interactions.md)), each domain ([domains.md](./domains.md)),
and time and agents ([time-and-agents.md](./time-and-agents.md)). Nothing here is decided.

## What every direction shares

Whichever direction wins, these come from the research and hold in all five:

- **Objects, not cards.** A claim, rival, bet, audience or piece of copy exists once and appears in many
  places by reference. Each has a native look:
  - a claim is a sentence with its proof under it
  - a bet is a line toward a target ending on a date
  - a rival is their live page with what changed
  - an audience is their own words

  See [objects-and-interactions.md](./objects-and-interactions.md).
- **Thirteen interactions, on every object:** select, open, edit, connect, compare, ask, make, check,
  watch, fork, decide, history, publish. Agents can do all of them except decide and publish. That's ADR
  0001 written as two interactions. Experiments aren't an object: they're fork, watch, compare and decide.
- **Selection is the agent's scope.** What you've selected is what you're asking about, in the app and
  over MCP. Today no MCP tool reads the person's selection (`src/mcp/server.ts`).
- **Change lives on the object.** A dot for anything someone else changed since you looked. Work in
  progress shows on the card being worked on. A thing fades as it ages and gets a red ring when it fails.
  It's grouped by run, never counted toward what waits on you unless it expires.
- **One history.** It replaces the six places change shows today. Going back adds an entry; it doesn't
  erase one.
- **Every yes says what it touches and whether it can be undone.**
- **Reuse like pen.dev's components and variables.** An offer, audience or reply template is defined
  once. Each use lists only what differs. Prices and facts are named values copy refers to. This is
  pen.dev's mechanism (components, instances, overrides, `$variables`) and the biggest thing Tract didn't
  take ([pen-dev.md](./pen-dev.md)).
- **The pen.dev look,** per the 2026-12-04 verdict: light gray ground, white objects on a soft shadow,
  small quiet type, colour only as a small dot or tag.

## Three scenarios used to compare

1. **A rival drops their price.** Rival X goes from $29 to $19. Our hero says "half the price of X", and
   a comparison page and two replies say similar things. Spans Research, Strategy and Creative.
2. **Offline mode shipped, and 14 people asked for it.** A commit closes the ask. They need replies, a
   changelog entry and a post. Spans Customers, Distribution and Creative.
3. **Monday, ten products.** Which product gets the week? One should probably be killed. Spans
   Portfolio, Performance and Experiments.

---

## Direction 1: The board, kept true

**Evolution.** The pen.dev board stays home. What changes is what's on it and how it behaves.

**On open:** the product's board, zoomed to fit with a readable minimum. Today fit stops at 60% and
titles drop to about 9px (`FreeCanvas.tsx`). Here, below a zoom level, cards collapse to their title and
number, and lanes get headers. A thin history strip runs along the bottom. The right panel opens on
**what you can do with the selection**, not on shape and area pickers. The left panel holds the waiting
list and layers.

**What changes:**
- Cards reference objects.
- Change marks appear on cards.
- A card shows live progress while an agent works on it.
- Shapes and areas move into a "Style" section at the bottom of the inspector.
- The six change surfaces fold into the strip.
- The Claude tab becomes the selection's thread, opened only when you want it.

**Scenarios:**
1. **Rival drops their price.** A dot appears on rival X's card overnight. Select it: the inspector
   shows ~~$29~~ $19 and lists "3 of ours are now false", each a link. Click "Fix all three". Three cards
   show progress, then each has a suggested edit. Decide on each, or approve all after reading one.
2. **Offline mode.** The "offline mode" need card gets a quiet line: "shipped in a1c9f3, 14 asked". Ask,
   "tell them", makes 14 drafts and a changelog entry. They appear as one waiting item: read three, then
   approve all.
3. **Monday.** The product menu shows ten rows with pace. You open each board in turn.

**Strengths:** least disruption, keeps the accepted look, keeps spatial memory.

**Weaknesses:** the canvas is still the least useful thing at real size, and Monday across ten products
is ten boards. Brownfield's deepest limitation stands: the home screen is the least informative part.

---

## Direction 2: The canvas of real things

**Transformative and spatial. The most faithful to pen.dev.** In pen.dev, frames are real screens, not
diagrams of screens. Here the board is made of the real things that go out: the actual hero, the
rendered landing page, real emails, real directory listings, the rival's live page, a person's own post
asking for something. The abstract strategy cards (needs, promises, places) go away as objects. They
become the labels and groupings around the real things.

**On open:** a canvas laid out by where things meet buyers. Your site's pages render live on the left,
then outside places (HN, the MCP Registry, a subreddit) with their real listings and threads, then the
inbox of replies. Rivals' pages sit at the edge, with diffs. Every sentence on every artifact has its
proof underline. Facts and prices are named values, so a price change ripples through every artifact
visibly.

**What's new:**
- **Frames are GTMs,** like pen.dev pages. An offer is a component and each GTM uses an instance with
  its overrides.
- **Ask for variants and agents build them side by side,** labelled by the difference: "for agencies",
  "shorter", "price first". This is pen.dev's parallel versions.
- **Numbers sit on the artifacts:** visits on the page, replies on the thread.

**Scenarios:**
1. **Rival drops their price.** Rival X's page at the edge shows the diff. Every sentence that cites the
   old snapshot, on the hero, the comparison page and two replies, turns amber where it sits. Select the
   amber sentences across artifacts and "fix". Each one rewrites in place with tracked changes. Approve
   by artifact.
2. **Offline mode.** The 14 threads where people asked sit in the outside-places area, each with a
   drafted reply under it. The changelog entry renders on your site's changelog frame. Select all 15 and
   approve after a sample.
3. **Monday.** Weak. Ten products is ten canvases of artifacts. This direction needs a portfolio layer
   from somewhere else.

**Strengths:**
- The most desirable and concrete: you see exactly what the world sees.
- Proof underlines and named values make "always true" visible.
- Closest to pen.dev's philosophy, and the likeliest screenshot.

**Weaknesses:**
- Needs rendering (Satori, preview deploys) and live pages.
- Strategy has no home of its own.
- Heavy at 100 products.

---

## Direction 3: The living document

**Object-centric, text first.** A product is a document. From the top:
- the bet, as a sentence with its live line inline
- the promise, followed by its facts, each with proof
- each audience in their own words
- rivals as blocks showing what changed
- then the copy, each piece expandable to its rendered page

Agents edit it as tracked changes, like Google Docs' suggesting mode. Numbers are inline values that
update. Hovering anything shows its proof or its history.

**On open:** the document, scrolled to what changed since you looked. Changed passages are marked in the
margin. A margin rail lists open suggestions, like comments.

**What's new:**
- **The document is the `.tract` file's natural reading form.** It matches the file, so an agent's diff
  and the person's view are the same thing.
- **The board becomes one embedded block,** the Distribution flow, not the home.

**Scenarios:**
1. **Rival drops their price.** The rival's block shows the diff. Below it, the sentences in the
   document that cited it are marked, and three tracked changes are already waiting from the agent that
   was watching. Accept one at a time in the margin, or accept all.
2. **Offline mode.** The "offline mode" fact gets a margin note: "14 asked, shipped today". Its suggested
   replies are a collapsed block of 14 under it. Expand, read three, accept.
3. **Monday.** Ten documents. Each opens at "what changed", which is fast, but there's still no
   comparison across products.

**Strengths:**
- The clearest reasoning: strategy reads as an argument.
- Tracked changes are a familiar, precise way to review agents.
- Maps one-to-one to the file and to diffs.
- Scales to dense detail.

**Weaknesses:**
- Loses the spatial, visual quality and the pen.dev identity.
- Relationships and flows get flattened.
- Less of a screenshot.

---

## Direction 4: Four views over one model, with decisions on top

**Structured.** One set of objects and four compositions. Each is chosen because it's the best
representation for some of the work ([domains.md](./domains.md)):

- **The table:** Portfolio, Revenue and Customers. Rows are products or relationships. Columns are plain
  questions agents answer, and each cell shows its source, as in Clay.
- **The document:** Strategy, Creative and Research, switching to the rendered page.
- **The timeline:** Experiments, Performance and history. The bet's line with every change marked,
  scrubbable.
- **The board:** only the Distribution flow, the one place position means something.

A **decision list** frames all four. At home it's the full ranked list across products. In the other
three it's filtered to what's in view. You move between views by object: a link opens its object where
it lives.

**On open:** the decision list above the portfolio table.

**Scenarios:**
1. **Rival drops their price.** The decision list's top item: "X dropped to $19. 3 of your sentences
   are false. Fixes ready." Enter opens the document at the first one with tracked changes. Accept and
   go back.
2. **Offline mode.** Decision item: "14 asked, it shipped. Replies, changelog and post ready." Enter
   shows a sample of three and the full list.
3. **Monday.** The strongest of all five directions. The table has ten rows with columns for chance of
   passing, minutes spent last week, results, and the agent's recommendation with its reason. Sort by
   value per minute. Select the bottom row and choose "kill". The agent drafts the wind-down as one
   decision.

**Strengths:**
- Every domain gets its best representation.
- The only direction that handles ten to a hundred products well.
- The decision list spends attention on deciding.

**Weaknesses:**
- Four views to learn, though they share one set of interactions.
- The pen.dev canvas stops being home, against the verdict.
- Most views would open empty until outcomes and people data come back after v3.

---

## Direction 5: The repo is the workspace

**Unconventional, agent first.** Work happens where the person already works: the coding agent, the
terminal, PRs. The app exists to review.

**Where things show up:**
- **The coding agent:** Claude Code's status line shows the product's pace and what waits. A hook puts
  evidence into the agent's context when it opens a file.
- **PRs:** changes to pages, listings and lifecycle email arrive as PRs with a Tract comment ("closes 14
  asks, replies drafted").
- **The app:** opens from a link straight to one review. The review works like GitHub's: changed objects
  marked "viewed" one by one, then one decision.

**On open:** there's no home. `tract` in a terminal prints the state, and links open reviews.

**Scenarios:**
1. **Rival drops their price.** The next time the coding agent runs, the status line reads "3 claims
   false (rival X)". `tract fix` opens a PR changing the hero and the comparison page. The two replies
   wait in a review link. Merge, and open the link.
2. **Offline mode.** The PR that ships offline mode gets a Tract comment: "This closes 14 asks." After
   merge, the review link has the replies and the post.
3. **Monday.** `tract status` prints the ranked table. Weak for deciding a kill: it's a text table with
   no evidence to inspect.

**Strengths:**
- Zero context switching for someone who lives in Claude Code.
- Merge is a natural yes for files.
- The highest agent output per minute of attention.

**Weaknesses:**
- Invisible to anyone who doesn't code.
- No place to think.
- Weak desirability as a product people choose.
- Leaves the whole visual direction behind.

---

## Comparison

Scored high, medium or low against the criteria in the brief. These are judgments from the research,
not measurements.

| | 1 Board kept true | 2 Canvas of real things | 3 Living document | 4 Four views and decisions | 5 Repo is the workspace |
|---|---|---|---|---|---|
| Desirability | Medium | **High** | Medium | Medium | Low |
| Clarity | Medium | High | **High** | High | Medium |
| Expressiveness | Medium | **High** | Medium | High | Low |
| Discoverability | High | Medium | High | Medium | Low |
| Interaction efficiency | Medium | Medium | High | **High** | **High** |
| Commercial effectiveness | Medium | High | Medium | **High** | Medium |
| Agent output per minute of attention | Medium | High | High | High | **High** |
| Coherence | Medium | High | **High** | Medium | Medium |
| Scales to 100 products | Low | Low | Low | **High** | Medium |
| Distance from today | **Small** | Large | Large | Large | Medium |

## Reading the comparison

**No single direction wins.** Two are complementary, and the pattern is pen.dev's own:
- **Direction 2 (the canvas of real things) as the product,** because it's the most desirable and the
  most faithful to pen.dev. Seeing the real things with proof under every sentence is what nobody else
  can show.
- **Direction 4's table and decision list as the portfolio,** because it's the only direction that works
  at ten products and more.
- **Direction 3's tracked changes as how agent edits look inside artifacts.**
- **Direction 5's terminal, hooks and PRs as how the coding agent participates,** without being the
  home.

This is how pen.dev works: a canvas of real screens, a file in the repo, and agents through MCP and a
CLI.

**The risk is a hybrid that's four products.** It stays one product only if:
- the thirteen interactions behave identically in every view
- every object has one identity
- the decision list is the only thing that ever asks for a click

## Tensions to resolve

1. **Is the canvas home?** The 2026-12-04 verdict accepted the pen.dev look and board. Direction 2 keeps
   the canvas but changes what's on it. Directions 3 and 4 take it off home. Only a rendered comparison
   can settle it.
2. **Cards as references to shared objects.** This is what every direction needs. It also means editing a
   card edits something shared, deleting a card doesn't delete the thing, and `.tract` diffs get harder to
   read by hand.
3. **Spatial memory versus agents that move things.** Agents can only add in empty space and never move
   the person's objects. That's pen.dev's rule, and it should be Tract's.
4. **The yes gets thinner as it scales.** Approving after a sample and merging a PR are faster, and also
   read less. Reading has to be the shortest path to yes: a sample shown first, and the consequence
   stated.
5. **Empty views.** Directions 2 and 4 depend on outcomes and people data the v3 migration removed.
   Without them, the numbers on artifacts and the table's result columns are blank.
6. **The runner is one-shot `claude -p`.** Steering an agent mid-run and showing live progress per object
   need a long-lived session (`src/canvas/runner.ts`).

## Questions only Jacob can answer

1. Is the canvas of real things (direction 2) the product's home, with the table and decision list
   (direction 4) as the portfolio's?
2. Do cards become references to shared objects?
3. Do offers and audiences become reusable components with overrides, and facts and prices named values
   in copy? This is the pen.dev mechanism.
4. Is a sample of three plus "approve all" an acceptable yes, and for which kinds of work?

The Pen.dev compositions in `design/explorations/` show these directions as screens.
