# Tract: what's true, and the code that proves it

![5 facts proven by code](./tract-proof.svg)

**The bet:** Running a product's GTM through Tract makes its results visible. 0 so far, against 3 products with results tied to their links by 2027-02-01.

| Fact | Proof | |
|---|---|---|
| tract check fails when the code behind a fact changes or disappears | [src/cli.ts](src/cli.ts) | ✓ |
| One command makes tract check run before every commit | [src/cli.ts](src/cli.ts) | ✓ |
| Agents can't approve, confirm a fact or send anything; only a person can | [src/mcp/server.ts](src/mcp/server.ts) | ✓ |
| tract status shows each product's bet, its test and what's due | [src/cli.ts](src/cli.ts) | ✓ |
| One setup command adds Tract to Claude Code for every repo | [src/cli.ts](src/cli.ts) | ✓ |

Checked 2026-12-07 at 49e100c by [Tract](https://github.com/rhinehart514/tract). A ✓ means the linked code still reads as it did when the fact was last checked. `tract check` stops a commit that changes or removes that line (or those lines, or that file); it doesn't read the code around it, so a change elsewhere can still make a fact untrue. `tract proof` writes this page again.
