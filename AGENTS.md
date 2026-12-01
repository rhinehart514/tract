# gtm: agent rules

- Four contexts in `src/truth`, `src/signal`, `src/canvas`, `src/execution`. Each owns its tables and module. Cross-context state changes go through domain events (`src/shared/events.ts`); reads go through ports wired in `src/app.ts`. Never read another context's tables.
- `src/core` is the pure shared kernel (types, checks, channels, claim text, refs). No Node imports: the web app uses it.
- Never add an MCP tool or API path that lets an agent approve, override, commit, confirm or send (docs/adr/0001). The test enforces the MCP names.
- People data stays in SQLite; truth stays in `gtm/` in the product repo (docs/adr/0002).
- New sources are plug-ins in `src/signal/sources`; new channels go in `src/core/channels.ts` with hard limits and an adapter.
- Use GLOSSARY-MAP.md words in code; the UI uses the plain words listed there.
- Gate: `pnpm check`.
