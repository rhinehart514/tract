# Exploration: what pen.dev actually is, and what Tract should take from it

One of six parallel explorers in the UX exploration. This one studies pen.dev's product and interaction
model in depth and asks which of its principles carry over to commercial work. It builds nothing.

Claims are marked **verified** (with the source: the pen.dev skill files served by its MCP server, the
live app state, pen.dev's docs, changelog or pricing page, or Tract's code) or **assumption**.

Sources used:

- The pen.dev MCP server connected to this machine: `read_skill` (SKILL.md, `pen-schema.md`, `execute.md`,
  `guide/components.md`, `guide/design-system.md`, `guide/code.md`, `code-website.md`, `whiteboard.md`)
  and `get_app_state`. Nothing was executed or saved against the open document.
- pen.dev's docs ([AI integration](https://docs.pencil.dev/getting-started/ai-integration),
  [AI agents](https://docs.pencil.dev/core-concepts/ai-agents),
  [.pen files](https://docs.pencil.dev/core-concepts/pen-files),
  [the .pen format](https://docs.pencil.dev/for-developers/the-pen-format),
  [CLI](https://docs.pencil.dev/for-developers/pen-cli),
  [design to code](https://docs.pencil.dev/design-and-code/design-to-code)),
  [pen.dev](https://pen.dev), [changelog](https://pen.dev/changelog), [pricing](https://pen.dev/pricing).
- Outside views: [Thoughtworks Radar](https://www.thoughtworks.com/radar/tools/pencil),
  [Better Stack guide](https://betterstack.com/community/guides/ai/pencil-ai/),
  [DataArt](https://team.dataart.com/articles/ai-design-code-gap-tools),
  [Subframe comparison](https://www.subframe.com/tips/subframe-vs-pencil),
  [Geeky Gadgets](https://www.geeky-gadgets.com/pencil-dev-claude-code/).
- Tract: `docs/explorations/experience.md`, `design/verdicts/log.md`, `web/src/views/board/Panels.tsx`,
  `web/src/views/ProductView.tsx`, `src/core/types.ts`, `README.md`, ADRs 0001, 0003, 0007, 0008.

## What pen.dev is (verified)

- A vector design canvas for app screens, websites, slides and marketing material, with a nested object
  tree, that runs as a desktop app and inside IDEs. It was called Pencil (pencil.dev) until some point
  after February 2026; the site now says "pencil.dev is now pen.dev" ([pen.dev](https://pen.dev);
  Better Stack and Thoughtworks still use "Pencil").
- It is built for agents first. The app has its own agent composer, and any outside agent (Claude Code,
  Codex, Cursor and others) can read and write the canvas through a local MCP server. Thoughtworks singles
  out that this access is read and write, where Figma's MCP was read-only when they wrote it.
- A design lives in a `.pen` file that sits in the repo next to the code and is versioned with git ("Works
  with Git like a code file", [.pen files](https://docs.pencil.dev/core-concepts/pen-files)).
- It also works as a research and planning surface: the skill has guides for competitive research,
  recruiting profiles, sitemaps, PR review and trip planning, built from live browser pages placed on the
  canvas (`SKILL.md`, `whiteboard.md`).
- Pricing: free with 5 agent days a month and one agent at a time; Pro $16 per user with up to 3 agents;
  Ultra $48 with up to 6 agents and team workspaces ([pricing](https://pen.dev/pricing)).
- The open document on this machine is Tract's own design file,
  `/Users/jacobrhinehart/Projects/gtm/design/tract.pen`, with pages Screens, Components and Card study, 29
  top-level frames on Screens (Board, Board · Card open, Board · Waiting queue, Bar · Typing a command,
  Command list, Board · Facts lens, Phone · Board, and more) and 64 reusable components (`get_app_state`).

On the file format there is a conflict. The docs say ".pen files contain a JSON structure" and the
homepage says "It's just a JSON file". The MCP server's own instructions on this machine say ".pen files
are encrypted: access them only via the MCP tools" and "never use Read or Grep on .pen files". Either the
format changed recently or the instruction is there to stop agents editing the file by hand. Both sources
agree on the practical rule: change the file through the app, the CLI or the MCP, never by editing it
directly ("Use pen.dev, the CLI or the MCP tools to modify .pen files instead of editing the JSON
directly"; "Do not resolve a design conflict by editing the JSON directly").

## Interaction architecture

### Human-agent interaction model

- **One document, many writers, all visible.** The person, the in-app agent and outside MCP agents all
  edit the same document, and changes are shown live: "Changes in the document are presented in real-time
  to the user. Make the changes in a logical order as a designer would" (verified, `SKILL.md`). Outside
  agents get "visible cursors on the canvas" (verified, changelog Oct 15 2026).
- **The document can change under the agent.** "pen.dev is a collaborative multiplayer environment: the
  document can change while you work, so the state you remember may be stale. If a node is missing or no
  longer matches what you expected, re-read instead of recreating it, and don't undo changes the user made
  in the meantime" (verified, `SKILL.md`). The person's edits always win, and the agent is told to work
  around them.
- **Work in progress is marked on the object.** An agent sets `placeholder: true` on any frame it is
  building, which shows a "Generating" label on the canvas, and clears it when that frame passes its
  checks, "Don't wait until all screens are finished" (verified, `SKILL.md`, `pen-schema.md`). The person
  sees which parts are finished and which are not, per frame, not per run.
- **Show something fast.** "Minimize the time between the user requests and showing something on the
  screen" (verified, `SKILL.md`). Image generation runs in the background so it never holds up the rest
  (verified, `execute.md`).
- **Several agents in parallel.** Runs can split one task ("Divide and conquer") or make separate
  versions ("Build separate versions") with Layout, Style or Creative variation (verified,
  [AI agents](https://docs.pencil.dev/core-concepts/ai-agents), changelog Nov 12 2026). Running agents can
  be steered mid-run (changelog Oct 1 2026).
- **Comments are a channel to agents.** Review comments live on pen.dev, not in the file. Agents can list
  and reply to them; what they post carries an "[AI] " prefix under the person's name; they reply or
  resolve only when asked and start a thread "only to flag a question or decision you can't settle
  yourself, one thread per node" (verified, `comments` tool description). "Agents reply to review
  comments" shipped Nov 30 2026; "Send to Agent" and sticky notes shipped Nov 5 2026 (changelog).
- **Things agents leave to the person.** "Leave sign-in, personal details, form submissions, purchases,
  and bookings to the user" (verified, `whiteboard.md`). "Don't put secrets in client code, submit real
  forms" (verified, `code-website.md`). Computer use is off by default (changelog Nov 30 2026).

### Direct manipulation

The person works the canvas as in any design tool: select, move, resize, edit text, reorder, hide, group
and rename layers ("Reorder, hide, group, rename, and select any layer with full control",
[pen.dev](https://pen.dev)), eyedropper, image crop (changelog). The agent works through the same object
model rather than through a separate representation: everything it does is `Insert`, `Update`, `Copy`,
`Replace`, `Move` or `Delete` on nodes the person can also touch (verified, `execute.md`). There is no
agent-only layer.

### File-based architecture

- The `.pen` file is the single source: pages, nodes, components, variables, themes and imports of other
  `.pen` files (verified, `pen-schema.md`, `Document`).
- History is git. "Use Git commits for version history" (verified, docs). The app also offers snapshots
  and versions (pricing page), so there is an app-level history on top of git (assumption about how the
  two relate; the docs do not say).
- Assets referenced by the file (images, shaders, scripts) are files next to it with relative URLs
  (verified, `pen-schema.md`, image fill `url` "relative to the .pen file").
- Comments are deliberately not in the file (verified, `comments` tool: "Comments live on pen.dev, not in
  the .pen file").

### Selection model

- What the person selects is the agent's scope: "Canvas selections appear in the composer as context.
  Select the layers you want the agent to change" (verified,
  [AI agents](https://docs.pencil.dev/core-concepts/ai-agents)).
- Outside agents read the selection through `get_app_state` ("Selected nodes on the active page", verified
  live) and are told to "Start with selected material and existing sources" (verified, `SKILL.md`).
- Selection crosses into the live page: in a running site, the person picks an element with the browser's
  element picker and the agent reads it with `return-element` and `target: "selection"`, then finds it in
  code; a node selected in the design maps to the code component with the same name (verified,
  `code-website.md`).
- Names are links. In the agent's final summary, node names in backticks become links to those nodes in
  the chat when the name is unique, or `[Title](#id)` when it is not (verified, `SKILL.md`). The agent's
  report points at objects, not at prose.

### Contextual properties

A properties panel on the right shows the selected object's properties (verified, "refreshed properties
panel", changelog Oct 8 2026; Better Stack describes a right-side inspector). Code export lives there too:
"Properties > Code" offers HTML with Tailwind or HTML with CSS for the selection (verified,
[design to code](https://docs.pencil.dev/design-and-code/design-to-code)). The property set is the schema:
"If a property is not present in the .pen schema, it's not supported" (verified, `SKILL.md`). The panel,
the agent and the file all use the same property names (assumption that the panel is built from or
aligned to the schema; the names match where seen).

### Spatial composition

- An infinite canvas per page, with screens as top-level frames and only screens, components, major
  containers and browser nodes allowed directly on a page (verified, `SKILL.md`).
- Inside frames, layout is flexbox, not free placement: `layout`, `gap`, `padding`, `fill_container`,
  `fit_content`. Agents are told "Always prefer flexbox layout; only use `layout: "none"` when truly
  necessary" (verified, `SKILL.md`). So the canvas is free at the top level and structured inside.
- `FindEmptySpace` finds room for new work; top-level nodes never overlap; new screens grow right and
  down (verified, `execute.md`, `SKILL.md`). Agents do not move the person's existing work to make room.
- On a research board, position carries meaning: "A trip runs along its route. A comparison circles the
  verdict. A timeline travels left to right" (verified, `whiteboard.md`).

### Command system

- In the app: a command palette (changelog Oct 22 2026), layer search (Oct 29), document tabs (Oct 22).
- For agents: one tool, `execute`, that takes a short JavaScript snippet against a small API (`Insert`,
  `Copy`, `Update`, `Replace`, `Move`, `Delete`, `Generate`, `SetVariables`, `Get`, `Pages`,
  `FindEmptySpace`, `Print`, `TakeScreenshot`, `Export`). A failed call rolls back every change in it, and
  the agent fixes a failed call by patching the snippet with `edits` under the same `editId` rather than
  resending it (verified, `execute.md`). This one transactional command replaces dozens of narrow tools.
- Reads are queries: `Get` with a visitor function walks any subtree and can read and change in one pass,
  for example every text under 12px set to 12px (verified, `execute.md`).
- Verification is part of the command: `Get` returns each node's resolved `bounds` and `problems`
  ("partially clipped", "fully clipped"), and `TakeScreenshot` attaches renders to the response (verified,
  `execute.md`). The agent is told to check each section at the end of the call that built it.

### Agent visibility

Six mechanisms, all verified: cursors for outside agents; `placeholder` frames labelled "Generating";
live rendering of every change in a logical order; "[AI]" prefixed comments; names in the agent's reply
linked to nodes; parallel runs shown as separate versions. The docs I read describe no separate activity
log; what the agent did is visible as the document itself changing (assumption that there is no per-run
log; the docs mention chat history and "Stop generation" only).

### Persistent workspace

The workspace is the file plus the app: pages, tabs, comments, snapshots, chat history ("chats without a
canvas", changelog Nov 25 2026), browser nodes that stay on the canvas as live pages next to the design
(verified, `pen-schema.md` `Browser`, `code-website.md`). An agent resuming work reads the current IDs from
`get_app_state` or `Get` rather than trusting memory (verified, `code-website.md`).

### Components, instances, overrides, variables

- **Component:** any node with `reusable: true`. **Instance:** a `ref` node pointing at it, with no
  children of its own (verified, `guide/components.md`).
- **Overrides:** properties on the `ref` override the root; a `descendants` map keyed by ID path
  overrides anything inside, through any depth of nesting (`instanceId/childId`). A descendant with a
  `type` is replaced outright. Hiding is `enabled: false`; instances cannot delete parts (verified).
- **Slots:** frames marked `slot` with a list of recommended components, filled per instance (verified,
  `guide/design-system.md`).
- **Variants:** a `variants` node declares axes (`size: ["md","lg"]`), each variant declares its values,
  an instance picks with `variant`, and overrides carry across a variant switch by path or by name
  (verified, `execute.md`, shipped Nov 25 2026).
- **Variables:** document-level named values of type color, number, string or boolean, referenced as
  `"$name"` on any property that accepts a variable (verified, `pen-schema.md`). **Themes** are axes
  (`mode: light|dark`, `device: phone`) set on a subtree; a variable can hold a different value per theme
  value, and everything under that subtree resolves accordingly (verified).
- **Imports:** a document can import other `.pen` files by alias, but "You cannot reference components
  across files" (verified, `pen-schema.md`, `guide/components.md`).
- The guidance pushes reuse hard: "When the design has repeated UI, consider building those as reusable
  components first and then instancing them, so edits to the component propagate to every instance";
  "Favor copying existing content and updating the copied content later" (verified, `SKILL.md`).

### Agent-driven transformations

Operations that act on the whole document or a structure rather than one object: copy a screen with
changes to its descendants in one call; switch every instance to another variant; query and fix every
matching node in one visitor; `Generate` to vectorize an image or replace its background; export nodes as
images, PDF or HTML; reflow a fixed design for desktop, tablet and phone (`make-website-responsive`);
build parallel versions with different variation settings (verified, `execute.md`, `SKILL.md`,
changelog).

## The artifact and its interfaces

| Interface | What it is | Verified source |
|---|---|---|
| The `.pen` file | The only state that matters. Pages, nodes, components, variables, themes. In the repo, versioned with git. Not edited by hand. | `pen-schema.md`, [.pen files](https://docs.pencil.dev/core-concepts/pen-files) |
| The app | Canvas, layers, properties, composer, comments, browser, command palette. Desktop and inside IDEs. | [pen.dev](https://pen.dev), changelog |
| The in-app agent | Composer with model choice, selection as context, parallel runs, steering. | [AI agents](https://docs.pencil.dev/core-concepts/ai-agents) |
| MCP | A local server the outside agent talks to over stdio; it reaches the running app over a local socket. Tools: `get_app_state`, `read_skill`, `get_style`, `execute`, `comments`, `save` (can be turned off), `browser` (desktop only), `spawn_agents` (opt-in). | [AI integration](https://docs.pencil.dev/getting-started/ai-integration), live tool list |
| The skill | Instructions the server itself serves through `read_skill`: schema, API, layout rules, style guidance, and task guides. The tool ships its own manual to every agent. | `read_skill` |
| CLI | `@pen.dev/cli`: `pen --in a.pen --out b.pen --prompt "..."` runs an agent headless; `pen interactive` starts an editor without a GUI; export to png, pdf, svg; `PEN_CLI_KEY` for CI. | [CLI](https://docs.pencil.dev/for-developers/pen-cli) |
| Code | Design to code: an agent implements a frame using the project's framework and components. Code to design: an agent recreates components from source. Neither keeps a live link: "A request to recreate a component does not establish a continuously synchronized link." | `guide/code.md`, `code-website.md`, [design to code](https://docs.pencil.dev/design-and-code/design-to-code) |
| Browser nodes | Live pages on the canvas. The running dev server sits next to the design it was built from, and the agent compares the two by section ID. | `code-website.md` |

How design and code stay matched, in pen.dev's own rules (verified, `code-website.md`): variables become
CSS tokens with the same names (`$text-primary` to `--text-primary`); design components become code
components with the same names; each top-level section becomes an element with an `id` from its frame
name, so the same section can be queried on both sides. "Design changed on the canvas: re-read the frame
and port only the difference to code. Change asked in chat: change the code, verify it, and mirror visual
changes in the design." So the match is kept by shared names and by agents following a rule, not by a
binding in the file.

The important structural point: the app, the CLI and the MCP are three clients of one file, and the
agent's API is the file's own schema. There is no separate model for agents.

## How agents work in it

The loop the skill teaches, in order (verified, `SKILL.md`, `execute.md`):

1. Call `get_app_state`: which file, which page, what is selected, how many components.
2. Read the skill and the schema.
3. Read before writing: list components with a visitor, read variables, read the selection.
4. Find empty space; insert the frame with `placeholder: true` first, so the person sees where work will
   land.
5. Build in small `execute` calls, section by section, reusing components and variables, each call
   atomic.
6. At the end of each section's call, read `bounds` and `problems` and take one screenshot of that
   section.
7. Fix by updating the existing objects, never by deleting and rebuilding ("do NOT delete it to make
   changes").
8. Clear `placeholder` as each frame passes.
9. Reply with the names of the frames and components touched, which the chat turns into links.

Two things in this loop matter most for Tract. First, the agent is told the size of its job ("The work is
as big as the question. A yes/no question gets a verdict, the two or three facts that carry it, and the
pages that prove them", `whiteboard.md`). Second, every concrete detail must come from a source opened in
the session and sit next to its source and date: "Never lay out a schedule or price list and fill it with
plausible values"; "Show observations, estimates, and unknowns in three consistent treatments"
(`whiteboard.md`). pen.dev already applies evidence rules to its research boards that look a lot like
Tract's facts rules.

## Principles worth transferring

Each names the pen.dev mechanism and what it maps to in commercial work.

1. **One artifact, every interface a client of it.** pen.dev: the `.pen` file is the state; app, CLI and
   MCP are clients; the agent's API is the schema. Tract has this (`.tract`, ADR 0007; app and MCP the
   only writers). Keep it absolute: anything an agent can do should be a write to the file through the
   same schema the app writes, and anything the person sees should be a rendering of the file.
2. **Components and instances for commercial objects.** pen.dev: `reusable` plus `ref` plus a
   `descendants` override map, so one edit reaches every instance and each instance says only what
   differs. Commercial version: an offer, an audience, a proof block, a pricing table or a reply template
   defined once and placed in many GTMs, posts and pages, with each placement listing only what differs
   ("same offer, this audience, this headline"). Today Tract copies: "Adding one starts blank or copies the
   open one" (ADR 0008) and `Audience` is a plain list inside one offer. The pen.dev rule that a component
   stays the source of its instances, rather than a template copied once, is the part Tract lacks.
3. **Variables and themes for facts and prices.** pen.dev: a `$name` variable referenced from any
   property, with a different value per theme axis (`mode: dark`). Commercial version: a fact or a price is
   a named value (`$offline-mode`, `$price-landlord`) referenced from copy instead of retyped; a theme
   axis is the audience or market (`audience: landlords` gives $295, `audience: pest-pros` gives the pack
   of 40). Change the price once and every page, post and email that cites it changes, and the change shows
   which ones. Tract already detects citations (`ClaimUse.how: "cited" | "matched" | "paraphrased"`,
   `src/core/types.ts`), but copy holds the literal text and a matcher finds it afterwards; references
   would make "matched" and "paraphrased" rare by design.
4. **Selection is scope, for the person and every agent.** pen.dev: the selection appears in the
   composer as context and in `get_app_state` for outside agents; even an element picked in a live page
   is readable by the agent. Tract does this inside the app (`scopeOf`, ProductView), and `open_board` can
   open the board with one block selected, but no MCP tool reads what the person has selected, so Claude
   Code in the terminal cannot say "the card you have open" (verified, `src/mcp/server.ts`: the only
   mention of selection is `open_board` setting one).
5. **Work in progress is marked on the object, and the agent's reply links to objects.** pen.dev:
   `placeholder` frames labelled "Generating" until each passes its checks; cursors; node names in the
   reply become links. Commercial version: a GTM card, an email or a page shows "being written" on itself
   until its checks pass, then clears one by one; Claude's summary names the cards and copy it touched and
   each name opens them. Tract has the cursor and the ghost cards (ProductView, around line 1039), not the
   per-object finished state.
6. **One transactional command with built-in verification.** pen.dev: `execute` takes a small script,
   rolls back entirely on error, and returns `bounds`, `problems` and screenshots in the same response, so
   the agent checks each section where it built it. Commercial version: a Tract run that writes a post,
   a card and a fact change is one transaction that either lands with its checks attached (facts cited,
   words within limits, links loading) or does not land. Tract has 29 narrow tools and a separate
   `get_checks` after the batch (README); the check result arriving with the write is the improvement.
7. **The tool ships its manual.** pen.dev: `read_skill` serves the schema, the API, layout rules, style
   guidance and per-task guides (research, PR review, landing pages) to whatever agent connects. Tract's
   MCP sends server instructions and three prompts. A served guide per commercial task (launch post,
   reply batch, pricing change, competitor teardown), with the evidence rules in each, would make every
   harness do Tract's work the same way.
8. **Live sources sit next to the work.** pen.dev: browser nodes keep the running site or the source
   page beside the design, with "the source and the date observed next to each such value". Commercial
   version: the competitor's pricing page, the published landing page, the thread being replied to, all
   live next to the card that depends on them, each value carrying its source and date.
9. **Agents add, they do not rearrange.** pen.dev: `FindEmptySpace`, never overlap, grow right and down,
   "don't undo changes the user made", fix by updating, not deleting. This answers experience.md's risk
   that agents moving cards break spatial memory: agents place new things in free space and never move a
   person's things.
10. **Parallel versions are first-class.** pen.dev: "Build separate versions" with stated variation
    modes, side by side. Commercial version: three GTMs or three offers for one product, built in
    parallel by agents told how they should differ, compared in Compare. Tract has `fork_gtm` and
    Compare; it does not have "make three that differ by price, by audience, by channel".

## Where the analogy breaks

- **The world changes under the file.** A design is true when it is drawn; it only changes when someone
  edits it. A GTM's facts change when code ships, a competitor's price changes on their site, buyers reply
  overnight. pen.dev's live elements (browser nodes) are references, not inputs: nothing in the `.pen`
  file goes stale on its own. Tract's file holds statements about the world that can become false without
  any edit, which is why Tract needs drift detection (ADR 0003) and pen.dev does not.
- **Outcomes are the point, and they arrive later.** pen.dev's verification is "does it look right now"
  (`bounds`, `problems`, screenshot). Commercial work is judged by what happened after sending: replies,
  sales, the bet's count. There is no screenshot for "did it work"; the check comes days later, from
  outside the file. pen.dev has no concept of a result attached to a frame.
- **Sending is irreversible.** In pen.dev every change can be undone and the worst outcome is a bad
  screen. In Tract an email sent, a post published or a price announced cannot be taken back, and it
  reaches real people. pen.dev's line ("leave sign-in, form submissions, purchases and bookings to the
  user") is the same instinct, but it is a footnote there and the core rule in Tract (ADR 0001). Tract
  needs states pen.dev has no use for: approved, scheduled, sent, answered.
- **Variables do not cover words.** A price or a number substitutes cleanly into copy. A fact like "works
  offline" is rarely quoted word for word; it is restated in each audience's language. References work for
  values; for sentences, a link from the sentence to the fact and a check (Tract's "paraphrased") is still
  needed.
- **Instances of an offer are not identical.** A button instance can be identical in fifty places. An
  offer used in two GTMs is often deliberately different in price, promise and proof. The override map is
  the right structure, but most commercial instances will carry heavy overrides, and the source may be
  closer to a default than to a master.
- **Spatial position means less.** On a design canvas, position is the design. On a GTM board, position
  mostly means nothing for sentences (experience.md's finding). pen.dev's own research boards make
  position mean something on purpose (a route, a timeline). Tract's board should only use position where
  it carries meaning: stages in order, channels by distance from the buyer.
- **Code is a source of facts, not a target.** In pen.dev, design flows to code and back, kept matched by
  shared names. In Tract, code is evidence that facts hold. The connection runs one way, from code to
  facts, and a mismatch means the copy must change, not the code.

## What Tract already took and what it missed

Took (verified in Tract's code and docs):

- The look: light gray canvas, white objects on a soft shadow, small quiet type, pastel tags like
  pen.dev's cursor labels (`design/verdicts/log.md` 2026-12-04, `web/src/styles.css`, `DESIGN.md`).
- The layout: top bar, pages and layers on the left, properties for the selection on the right, a
  floating tool bar (`Panels.tsx` header "The panels around the canvas, after pen.dev"; ProductView "the
  pen.dev layout").
- Pages: GTMs are pages of the product's file, like a design file's pages (ADR 0008).
- Frames: named regions; a card belongs to the frame that holds its corner (ADR 0008).
- One file in the repo, written only by the app and the MCP (ADR 0007).
- Agent cursors and unkept changes shown as ghosts on the board (ProductView).
- Selection as scope for Claude in the app (`scopeOf`).
- A ⌘K command palette (README).

Missed:

- **Components and instances.** No reusable commercial object referenced from many GTMs. Copying a GTM
  copies everything; the copies then drift apart silently. This is the biggest gap, and it is what would
  make 10 to 100 products manageable: change the offer component once.
- **Variables and theme axes.** Facts and prices are stored once (`Claim`, `pricingTiers`) but copy
  repeats them as text and a matcher finds them afterwards. No axis for audience or market that gives a
  value per audience.
- **Structured layout inside frames.** pen.dev is free at the top level and flexbox inside. Tract cards
  are free-placed everywhere, so sentences get positions that mean nothing.
- **One command with checks in its response.** Tract has many narrow tools and checks as a separate
  call.
- **Per-object "being worked on" state.** Tract shows the run and a cursor; pen.dev shows which objects
  are unfinished and clears them one at a time.
- **A served manual.** pen.dev serves its full schema and task guides through `read_skill`; Tract's
  agents learn from server instructions and three prompts.
- **Selection over MCP.** pen.dev's `get_app_state` gives outside agents the person's selection; Tract's
  outside agents can set a selection through `open_board` but cannot read one (verified, `src/mcp/server.ts`).
- **Live pages on the board.** Tract's cards carry screenshots for pages (`ArchNode.image`), not live
  pages beside the cards that depend on them.
- **Parallel versions by stated difference.** `fork_gtm` makes one copy; there is no "three versions
  that differ by price".
- **Comments as a channel to agents.** pen.dev's threads on nodes, with "[AI]" replies and agents told
  to open a thread only for a decision they cannot make, fit Tract's "agents propose, people decide" well
  and could replace part of the Claude tab's conversation.

## Questions

For the founder:

1. Should an offer, an audience and a proof block become reusable objects that GTMs reference, with
   overrides, instead of copies? It changes the `.tract` data shape (pages stop being independent).
2. Should copy reference facts and prices by name (`{price-landlord}`), so a price change updates every
   piece of copy that cites it and lists which ones? That makes approved copy change without an edit,
   which collides with "any edit after takes the approval back" (`Asset.approved`). Does a change to a
   referenced value take the approval back too?
3. Is audience (or market) the axis that plays the role of pen.dev's theme: one GTM, values per audience?
4. Should outside agents see the person's current selection in the app, as pen.dev's `get_app_state`
   does?

Open for the next explorations:

- Could Tract's 29 tools collapse into one transactional write that returns checks, plus reads, the way
  `execute` replaced pen.dev's narrow tools? What would a person lose in tool approvals, since a script is
  harder to approve than `suggest_asset`?
- Is the `.pen` file really encrypted now? The live MCP instructions say so and the docs say JSON. If
  pen.dev moved its file out of reach of plain tools, Tract's "the file is readable in a diff" (ADRs 0003,
  0007) is a deliberate difference worth keeping.
- What does a component look like for words rather than shapes? A test: model one offer used in two
  GTMs, and see how much of each instance is override.
