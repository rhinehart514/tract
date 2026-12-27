# What Tract is for

**Tract makes products continuously more discoverable as they evolve.** Not as a separate SEO, GEO or AEO
tool, but as a native capability of the agent environment. Agents discover how buyers look and what the market
knows, diagnose it against what the product actually does, build the improvement, then verify and learn, and
what worked carries to the next product. Launching your 100th product is disproportionately easier than
launching your first. This is the direction of the entire product:
[adr 0033](adr/0033-more-discoverable-as-they-evolve.md).

**Tract is where you work out what your product should become, and every agent you run builds and sells that
same product.** The person says where it's going and agrees one line: what the product is today and what it's
becoming. Agents think it through with them, start every job from that line, build and sell different versions
of it as branches, and bring back what real people said, which changes the thinking. The decision is
[adr 0032](adr/0032-what-the-product-becomes.md).

Underneath, Tract is a generative agent environment: a small set of composable primitives (read the market, propose a
change, check it, ask the person) exposed through a well-designed agent-computer interface that any agent
can work in, Claude Code, Codex, Cursor or T3. It is an environment in the full sense: agents observe the
board and branches, act through MCP tools, and are rewarded by real results by `?ref`, so capabilities are
judged by agents' runs, not by reading code. Least privilege is the invariant that keeps it open: no
capability can approve or send, so people's and agents' surprising uses are safe to allow. Opt-in traces
show the desire paths, exaptations get noticed, and we pave the paths people actually walk. Distribution
for vibe coders is the first job that brings walkers in, not the ceiling.

The market side works like git. Main is what you've proven about who buys and why. A branch is a
bet on a different version of the product, or on a buyer, a promise and a path, with a written prediction. Real people are the test suite: their
replies, asks and payments are the checks. A payment is the merge.

Read this before proposing what Tract should do next. Every piece of work passes one of four tests, or it
waits:

> 1. Which branch does this create, check or merge, and which real person's response is the check?
> 2. Which agent job does this make agents finish more often, faster or more safely, measured on scored
>    runs before and after?
> 3. How does this help someone see what their product could become, or keep every agent building and selling
>    that same product?
> 4. How does this make products more discoverable as they evolve?

The second test never loosens the first job's guardrails: nothing new may approve, send, kill or merge.
The decision is [adr 0027](adr/0027-agent-environment.md).

How we got here: two rounds of simulated customers (21 runs, December 2026), written up in
[docs/evaluation/paradigm.md](evaluation/paradigm.md). The decision is [adr 0023](adr/0023-git-for-your-market.md).
What "done" means against it is [docs/done.md](done.md).

## The environment

| Part | What it is | In the code today |
|---|---|---|
| What agents see | The `.tract` file, the board and branches, people, checks, activity | MCP read tools, `get_branches` drawn inline (MCP Apps), `get_activity`, `get_in_flight` |
| What agents can do | Propose, find, draft, record what came back, arrange the board | 55 MCP tools and 5 prompts, and the CLI. Each tool sits on one of the four primitives (`src/mcp/primitives.ts`): its title and annotations say which |
| What counts as a result | A real person's reply, ask or payment by `?ref`; for an agent's run, the job finished without breaking a guardrail | Outcomes by ref. Agent-only test runs are scored outside the repo, not as a suite Tract runs |
| The invariant | No capability approves, confirms, sends, kills or merges (adr 0001) | The MCP test enforces tool names. The CLI an agent can run in its own shell isn't held to it yet |
| Traces | Which tools ran, in what order, toward which job, with no people data | Runs grouped by thread and branch (adr 0025) and the local activity feed. Nothing is opt-in or leaves the machine |
| Paving | A path agents keep walking becomes a supported feature | By hand so far: the branches view built for the app now draws inside a chat thread |
| Sharing | A teammate clones the repo and gets the same market, and their agent gets Tract | The `.tract` file is in git. People, replies and results live on one machine. The MCP is added per user, not per repo |


## Why this, in 2026

Pages, copy, people search, A/B tests and scheduling are commodity. Claude Code writes a landing page in a
minute, and Vercel or Anthropic could ship "variants as PRs" next quarter. What a founder can't get anywhere
else:

1. Named people who said they have the problem, quoted and linked, before you've written a word.
2. Copy that can't claim what the code doesn't do (facts anchored to code, checked on every commit).
3. The chain from a person's ask, to a pull request, to the "it shipped" reply, to their payment.
4. A history of your market you can read like `git log`: what you predicted, who answered, what you merged.

Tract builds those four. Everything else it borrows or leaves to the agent.

## The objects

