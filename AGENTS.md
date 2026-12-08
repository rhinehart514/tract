# Tract: agent rules

New here? Read [docs/agent-guide.md](docs/agent-guide.md) first: what Tract is, a map of the code, how to see a change running, the design rules, and the traps earlier sessions hit. The rules below still win.

- Three contexts in `src/truth`, `src/signal`, `src/canvas`. Each owns its tables and module. Cross-context state changes go through domain events (`src/shared/events.ts`); reads go through ports wired in `src/app.ts`. Never read another context's tables.
- `src/core` is the pure shared kernel (types, checks, channels, claim text, refs). No Node imports: the web app uses it.
- Never add an MCP tool or API path that lets an agent approve, override, commit, confirm or send (docs/adr/0001). The test enforces the MCP names.
- People data (signals, evidence, outcomes, requests, activity) lives in Postgres through PGlite, behind the `WorkspaceStore` interface in `src/core/store.ts`; truth stays in the product repo's `.tract` file (docs/adr/0007, 0011). One background host owns the PGlite folder and every process (server, CLI, `tract mcp`) reaches it through `src/shared/storehost.ts`: never open the folder with PGlite directly. Schema changes are new migrations in `src/shared/schema.ts`; storage calls are async, and lint rejects a promise nobody awaits. `src/truth/files.ts` is its only reader and writer; `src/truth/legacy.ts` reads the old `gtm/` folder for `tract migrate` only.
- New channels go in `src/core/distribution.ts` (limits, rules and bindings, each with a source and the date it was checked) and `src/core/channels.ts` (the checks and the links a person delivers them with). Tract never sends.
- `src/core` can't import Node or the shell; lint enforces it (docs/adr/0017).
- Use GLOSSARY-MAP.md words in code; the UI uses the plain words listed there.
- Gate: `TZ=UTC pnpm check` (date tests fail after 7pm US Eastern without it). A UI change also needs a look at it running; see the guide.
- Before any UI work, read `design/verdicts/log.md`, then `DESIGN.md` and `COMPONENTS.md`.
- Stage and commit by explicit path; other sessions may have work in the tree.
- The target architecture is `docs/architecture.md`. ADRs 0009–0015 are decided; the steps that have landed are marked there. Until each step lands, today's rules above still describe the code.
- What Tract is: one sentence, "Tract keeps your product and how you sell it saying the same thing", in `docs/intent.md`. README, package, server and plugin descriptions say it too; `tract context` flags any that drift. Work that can't say which part of it it serves gets cut or folded in.
- Before proposing what Tract should become or do next, read `docs/exploration.md` (how to explore). `docs/product-map.md` and `docs/explorations` are history, not the product's shape: the board's five sections are.

This product's go-to-market lives in `tract.tract`. Leave it alone while coding; change it through the tract MCP.
