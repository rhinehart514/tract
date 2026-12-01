# gtm: agent rules

- One core: `src/core/service.ts`. The HTTP API (`src/server`) and the MCP (`src/mcp`) only call it.
- Never add an MCP tool that approves, sends or marks sent. Sending is human-only (tested in `tests/core.test.ts`).
- Prospect data stays in the local SQLite db, never in a repo or a log line.
- Sources must be public and allowed by their terms. No Reddit API, no LinkedIn automation, no scraping sites that forbid it.
- UI: four layouts only (Canvas is the full-bleed board; Flow is main + rail; Memory is a stacked list; phones get the card list).
  Colors only from `web/src/styles.css`. Primitives in `web/src/components/ui` come from 21st.dev (shadcn studio, Base UI).
- Gate: `pnpm check`.
