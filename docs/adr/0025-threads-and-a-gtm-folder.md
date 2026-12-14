# Threads see each other, the GTM becomes a folder, and the canvas draws it

Builds on 0024. Supersedes 0007's "one file per product" once step 2 lands; until then 0007 stands.

Jacob runs Tract from many agent threads at once (T3 Code, Claude Code, Codex), each in its own
worktree. People data was already shared through one store host (0011). The threads were blind to
each other, though:
- A run didn't know its thread.
- Two Claude Code threads' writes fell into the same run, and their show_working lines shared one row.
- Nothing stopped two threads working the same branch.
- The whole GTM is one YAML file (RodentRadar's is 1,015 lines) that parallel worktrees edit at once.

He wants it to feel like Obsidian, with the visual side of pen.dev: plain files are the truth, any agent
or editor works on them, and the picture is a view over them.

Decided 2026-12-14:

1. **Every run carries its thread and its branch.** The thread is read from the environment the
   harness gives `tract mcp` (`T3CODE_THREAD_ID`, else `CLAUDE_CODE_SESSION_ID`). A thread starts with
   `get_in_flight`: every branch and which thread is on it. `begin_run` names its branch, and while that
   run is open (not ended, a write in the last two hours) no other thread can begin a run on that
   branch. `end_run` lets go. Two threads of one agent never share a run. *Landed.*
2. **The GTM becomes a folder.** `.tract/main.md` and `.tract/branches/<branch>.md`: frontmatter for
   the prediction and the pipeline (where to find people, who qualifies, the first touch, the
   follow-up, what an ask does, which checks count), then the notes and decisions in prose, linked to
   each other. Git shows each branch's history on its own, and parallel threads stop colliding. Any
   agent reads it with plain file tools, and Obsidian could open it. People stay out of git (0011): a
   link to a person resolves into the local store. `src/truth/files.ts` stays the only reader and
   writer. *Waits on a week of RodentRadar use, which says what a branch note holds.*
3. **The canvas draws the folder.** Main in the middle, each branch a lane of its pipeline's stages,
   people as dots at their stage, results against the prediction, and each open run a cursor on its
   lane that opens its thread. Editing in the canvas writes the note, and an agent writing the note
   redraws the canvas. It reuses the board's live machinery (0024 froze its content, not its engine).
   *After step 2.*

Why: coherence across threads comes from a shared record that every thread reads first and writes
back to. That's what Obsidian gets right. A picture drawn from that record can't drift from it, and
that's what pen.dev gets right.

The cost: step 2 reverses 0007 and needs a one-time move of every product's file. Until step 3 the
board still keys show_working by agent name, so two Claude Code threads share one line there.
