# A workspace people and agents share

Status: built, 2026-12-29. Not yet used with a real agent, or with a real outside server. Asked for by Jacob: "Rebuild the application experience around the adaptive workspace
described in PRODUCT.md." Extends 0035 (one screen) and 0036 (look and say); replaces neither.

Why: Tract could hold a goal, ideas, evidence, runs, loops and results, and showed them one list at a time. Working on
one of them meant leaving the others. An agent could file into it and couldn't arrange it.

## Decided

1. **A workspace is a thing like any other**: `acme/workspace/pricing`, read with `look`, changed with `say`. So every
   client and agent has it at once: the app, the CLI, MCP, the API.
2. **It's made of surfaces, and a surface is data**: which of ten kinds it is, what it's of (addresses, or a live
   query), and what's only true of it (a comparison's cells, a model's formulas, where a card was put). It never keeps
   a copy of an idea, a run or a result. Changing the thing changes it everywhere.
3. **Changes are small, and are the same for a person dragging and an agent building.** `arrange` takes ops; a patch
   touches only what it names, so two at once both land. Each change is kept with who made it and what undoes it.
   Undo puts back your own last change and leaves everyone else's.
4. **None of it waits for a yes.** Arranging reaches nobody. What reaches somebody, spends, or turns something on is
   still its own act with its own yes (0001, 0028).
5. **How it stands is stored** (`env_workspaces`), unlike 0036's packs and goals: dragging says hundreds of things.
6. **One request follows a whole workspace**: looking at it reads every surface's things, as that reader may see them.
7. **Nine things to do to anything**: explore, compare, fork, simulate, execute, monitor, verify, reuse, transform.
   The ones a computer can do alone happen at once. The ones that take judgement are handed to an agent with the
   words, what was pointed at, and the workspace to put it in.
8. **An agent can build a surface that Tract doesn't have** (`made`): one page, alone in a locked frame with no network,
   talking to Tract through the MCP Apps bridge. It can read what it declares and keep its own state. It can ask for an
   act, and a person presses the button, outside the frame.
9. **A model's formula is read by Tract, never run as code.** The same runs give the same answer to a person and an agent.
10. **A capability is found, connected and used without a release of Tract**: an MCP server, an API, a program, a skill.
    Connecting one is a signed yes over exactly what it may do and where. Reading with it needs nothing more; doing
    anything else with it waits for a yes each time, unless a person allowed it ahead.
11. **Every business has a workspace before anyone makes one.** The home and the map stay, as places in it.
12. **What's said plainly is done, not handed over.** "What if we charged 60", "delete the plan", "stop the note": the
    input does these itself, at once, with Undo (`web/src/work/here.ts`). An agent gets what takes judgement.
13. **A page an agent wrote reads no more than its writer can.** It runs in front of a person who may see more, and it
    keeps things where the writer reads them, so whoever sets its page or its reads must be able to read all of it.
    A yes given ahead ends when what it was for is connected again. A plan names everything an agent is pointed at.

## Limits

- What's in a workspace is on this computer. Two people on two computers don't share one yet.
- What moves by the clock (`day`, `week`) moves only while Tract is open.
- Undo works on workspaces. A yes, a post and a payment don't go back.
