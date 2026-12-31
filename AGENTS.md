# Tract: agent rules

New here? Read [docs/agent-guide.md](docs/agent-guide.md) first: what Tract is, a map of the code, how to see a change running, the design rules, and the traps earlier sessions hit. The rules below still win.

- Four contexts in `src/truth`, `src/signal`, `src/canvas`, `src/record`. Each owns its tables and module. Cross-context state changes go through domain events (`src/shared/events.ts`); reads go through ports wired in `src/app.ts`. Never read another context's tables.
- What a change did is worked out on read from the numbers (`src/core/record.ts`, docs/adr/0034). Never add a tool, path or column that lets anyone write a verdict.
- `src/core` is the pure shared kernel (types, checks, channels, claim text, refs). No Node imports: the web app uses it.
- `src/protocol` is the contract every client uses (docs/adr/0036): two verbs, no imports but its own. `src/env` answers it. What a person or agent can see or do goes there first, as a kind in `src/env/kinds.ts` or an act in `src/env/acts.ts`; the app gets no route of its own for it.
- Never add an MCP tool or API path that lets an agent approve, override, commit, confirm or send (docs/adr/0001). The test enforces the MCP names. Routine outside actions do run without asking inside a standing authority a person said yes to (docs/adr/0052, `src/env/authority.ts`): agents ask for one, and never grant, widen or renew it.
- People data (signals, evidence, outcomes, requests, activity) lives in Postgres through PGlite, behind the `WorkspaceStore` interface in `src/core/store.ts`; truth stays in the product repo's `.tract` file (docs/adr/0007, 0011). One background host owns the PGlite folder and every process (server, CLI, `tract mcp`) reaches it through `src/shared/storehost.ts`: never open the folder with PGlite directly. Schema changes are new migrations in `src/shared/schema.ts`; storage calls are async, and lint rejects a promise nobody awaits. `src/truth/files.ts` is its only reader and writer.
- Hosted Cofork is `src/hosted` ([docs/hosted.md](docs/hosted.md), docs/adr/0048): one folder and one sealed process a workspace, and a gate that keeps nothing about any business. A workspace's own process is the one exception to the store rule above: it's the only owner its folder has. Never give the gate a business's data, a workspace's process a way out of its folder, or a new thing kept a place outside it: that's what makes export, moving and deleting whole.
- New channels go in `src/core/distribution.ts` (limits, rules and bindings, each with a source and the date it was checked) and `src/core/channels.ts` (the checks and the links a person delivers them with). Tract never sends.
- `src/core` can't import Node or the shell; lint enforces it (docs/adr/0017).
- Use GLOSSARY-MAP.md words in code; the UI uses the plain words listed there.
- Gate: `pnpm check`. A UI change also needs a look at it running; see the guide.
- Before any UI work, read `design/verdicts/log.md`, then `DESIGN.md` and `COMPONENTS.md`.
- Stage and commit by explicit path; other sessions may have work in the tree.
- The target architecture is `docs/architecture.md`. ADRs 0009–0015 are decided; the steps that have landed are marked there. Until each step lands, today's rules above still describe the code.
- Six files are the constitution: `VISION.md`, `PRODUCT.md`, `PRINCIPLES.md`, `CAPABILITIES.md`, `EVALS.md`, `BENCHMARKS.md`. Jacob owns them. Challenge them, explore implementations and build toward them; never change them, or `evals/`, in the same change as product code or to make something pass. Changing a decision in `PRODUCT.md` takes Jacob saying yes to that exact change first. `pnpm evals` runs the suite. Today's version is described in `docs/intent.md`. What done means until v1: `docs/done.md`. Work that can't name the step or environment row in done.md it moves waits.
- Before proposing what Tract should become or do next, read `docs/exploration.md` (how to explore, not a list of answers) and `docs/product-map.md` (the sections and their status).

This product's go-to-market lives in `tract.tract`. Leave it alone while coding; change it through the tract MCP.
