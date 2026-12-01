# gtm: agent rules

- One core: `src/core/service.ts`. The HTTP API (`src/server`) and the MCP (`src/mcp`) only call it.
- Never add an MCP tool that approves, delivers or sends. Delivery is human-only (tested in `tests/core.test.ts`).
- Prospect data stays in the local SQLite db, never in a repo or a log line.
- Sources must be public and allowed by their terms. No Reddit API, no LinkedIn automation, no scraping sites that forbid it.
- New sources and channels are plug-ins (`src/sources`, `src/channels`). The core doesn't know any channel by name except through `CHANNEL_DEFS`.
- UI: Field is the full-bleed canvas; Moves is master-detail; Deep is main + rail and a stacked list; phones get lists.
  Colors only from `web/src/styles.css`. Primitives in `web/src/components/ui` come from 21st.dev (shadcn studio, Base UI).
- Gate: `pnpm check`.
