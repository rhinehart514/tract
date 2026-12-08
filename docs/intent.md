# What Tract is for

Tract keeps your product and how you sell it saying the same thing. It holds what you're going for with each
product next to its code, and keeps the code, the copy, the bet and the numbers coherent with it. Claude thinks
with you on the board: it groups your notes, finds openings, flags conflicts and does the work when you say go.

This is the one statement of what Tract is. README, package, server and plugin descriptions say the same
sentence, and `get_openings` flags any of them that drifts from the promise in `tract.tract`. The board's five
sections are the product's sections; the nine in [product-map.md](./product-map.md) and everything in
[explorations](./explorations) are history: ground that was explored, not what Tract is.

Read this before proposing what Tract should do next. Anything that can't say which part of this it serves
gets cut or folded in.

## Intent lives anywhere and changes all the time

Intent isn't one document. It sits at every level, from the studio down to a single commit, and each piece
exists because of the one above it. It changes at every level, every day. Coherence doesn't mean it stays
still. It means every piece still traces up to something you currently want, and nothing contradicts it.

```mermaid
flowchart TD
    S["Studio: one product to $10k MRR by summer"] --> P1["Tract: solo devs see results from their GTM"]
    S --> P2["Strelva (paused)"]
    P1 --> B["Bet: 3 products with results by Feb 1"]
    B --> I1["Install in one line"]
    B --> I2["List on Codex and Cursor directories"]
    I1 --> W1["PR: tract start reads the repo"]
    I2 --> W2["Listing draft"]
    X["Team invites: 3 commits"]:::orphan
    classDef orphan stroke-dasharray: 4 4,color:#6b6f76
```

Work that traces to nothing is the "don't build this" signal. Changing an intent shows everything below it
that now points the wrong way.

## Scratch, then idea, then real

The board is for thinking, mess included. Nothing has to be right to go on it.

```mermaid
flowchart LR
    N["Note (scratch)"] -->|"something backs it: a quote, a fact, other notes"| I["Idea (dashed)"]
    I -->|"it ships, or Tract can read it"| R["Real (solid)"]
    C(("Claude")) -.->|groups, comments| N
    C -.->|"finds the evidence, drafts the work"| I
    Y(("You")) -->|"say go"| R
```

- A note goes anywhere. Where it sits says what it's about; a note you can't place yet goes in Loose.
- Claude moves things right when there's evidence. Only you make something real that leaves the machine
  (adr 0001).
- In code these are the board's existing `note` kind and its `idea`, `building`, `live` statuses.

## One board, several layouts

Same five sections (Market, Product, Presence, Distribution, Growth), same objects, more than one way to
look at them. A layout is a view, never a copy.

| Layout | For | Shape |
|---|---|---|
| Map | Thinking in space | Sections as soft regions, a bento (adr 0022). Notes and widgets anywhere |
| Flow | Seeing how it connects | Sections as columns left to right, linked cards level, like a mermaid flowchart |
| Tree | Seeing why | Intent at the top, work at the bottom; orphans off to the side |
| List | Getting through it | Every open item in one ranked list, with its one action |

Two modes sit across every layout:

- **Think** quiets numbers and status, brings notes, ideas and Claude's comments forward, and puts the note
  tool first.
- **Run** shows numbers, pace, what's live and what waits on you.

## What Claude brings, in this order

1. **Openings.** Something people asked for that you already have and haven't said. Free growth, so it
   comes first and gets the solid button.
2. **Conflicts.** Two things that disagree: copy against code, the promise against what buyers say, the bet
   against the numbers. Drawn as a red line between them, with the disagreement written on it.
3. **Drift.** Work that serves no current intent. "Park it" or "make it an intent".

Openings come from crossing Tract's own data (your code, your market, your copy, your numbers), which a
generic marketing agent can't see. Ideas that only need a web search stay out, on purpose.

How it feels intelligent:

- **It infers intent from what you do.** It reads commits and coding sessions and asks: new intent, or a
  detour? You never fill in a form.
- **It notices before you ask.** When a commit lands, a signal arrives or a number moves, it shows up
  where you are: the start of a coding session, the commit, the morning note.
- **It brings the fix, not only the problem.** Usually two options with what each one changes, and one tap.
- **It remembers why.** Every change of intent keeps its reason, so old reasons come back when new
  evidence contradicts them.
- **You see it work.** Its cursor is on the board, saying what it's doing, the way an agent works in a
  pen.dev file.

## Claude's capabilities

What exists today, and what this direction adds. Nothing here lets an agent approve, confirm, commit or
send (adr 0001); the test on tool names still holds.

| Capability | Today | Adds |
|---|---|---|
| Think on the board | `propose_architecture` (cards, links, notes) | Leave a note anywhere or in Loose; comment in the margin on any card, region or link |
| Shape ideas | none | Group notes into one idea that cites the notes and evidence behind it |
| Draw meaning | Link labels | Typed lines: because, evidence, conflict, opening |
| Arrange | `arrange_board`: move any card, add, move or resize frames; layout commands in the ask box | Tidy a region by rule from Claude, and a picture of it to judge by |
| Show itself | "Claude is working" | Its cursor and a short line on what it's doing, where it's doing it |
| Notice | `get_coherence_alerts`, `get_checks` | Openings and drift next to conflicts, ranked, each with its fix |
| Read your work | `get_shipped` | Commits and coding sessions read as intent: "you seem to be building X" |
| Ask you | Agent requests | A question pinned on the board; your answer comes back as a note |
| Remember | Activity, the bet log | Why each intent changed, readable when new evidence arrives |
| See the board | `get_architecture` | A picture of a region, so it can judge layout like a person |
| Arrive with context | none | The product's live intent and top openings handed to every coding session at its start |
| Do the work | `suggest_asset`, `propose_code_change`, `write_brief` | Unchanged: drafts and proposals that wait on your yes |

## What's built

Landed in #50 (stacked on #48):

- Notes anywhere, Claude's margin comments with one act, and grouping notes into an idea (`comment_on_board`,
  `group_notes`; Make one idea on a selection).
- Lines that mean something (`draw_line`): conflicts, openings, backs, because. A meaning line between two
  cards already linked goes the other way round.
- The raw material for openings, conflicts and drift (`get_openings`: unsaid facts, recent asks, loose notes,
  the last 14 days of commits). Claude judges; Think with me (⌘K) runs the pass in that order.
- Claude's cursor (`show_working`), its unkept cards and lines faded until kept.
- Map, Flow, Tree and List; Think and Run.
- Context at session start: `tract context`, run by the plugin's SessionStart hook.
- The product against how it's described: `get_openings` reads every place the repo says what the product is
  (README opening, package, server and plugin descriptions, `docs/intent.md`), scores each against the promise,
  and `tract context` names the ones that say something else. Word overlap, so Claude judges the rest.
- The Claude tab as one thread with Claude's work and its board changes (Undo inline), and layout by prompt: commands in the ask box, `arrange_board` for Claude.

Not built yet:

- A question Claude pins on the board that your answer turns into a note.
- Reading back why an intent changed when new evidence arrives (the history keeps the why; nothing raises it).
- A picture of a region for Claude to judge layout.
- Comments on a region or a line (only on cards today).
- Deciding whether a fact is already said by meaning, not word overlap.

## Open questions

- How hard Claude pushes: continuously on the board, or a few ranked each morning plus live while you watch.
- Whether the studio is one map with products as regions, or one board per product with the studio as the
  zoomed-out view.
- "Intent" is the word in code; the UI says "what you're going for" until something plainer wins.
