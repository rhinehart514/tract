# Cofork

[![5 facts proven by code](./tract-proof.svg)](./PROOF.md)

Cofork is where one person runs many small businesses with AI agents.

Each business opens on a workspace. Drop in a rival's pricing page, a thread, a spreadsheet of customers or a
repo's open requests, and it becomes rows you can sort, point at and turn into an idea. Ask for a comparison, a
model or a page, and an agent builds it beside what you're looking at. When something is ready for people, say yes
and it goes live.

![A business in Cofork: where it could go, what waits on you, agents at work and what runs by itself](docs/media/workspace.png)

**What you can do in it**

- **Bring anything in.** Drop Excel, CSV, Word, PDF or HTML files anywhere, or paste a link to a page, a Hacker News
  thread, a GitHub repo or a shared Google sheet.
- **Think it through on screen.** Ideas on a canvas, options side by side, a model with levers, a real preview. You and
  your agents change the same things, and anything can be undone.
- **Put it live.** A page goes on your own GitHub, Cloudflare or Vercel account after your yes. Cofork then opens it
  from outside to check it's the page you agreed to and its links work, and counts what comes back.
- **Leave it running.** Draw what should happen when somebody pays, asks or cancels, set how much and how long, and
  turn it on. `cofork on` keeps it going with the window closed (not while the computer is asleep).
- **See it in five seconds.** What needs you comes first. What doesn't is one line until you open it.

**Use the agents you have.** Claude Code and Codex work inside it, and any agent that speaks MCP can read and change
the same workspace through two tools, `look` and `say`. It can connect to other MCP servers, APIs and programs too.

**Nothing reaches anyone without your yes.** Agents propose. What publishes, spends or posts waits for you, and you're
shown exactly what a yes would do. Your data stays on your computer.

Facts in your copy point at the code that proves them. When a change makes one untrue, `cofork check` stops the commit.
[PROOF.md](./PROOF.md) shows Cofork's own.

## Install

You need Node 24.15 or newer.

```bash
npm install -g cofork
```

The version on npm is older than this page. To run what's described here:

```bash
git clone https://github.com/rhinehart514/cofork && cd cofork
pnpm install && pnpm build && node bin/cofork.mjs open
```

And in Claude Code, the plugin (the MCP server plus a skill that tells Claude when to use it):

```
/plugin install cofork --marketplace rhinehart514/cofork
```

## First run

Starting from nothing: `cofork`, then say what you want. With a product already, inside its repo:

```bash
cofork start
```

With Claude Code installed, Claude reads your code and drafts the file: the name, the promise, who it's for and
facts tied to the code. It lays out your first cards, checks each fact against the code and opens the app.
Without it, `cofork start` writes the file from your README and `package.json`. Either way it ends the same way,
in about a dozen lines:

```
Pagewatch is set up.
  Promise  Nightly checks for every client page
  Buyer    not written yet
  Offer    Pro is $29 a month per agency.
  Facts    none yet
  App      http://127.0.0.1:4317/#/p/pagewatch
Changed in this repo: pagewatch.tract (new), .mcp.json (new), .gitattributes (new), .claude/settings.json (new, 29 deny rules: ...), .ignore (new), .git/hooks/pre-commit (new), git merge rule (this clone's config).
Changed on this machine: started the app in the background on port 4317, ...

Next: install Claude Code (claude.com/claude-code), open it in this folder and paste:
  /mcp__cofork__start
```

It names what it found, every file it changed, the app link and one next step for your setup: look at the
app (after Claude drafted it), paste a line into Codex, open Claude Code and paste `/mcp__cofork__start`, or
install Claude Code first if it isn't there.
Nothing it wrote counts until you've looked at it in the app. `cofork start --verbose` also prints each rule
and step as it happens. A folder that's empty, read-only or has an unreadable `.tract` file stops before it writes
anything and says how to fix it; a folder that isn't a git repo (or sits inside one) starts, with a note on what that
turns off. If a start fails partway, the error lists what it had already changed in the repo.

`cofork` alone (or `cofork --help`) lists the few commands you need first and the rest by what they're for.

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

Plus its cards, the copy waiting for your yes, and what your agents changed and why. It's plain YAML, it lives
in git, and your people data (leads, replies, results) stays on your machine, never in the repo.

How it works underneath, every command and every agent tool: [docs/how-it-works.md](docs/how-it-works.md).

MIT licensed.
