# Tract: agent rules

- Three contexts in `src/truth`, `src/signal`, `src/canvas`. Each owns its tables and module. Cross-context state changes go through domain events (`src/shared/events.ts`); reads go through ports wired in `src/app.ts`. Never read another context's tables.
- `src/core` is the pure shared kernel (types, checks, channels, claim text, refs). No Node imports: the web app uses it.
- Never add an MCP tool or API path that lets an agent approve, override, commit, confirm or send (docs/adr/0001). The test enforces the MCP names.
- People data stays in SQLite; truth stays in the product repo's `.tract` file (docs/adr/0002, 0007). `src/truth/files.ts` is its only reader and writer; `src/truth/legacy.ts` reads the old `gtm/` folder for `tract migrate` only.
- New channels go in `src/core/distribution.ts` (limits, rules and bindings, each with a source and the date it was checked) and `src/core/channels.ts` (the checks and the links a person delivers them with). Tract never sends.
- `src/core` can't import Node or the shell; lint enforces it (docs/adr/0017).
- Use GLOSSARY-MAP.md words in code; the UI uses the plain words listed there.
- Gate: `pnpm check`.
- The target architecture is `docs/architecture.md`. ADRs 0009–0015 are decided but not built yet. Until each step lands, today's rules above still describe the code: for example, people data is still in SQLite.
- Before proposing what Tract should become or do next, read `docs/exploration.md` (how to explore, not a list of answers) and `docs/product-map.md` (the sections and their status).

This product's go-to-market lives in `tract.tract`. Leave it alone while coding; change it through the tract MCP.
