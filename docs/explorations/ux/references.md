# UX exploration: references

One of six parallel explorers in the agent-native UX exploration. This one studies how shipped products
handle the mechanisms Tract needs: selection, inspection, depth, comparison, identity across views,
agent work on shared objects, review and reversal, continuous behaviors, time, and craft. It builds
nothing. It reads [experience.md](../experience.md) (whose eight lookups are not repeated here: Linear
agent sessions, Cursor's agents sidebar, Figma branching, Patchwork, Attio Ask, Clay, Superhuman,
Replit/Basecamp/21st approvals) and [design/verdicts/log.md](../../../design/verdicts/log.md).

Each claim is marked **verified** (with the Mobbin screen or page it came from) or **assumption**
(from general knowledge of the product, not checked in this pass).

## How references were chosen

Fifteen lookups: nine Mobbin screen searches, five web searches, one 21st.dev search. The rule was to
look at a screen or a doc page, not to describe a product from memory. Products were picked where a
person and a program (an agent, a collaborator, a pipeline) change the same persistent object, because
that is Tract's situation: an agent edits the `.tract` file while the person watches the board.

Two searches came back thin and are reported as such: Mobbin's v0 and Lovable screens are home pages
with a prompt box, not the editing workspace, so nothing about their version or preview mechanics is
verified here. Cursor's per-change review is documented mostly in forum threads that contradict each
other across versions.

The verdicts log sets the filter: pen.dev look accepted (light gray canvas, white objects, small quiet
type, colour only as a small tag or dot); rejected are sparkle icons on every AI action, metric tiles
with no meaning, graph and git words on screen, generic pills, and made-up objects.

## By mechanism

### Selection and multi-selection

