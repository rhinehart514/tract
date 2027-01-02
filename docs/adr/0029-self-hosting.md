# Self-hosting: Tract changes while it's used

Builds on 0024 (dogfood first) and 0027 (an environment for agents). Changes none of their rules.

Jacob does real GTM in Tract, on Tract and RodentRadar, while agents change Tract's code. Before this, a
change reached the Tract in use only through a person: the app's page needed `pnpm build` and a reload, the
server a restart, and Tract's tools a restart of Claude Code, which also loses the session. Each process
also loaded its code once, so the page, the server, `tract mcp` and the store's host could run different
commits against one `.tract` file and one store, with nothing saying so.

Decided, from Jacob's description on 2026-12-16:

- **Low change lead time on three paths.** Screens through Vite HMR (`pnpm dev`), the server through
  `node --watch`, the tools through a front that stays up, passes calls to a worker that reloads, and
  sends `notifications/tools/list_changed`. `pnpm loop-speed` measures each, save to seen.
- **No version skew without a warning.** (The warning was taken out in 0064; the handover below stands.) Every process says which commit it runs; the app shows when the
  page, server, tools or store host differ. A store host on older code hands over to a newer client, since
  only a host's start migrates and the front would otherwise keep an old host alive forever.
- **stage0.** A checkout of main, kept beside the data. The front runs it when the code can't start, so
  broken code never takes away the tools to fix it with.
- **Dev builds never write the real file.** `TRACT_DEV=1` writes a dev copy of each `.tract` file; only the
  person's `tract promote` merges it into the real one (git's merge rule for `.tract` files). The CLI
  refuses it inside an agent's harness, like every person-only command.
- **Expand and contract.** Old and new code share one store and one file while this runs: migrations only
  add, and the file keeps top-level fields this build doesn't know. A test holds both.

Left out: turning the friction Jacob hits while using Tract into proposed changes is the desire paths row's
job (`tract paths`), which reads agents' traces; a person's own friction isn't captured yet.
