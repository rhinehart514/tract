# Hosted, and the business stays theirs

Decided by Jacob, 2026-12-29. Reverses "a hosted product for outside customers" being out of scope in
[0015](./0015-studio-first.md).

**Cofork is a hosted application without requiring people to surrender their business data.** Centralized data ownership
is not a prerequisite for the product. Cofork owns the protocol for operating businesses, not the underlying business
data.

| Layer | What it is |
|---|---|
| Application | Hosted at cofork.dev. Accessible from anywhere. |
| Data | Private, isolated business workspaces with portable records. |
| Connections | Permissioned access to external tools and existing data sources. |
| Agents | Connect remotely with explicit, revocable permissions. |
| Intelligence | Learns within each business. Cross-business learning is opt-in. |
| Execution | Runs locally, through external agents, or on hosted infrastructure. |

## Principles that aren't negotiable

- No training on private business data by default.
- No unnecessary duplication of external data.
- Users can export their entire business state.
- Users can revoke any agent's access immediately.
- Every agent's access and actions are auditable.
- Credentials are isolated from agents wherever possible.
- Deleting a workspace removes its data according to a transparent retention policy.
- Cofork never requires users to abandon their existing tools or agent environments.

## Three ways to run it

| | Hosted | Connected | Self-hosted |
|---|---|---|---|
| Cofork interface | Yes | Yes | Yes |
| Managed infrastructure | Yes | Yes | No |
| Customer-controlled storage | No | Yes | Yes |
| Remote agent access | Yes | Yes | Yes |

Start with hosted. Architect for all three. The protocol and storage boundaries are set now, so supporting the other two
later doesn't require rebuilding Cofork.

People adopt Cofork incrementally, connect through T3 Code, Claude Code, Codex or another environment, and leave without
losing their business. Trust is an adoption advantage rather than another onboarding obstacle.