**Figma, multi-editing across instances** (verified,
[Mobbin](https://mobbin.com/screens/aba958d2-6533-4def-98b5-ca403914292e)). Two matching layers in two
variants are selected; the right panel header says "2 selected" and shows one set of properties; both
layers are highlighted in the layers list; a small floating bar at the bottom of the canvas reads
"Multi-editing" with a close button. One edit in the panel applies to both.
- Why it works: the count is stated in words, the panel stays the same panel, and the mode is named
  once in a place that does not cover the work, with an obvious way out.
- Tract takes: selecting several cards (all launch posts, all facts in one area) shows one inspector
  with shared fields, a plain count ("4 cards"), and the agent's scope becomes those four cards. The
  existing selection bar should name the count and offer the one thing that applies to all.
- Reject: Figma's mixed-value field states are dense and assume expert users; for sentences (copy,
  facts) a shared field rarely exists, so multi-select should lead to actions (approve all, ask Claude
  about these) rather than field editing.

**Linear, list and board over the same issues** (verified,
[Mobbin display options](https://mobbin.com/screens/815793b1-5c75-43ac-94c7-93380781e337)). A display
popover switches List and Board, grouping, ordering, which properties show, with "Set default for
everyone". Selection and keyboard work the same in both.
- Tract takes: the board and a table are two layouts of the same cards, chosen in one popover, not two
  features. At 10 or 100 products the table is the layout that scales (experience.md reaches the same
  conclusion).
- Reject: "Set default for everyone" before there is a team.

### Inspection

**Figma, the right panel follows selection** (verified, same screen as above and
[component configuration](https://mobbin.com/screens/d0a486f5-0525-4c2b-bfc4-0b73079efbae)). Nothing
selected shows the page; one object shows its properties in fixed sections (Position, Layout,
Appearance, Typography, Fill); a component shows its description and a documentation link in a small
popover anchored to the panel.
- Why it works: the panel never asks where to look. Sections have the same order every time, so the eye
  learns positions.
- Tract takes: one inspector whose sections are fixed per shape (for a copy card: the text, its checks,
  the facts it cites, its history). Same order on every card of that shape.
- Reject: tabs inside the inspector for things that belong in sections (Tract's Card, Claude, Activity
  tabs split one object's story into three places).

**Linear, issue page with properties on the right** (verified,
[Mobbin](https://mobbin.com/screens/62c94bcd-0559-4356-9d0e-bce71c021d88)). Title and description in the
main column, Activity below, a narrow column of properties (status, priority, assignee, labels,
project) each editable in place with one click. Empty properties read as actions ("Set priority",
"Add label") rather than blanks.
- Tract takes: empty fields phrased as the next action ("Link a fact", "Add a stop rule"), which also
  turns `get_checks` reds into visible prompts on the object.

### Depth (peek and expand)

**Linear, position and step-through** (verified,
[Mobbin](https://mobbin.com/screens/62c94bcd-0559-4356-9d0e-bce71c021d88)). An opened issue shows "2 / 5"
with up and down arrows in the top bar: you go to the next item in the list you came from without going
back. **Linear inbox** (verified,
[Mobbin](https://mobbin.com/screens/8337813e-f0dd-4415-8a29-87c114b0442b)) is the same idea as a split:
list on the left, the open item on the right, the list stays.
- Why it works: depth never costs you your place. The list is the context; the detail is a lens on one
  row of it.
- Tract takes: opening anything from the Inbox or a check shows "3 of 7" and J/K to move. Review of an
  agent run becomes stepping through its changed cards in order.
- Reject: full-page navigation for an item that is one of a set.

**Fireflies and Granola, a sentence that opens its source** (verified, Fireflies
[Mobbin](https://mobbin.com/screens/ccb7d88b-8d82-4d08-9575-d56853c99596); Granola
[help docs](https://docs.granola.ai/help-center/taking-notes/ai-enhanced-notes.md),
[blog](https://granola.ai/blog/ai-meeting-notes-human-in-loop)). Fireflies puts a timestamp link
("01:05") at the end of each note line that jumps the transcript beside it. Granola shows AI-added text
in gray and your own in black, and a magnifying glass beside a line shows where in the transcript it came
from; shared viewers get the hover context but not the full transcript.
- Why it works: depth is one hover away and lives at the level of the sentence, which is where trust is
  decided. The gray and black split answers "who wrote this" without a label.
- Tract takes: every claim in copy shows its fact on hover, and the fact shows its file and line. Text
  the agent wrote and nobody has touched is set in a lighter gray until the person edits or approves it.
  This is the strongest single mechanism for "facts tied to code".
- Reject: Granola hides the source behind a second click in shared notes; Tract's public pages could
  show the citation openly as proof.

### Comparison

**GitHub, files changed with a viewed checkbox** (verified,
[Mobbin](https://mobbin.com/screens/72783a50-4cc2-4e3d-83f9-048f9a2455cf)). Each file is a collapsible
block with its line count bar, a "Viewed" checkbox, and a comment button; the header reads "0 / 2 files
viewed"; a file tree on the left filters. The final decision ("Review changes") is one button that
covers the whole set.
- Why it works: progress through a review is tracked per item, and the decision is taken once, after
  looking.
- Tract takes: a run's changes as a list of cards with "seen" state and a count, then one decision for
  the run. Per-card keep or undo remains available.

**Devin and Mintlify, side by side with the conversation** (verified, Devin
[Mobbin](https://mobbin.com/screens/e48cb198-fd26-4a92-b17a-a988aa5cbef8), Mintlify
[Mobbin](https://mobbin.com/screens/75a194a1-ad5f-44e0-b8eb-6f78bd5598ee)). Devin shows a split diff
with "Mark as viewed" per file and unchanged lines folded ("5 lines", "All 129 lines"). Mintlify puts
the agent conversation on the left, a "1 file change +213" summary at the end of the agent's reply, and
the side-by-side diff on the right with "Back to editing" and Publish in the top bar.
- Tract takes: folding the unchanged parts. A copy card that changed one sentence shows that sentence
  before and after, with the rest folded.
- Reject: line-level code diffs for prose. For a sentence, show old and new as two sentences with the
  changed words marked, not red and green blocks.

**Tailscale, preview changes before save** (verified,
[Mobbin](https://mobbin.com/screens/0d8b7660-ba8c-4c0d-beb6-4075cc812fa0)). The policy file editor has
tabs "Edit file", "Preview changes", "Preview rules", and Save or Discard. The file is the source; the
preview is a second reading of it.
- Tract takes: the `.tract` file and the board are two readings of one source, like Tailscale's file and
  rules preview. A person who edits the file by hand should see the board version of their diff.

### Identity across views

**Hex, named outputs carried between cells and views** (verified,
[Mobbin](https://mobbin.com/screens/e1a05a81-38e2-407a-92df-a52dab44e4cc),
[Mobbin](https://mobbin.com/screens/f631b5b1-a826-43bf-893e-55202d08756b)). A cell's output gets a
visible name ("penguin_data", "dataframe") shown as a small tag under the cell; later cells refer to it
by that name. The top bar switches Notebook and App builder over the same cells, and a Graph button
shows how cells depend on each other.
- Why it works: an object keeps one name and one tag style everywhere it appears, so identity is
  recognizable without color coding.
- Tract takes: every fact and card keeps one short name that appears identically on the board, in the
  inspector, in diffs, in the CLI and in MCP results. Where copy cites a fact, the citation is that name.
- Reject: the Graph view as a primary surface; dependency graphs read as engineering (the verdicts
  rejected graph words on screen).

**Figma, same layer highlighted in canvas and layers list** (verified, multi-edit screen above).
Selection in one view is selection in all views. **Assumption:** Linear does the same between list,
board and peek, and keeps the selection when switching layouts.
- Tract takes: selecting a card selects its row in the left panel, its entry in History, its line in the
  file view. One selection, shown everywhere at once.

### Agents in place

**tldraw agent starter kit** (verified, [tldraw.dev/starter-kits/agent](https://tldraw.dev/starter-kits/agent),
[tldraw.dev/docs/ai](https://tldraw.dev/docs/ai)). The agent reads the canvas as a screenshot of its
view plus a simplified list of the shapes in it and summaries of what lies outside; it writes through
typed actions that are validated and repaired before they apply (duplicate ids, missing shapes, bad
coordinates). The person keeps editing, and their edits go back to the agent. A third-party write-up
describes a planning mode that only reads and a review mode with most editing tools removed
(assumption: not confirmed in official docs).
- Why it works: the agent's work lands as real shapes on the shared canvas, not as an attachment in a
  chat. Validation sits between the model and the document.
- Tract takes: Tract already does this through MCP. What to add is the visible part: cards an agent is
  creating or editing appear in place with a faint working state, and modes (read only, propose, edit)
  are a property of the run that the person can see.
- Reject: the agent's cursor as theater. Showing an animated cursor moving between cards is fun once and
  noise after.

**Cursor cloud agent, work summary at the end of the reply** (verified,
[Mobbin](https://mobbin.com/screens/d744068a-1835-4c35-afa2-e560ccbe565d)). The agent's reply ends with
what it verified (a table of services and a test list with results), "Worked for 37s", a "3 Files
Changed" list with line counts, then two buttons: Review and Start new agent. The diff view on the right
has Diff, Review and Commits tabs and a "Squash and merge" button.
- Tract takes: a run ends with what changed (cards, with counts), what was checked (`get_checks`
  results), and one Review action. Duration is cheap context worth showing.
- Reject: chat as the place the summary lives. In Tract the summary belongs on the run in the timeline
  and on the changed cards.

**21st.dev plan components** (verified,
[Plan](https://21st.dev/@aadixc0de/components/plan),
[AI Task List](https://21st.dev/@educalvolpz/components/ai-task-list)). The plan streams in, waits with
Approve, Reject and Edit, then runs one step at a time with "Step 5 of 6" and the file under the
current step. The task list shows states in plain words at the right edge ("in progress", "blocked on
tests").
- Tract takes: plain status words at the right edge of a row instead of colored pills.
- Reject: approving a plan before the work for GTM tasks. The person can judge copy, not a plan to write
  copy. Approval belongs after the draft exists (Tract's current model is right).

### Review and reversal

**Claude Code checkpoints** (verified,
[code.claude.com/docs/en/checkpointing](https://code.claude.com/docs/en/checkpointing)). Esc twice on an
empty prompt, or `/rewind`, opens a list of points in the session. Choosing one offers three restores:
code and conversation, conversation only, or code only. Limits are stated: edits made through shell
commands and by background subagents are not tracked.
- Why it works: one gesture, one list, and the choice of what to restore is explicit. The limits are
  documented, so the person knows when to reach for git instead.
- Tract takes: one way back, with a scope choice (this card, this run, everything since this point),
  replacing the six undo paths experience.md counts. State the limit in the same place (what was sent
  cannot be unsent).

**Cursor Keep and Undo** (verified from forum reports, conflicting:
[per-change controls missing](https://forum.cursor.com/t/per-change-keep-undo-buttons-missing-after-agent-edits-only-undo-all-available/158983),
[3.5.17 removed Keep/Undo](https://forum.cursor.com/t/cursor-3-5-17-removed-keep-undo-and-applies-agent-changes-directly/161325),
[bring back inline diff review](https://forum.cursor.com/t/bring-back-per-change-apply-inline-diff-review-you-re-throwing-away-your-best-ux-advantage/160856),
["Approve All Files" needs confirmation + undo](https://forum.cursor.com/t/approve-all-files-needs-confirmation-undo/166491)).
Per-change and per-file Keep or Undo existed in the editor; the agents window offered file-level discard
only; Keep All and Undo All were removed when auto-approve arrived; users complain when review state is
lost on restart or branch switch.
- Why it matters: the loudest complaints are about review controls that move or vanish. People build
  trust on a review gesture and notice when it changes.
- Tract takes: review state is stored in the file or the database, never in the session. Keep and Undo
  sit in the same place on every card in every version of the app.
- Reject: applying agent changes and offering review afterwards as the only mode for anything that
  leaves. Inside the board, applied-then-reviewable is fine; for anything sent, the gate stays before.

**Linear undo toast** (verified,
[Mobbin](https://mobbin.com/screens/14cbb61d-2120-46fa-b29c-b7678e4b85cc)). Deleting a notification
shows "Notification deleted · Undo" in the corner. No confirm dialog.
- Tract takes: every reversible action is immediate with an undo toast. Confirm dialogs only for sends.

**Linear snooze with typed time** (verified,
[Mobbin](https://mobbin.com/screens/17c8ce50-57d6-4a36-aeba-700bcb563fc6)). Snooze opens a menu with
presets and their real dates ("Tomorrow · Thu, 9 Apr, 9:00 AM") and a field that accepts "4 pm, 2 days,
in 5 weeks".
- Tract takes: "not now" as a first-class answer in the Inbox, with the resolved date shown.

### Continuous behaviors

**Figma autosave grouping** (verified,
[Mobbin](https://mobbin.com/screens/e024e911-7e57-48af-904e-61283e8d63fc)). Version history lists named
versions with author and time, and collapses unnamed saves into "3 autosave versions" rows that expand.
Each row has a menu: Name this version, Restore this version, Duplicate, Copy link. Restores appear as
their own rows ("Restored version").
- Why it works: the system saves continuously and the person names the moments that matter. Restoring
  is itself recorded, so nothing is lost by going back.
- Tract takes: continuous saving of every write, folded into runs and named points; a restore is a new
  entry, not a deletion. "Copy link" to a version is a share surface: a link to how the GTM looked on
  launch day.

**Hex, running state and run mode** (verified, Hex screens above; the status bar shows "Run mode: Auto"
and a running indicator). **Assumption:** Hex re-runs downstream cells when an upstream one changes.
- Tract takes: checks run continuously as cards change, and their state shows on the card, not in a
  separate sheet you open.

### Time

**Monarch, event lanes under a chart** (verified,
[Mobbin](https://mobbin.com/screens/aa6484c3-651b-499a-8713-7be4e3f3e7ac)). A forecast line chart with
small icons on vertical rules where events happen; below it an Events tab shows one lane per event
(Career break, Retirement, Social Security) as bars across the same year axis.
- Why it works: the chart and the lanes share one time axis, so cause and effect line up vertically.
- Tract takes: the numbers strip and the run timeline share one time axis. A launch post, a price change
  or an agent run sits directly under the metric it may have moved.

**Mixpanel annotations panel** (verified,
[Mobbin](https://mobbin.com/screens/944ddae2-0103-4f1f-86d9-bf59e51de5a2)). Annotations are a tab beside
Query and Chart, with date, time, text and tags; they filter by tag.
**Grafana annotations** (verified,
[Graphite annotations](https://grafana.com/docs/grafana/latest/datasources/graphite/annotations/),
[Vercel data source](https://grafana.com/docs/plugins/grafana-vercel-datasource/latest/annotations/)).
Deploys come in as point markers from the data source; an event with an end time draws as a shaded
region; each query can have its own color.
- Tract takes: annotations should mostly come from Tract's own record (a send, a merge, a run), not be
  typed by hand. A bet with a start and a stop rule is a region; a send is a point.
- Reject: Mixpanel's manual annotation form as the main input. Nobody keeps it up.

**Figma version history** (above) and **Claude Code rewind** (above) are the two models for the past:
a list of named points you can act on in place.

### Craft

**Linear and Figma at density** (verified from the screens above). 13px body text, gray secondary
lines, one accent used sparingly, icons at 16px without colored backgrounds, properties as plain text
rows, counts written as numbers in text ("2 / 5", "0 / 2 files viewed", "4 of 7 completed").
- Tract takes: counts in text, not in badges. Status as a small dot plus a word. This matches the pen.dev
  verdict.

**Anti-examples in the same results** (verified): Apollo's "Ask anything about this meeting" bar in a
purple gradient with a sparkle icon ([Mobbin](https://mobbin.com/screens/0bd8f698-1b0b-4f0d-8883-a2cd23839360));
Otter's three suggested questions each with a sparkle
([Mobbin](https://mobbin.com/screens/02d79dd3-cf86-4423-b0b5-28e9b3c4be3d)); Zoom's "AI-generated content
may be inaccurate or misleading. Always check for accuracy." under every summary
([Mobbin](https://mobbin.com/screens/22f5c268-8140-4acb-a648-3342d5a0747c)); Lovable's gradient home with
a centered prompt box ([Mobbin](https://mobbin.com/screens/3253bd66-7ca3-498d-9c9b-f781152b374d)); a
dark animated agent pipeline with glowing nodes on 21st.dev
([AI Agent Pipeline](https://21st.dev/@monolythdev/components/ai-agent-pipeline)).

## Principles extracted

1. **One selection, shown in every view.** Selecting an object highlights it on the canvas, in the list,
   in the file and in history at once (Figma, Linear).
2. **Depth keeps your place.** Opening an item shows its position in the set and lets you step to the
   next with a key (Linear "2 / 5").
3. **Trust is decided at the sentence.** Each claim opens its source on hover; agent text looks different
   until a person touches it (Granola, Fireflies).
4. **Agent work lands as real objects, in place.** Not as a chat attachment (tldraw kit, Cursor's change
   list).
5. **A review has progress and one final decision.** Per-item seen state, a count, then one decision for
   the set (GitHub, Devin).
6. **Fold what did not change.** Show the changed sentence, fold the rest (Devin, GitHub).
7. **One way back, with an explicit scope.** And the limits stated where you go back (Claude Code
   rewind).
8. **Save continuously, name the moments that matter.** Restores are new entries (Figma version
   history).
9. **Shared time axis.** Work and its results line up on one axis (Monarch, Grafana).
10. **Immediate actions with undo, confirm only for what leaves.** (Linear toast.)
11. **Empty fields read as the next action.** (Linear "Set priority".)
12. **Review controls never move.** (Cursor forum complaints.)

## Anti-patterns seen

- **AI marked by decoration instead of by provenance.** Sparkle icons, gradient bars, "Ask anything"
  chips (Apollo, Otter). Granola marks AI text by a quieter gray, which carries information.
- **Blanket disclaimers.** Zoom's "may be inaccurate" line under every summary shifts the work to the
  reader without saying which sentence to check. Citations per sentence replace it.
- **The prompt box as the front door.** Lovable and v0 open on an empty prompt. Tract should open on
  the work that waits.
- **Review controls that change between versions or vanish on restart** (Cursor forum threads).
- **Code diffs for prose.** Red and green line blocks for a changed sentence.
- **Approving a plan instead of the result** for creative work (21st plan components applied to copy).
- **Animated pipelines and agent cursors as status.** Fun once, then noise; status belongs on the object.
- **Manual annotation forms** (Mixpanel) as the only way to mark events; they go stale.

## Questions

1. Should agent-written, untouched text be visually lighter (Granola's gray), and does that conflict with
   the pen.dev look's single text color? Needs a rendered test and a verdict.
2. Is the table a layout of the board (Linear's popover) or a separate view at portfolio scale? The
   principle says layout; the 100-product case may need its own.
3. What is the review unit for an agent run: per card (Cursor per file) or per run with per-card
   override (GitHub)? The references favor the second.
4. Which events go on the shared time axis automatically: sends, merges, runs, price changes? Too many
   and the axis turns into noise.
5. Should a version link ("how the GTM looked on launch day") be public? It is a share surface, and it
   exposes the bet.
6. Not verified in this pass: v0 and Lovable's version and preview mechanics, Framer and Rive, Zed,
   Notion AI, Observable, Perplexity's citation UI. Worth a second lookup round if principles 3 or 4 are
   contested.