| Word | What it is | In the code today |
|---|---|---|
| Product | A repo with a `.tract` file | The product and its file (adr 0007) |
| Main | What's proven: the buyer, the promise in their words, the price, the paths that work, who paid. Facts backed by code | The file's base offer, facts, rules |
| Mission | Where the person says the product is going, in their words. Optional, and only they change it | The file's `becoming` (adr 0032) |
| Line | What the product does today and what it's becoming. Every agent starts from it | The file's `becoming` |
| Branch | A bet: a different version of the product, or a buyer × promise × path, with its people, first messages, price and a written prediction ("6 of 20 reply, 1 pays, by Jan 10") | A GTM page with its own offer and bet (adr 0008, 0013) |
| Person | Someone who said they have the problem. The unit everything hangs off | A signal's entity, relationships derived on read |
| Ask | A person asking for something, like an issue | A signal with an ask, grouped by theme |
| Check | A real person's response against a branch: replied, asked, booked, tried, paid, or said no | Outcomes by ref and relationship stages |

Verbs: branch, launch, kill, merge, ship, revert. Only a person launches, kills or merges (adr 0001).

## The loop

```mermaid
flowchart LR
    M["Main"] -->|branch| B["Branch + prediction"]
    B -->|launch: your yes per first touch| P["People"]
    P -->|reply, ask, pay| C["Checks"]
    C -->|ask| S["PR → it shipped → told"]
    S --> C
    C -->|payment| G["Merge into main"]
    C -->|prediction missed| K["Kill, with what it taught"]
    G --> M
```

- Minute 2. `tract start` drafts main and up to three branches from the repo. Within ten minutes each
  branch holds real people who already said they have the problem, quoted and linked. The page and the copy
  come too, but they aren't the point.
- Minute 10. You read, edit, and say yes to each first touch. A first touch is the person's own words and one
  question: no link, no pitch, no ref. It goes out through your account (adr 0010). The first hour ends
  with strangers reached.
- Hours to days. Replies come back to one thread per person. Tract groups objections with counts and
  quotes, drafts the next message in your voice and the buyer's language, checks every claim against the
  code, and tracks what you promised. Replies and "it shipped" messages can be approved as a batch.
- Days. An ask becomes a pull request. You merge it, and everyone who asked gets the reply already drafted.
  Their payment counts back to the branch.
- Seven to fourteen days. Each branch is judged against its prediction, on named next steps and payments,
  labelled directional when the numbers are small. Tract recommends kill or keep; you decide. A payment is
  the merge: the branch's people, winning phrases, objections and price fold into main.
- Weekly. Release notes for main: what the market taught you, how your predictions did.

## How it teaches

By calibration, not tips. You write a prediction before anything goes out, agents do the legwork, and the
checks score you. Over weeks you see where your guesses run hot or cold: buyers, promises, paths, prices.
That's how someone without GTM experience builds judgment instead of dependence.

## Guardrails

Your reputation is the scarce resource, so these are the product, not settings.

- First touch: a quote of the person and one question. No link, no pitch, no ref.
- Each first touch gets its own yes. Replies and "it shipped" messages can go in a batch.
- At most five first touches per community per day. No launch into a community whose self-promotion rule
  Tract hasn't read and quoted, with the date it read it.
- Nothing cold in your own community (your repo's issues, your own threads).
- A removal, a flag or "is this a bot?" pauses that community for every branch until you look.
- Sends are a budget. Across products a weekly send budget is earned with evidence, and a new branch is
  funded by killing one. After the first merge, at most two branches are live per product, each forked
  from main and changing one thing.

## Paths beyond the web

A branch's path can be a person or a place: an introduction, a list of 40 practices, a call script, a
leave-behind with a QR ref. A result can be reported in one sentence or a voice note. The phone is where
you say yes, at most three decisions a day; agents work elsewhere.

## What folds in

Everything that came before is a view of this, not a separate idea.

| Was | Becomes |
|---|---|
| The board, its five sections, Map, Flow, Tree and List | A view of main and its branches. Sections are fields on main |
| Compare | A branch diff |
| Think and Run | A branch before and after launch |
| Runs, keep or undo, checkpoints | Commits and revert |
| The waiting list | Review requests |
| Openings | Asks you can already answer: a branch waiting to happen |
| Conflicts and drift | A failing check on main |
| The bet | The branch's prediction |
| Portfolio | A screen over every product's main, not a loop |

Claude's board tools (`comment_on_board`, `draw_line`, `group_notes`, `show_working`, `arrange_board`)
keep working until a replacement lands. Retiring any of them, or any URL or data shape, needs Jacob's yes
first.

## Out on purpose

- Agents setting stop rules, or killing on an hourly peek.
- Posting on a schedule from your accounts.
- Prices invented from nothing. A price is a real checkout or preorder link.
- Generated pages as the hook.
- More layouts, lenses or sections.
