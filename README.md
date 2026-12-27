# Tract

[![5 facts proven by code](./tract-proof.svg)](./PROOF.md)

Tract lets your coding agent run your go-to-market from a file in your repo.

It's for the solo founder who ships with Claude Code and can build almost anything, but keeps hitting the same
wall: getting it in front of people who pay.

Your agent already knows your code. Tract gives it the rest: one `.tract` file next to the code holds who you
sell to, the promise, the price, the facts your copy is allowed to state, and the bet you're making. Claude
Code, Codex or Cursor reads and changes it through Tract's MCP server, and you watch every change land in the
Tract app.

It starts with what the product should be. Your agent thinks that through with you and proposes one line: what the
product does today, and what it's becoming. Once you agree, every agent you run in that repo starts from it, so what
gets built and what gets sold are the same product. A branch can try a different version of it. `tract product`
shows the thinking, including what you turned down and why.

Every claim in your copy points at the code that proves it. A commit hook runs `tract check`, so when a change
makes a claim untrue, the commit stops and names the claim, before a buyer ever reads it. `tract proof` writes
the badge at the top of this page and [PROOF.md](./PROOF.md): each fact beside the file that proves it.

Every bet has a stop rule: "if fewer than 5 agencies pay by March 1, I stop." Tract counts toward it and tells
you when to quit, keep going, or scale.

It finds the people. Ask Claude to find five to talk to and it reads Hacker News, Bluesky, Reddit and GitHub
for people who said they have your problem in the last 60 days, saves each one with the post that proves it,
and drafts a reply for you to read. Approving a reply opens the thread, or X or Bluesky, with the words in and a
ref on every link, so what comes back is counted.

Nothing reaches a buyer without your yes. Agents draft and propose; you approve in the app. Tract never sends
anything itself.

![A fact going red: tract check passes, an edit removes the line that proves a fact, tract check fails, and the app shows the fact with no proof](docs/media/demo.gif)

## Install

You need Node 24.15 or newer.

```bash
npm install -g tract-gtm
```

And in Claude Code, the plugin (the MCP server plus a skill that tells Claude when to use it):

```
/plugin install tract --marketplace rhinehart514/tract
```

## First run

Inside your product's repo:

```bash
tract start
```

With Claude Code installed, Claude reads your code and drafts the file: the name, the promise, who it's for and
facts tied to the code. It lays out your first board, checks each fact against the code and opens the board.
Without it, `tract start` writes the file from your README and `package.json`. Either way it ends the same way,
in about a dozen lines:

```
Pagewatch is set up.
  Promise  Nightly checks for every client page
  Buyer    not written yet
  Offer    Pro is $29 a month per agency.
  Facts    none yet
  Board    http://127.0.0.1:4317/#/p/pagewatch
Changed in this repo: pagewatch.tract (new), .mcp.json (new), .gitattributes (new), .claude/settings.json (new, 14 deny rules: ...), .ignore (new), .git/hooks/pre-commit (new), git merge rule (this clone's config).
Changed on this machine: started the board in the background on port 4317, ...

Next: install Claude Code (claude.com/claude-code), open it in this folder and paste:
  /mcp__tract__start
```

It names what it found, every file it changed, the board link and one next step for your setup: look at the
board (after Claude drafted it), paste a line into Codex, open Claude Code and paste `/mcp__tract__start`, or
install Claude Code first if it isn't there.
Nothing it wrote counts until you've looked at it on the board. `tract start --verbose` also prints each rule
and step as it happens. A folder that's empty, read-only or has an unreadable `.tract` file stops before it writes
anything and says how to fix it; a folder that isn't a git repo (or sits inside one) starts, with a note on what that
turns off. If a start fails partway, the error lists what it had already changed in the repo.

`tract` alone (or `tract --help`) lists the few commands you need first and the rest by what they're for.

## What's in the file

```yaml
product: strelva
promise: Your agent can build each client exactly what they need. Strelva lets you sell it to the next fifty, safely.
buyer: Owner of a code-first agency running client sites on monthly care plans
facts:
  - id: approval
    says: Nothing goes live without the owner's yes on the exact version they saw
    proof: DECISIONS.md#Nothing goes live without it
bet:
  says: Agencies pay for a safe way to let agents change client sites
  test:
    by: 2027-03-01
    pass: 5 agencies on a paid plan
```

Plus the board, the copy waiting for your yes, and what your agents changed and why. It's plain YAML, it lives
in git, and your people data (leads, replies, results) stays on your machine, never in the repo.

For organic discovery, `tract research --help` connects code-backed facts, sampled search answers, first-party page metrics, and a reviewed build queue. [Search research setup](docs/search-research.md).

How it works underneath, every command and every agent tool: [docs/how-it-works.md](docs/how-it-works.md).

MIT licensed.
