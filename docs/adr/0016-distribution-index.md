# A distribution index agents query like Context7

Tract keeps a versioned, structured record of how each distribution channel works:
- **Mechanics and rules,** each with a source and the date it was checked.
- **Bindings:** the MCP servers, CLIs and APIs that act on or measure the channel, with their scopes, rate limits and unit costs.
- **What happened** when the studio used it.

Agents resolve a channel and query it over Tract's MCP, the way coding agents use Context7. Today's hard-coded channels in `src/core/channels.ts` become its first entries.

**Where it lives:**
- Public mechanics and bindings are a shared dataset that can later be published as its own MCP server.
- Observed results stay in the studio's Postgres (0011), with scope and decay (see Memory in docs/architecture.md).

Why: commercial agents fail for the reason coding agents used to. They guess how channels work from stale training data. The Bluesky limit in the code is already wrong.

Decided 2026-12-06.
