# A locked core and a fluid shell

The repo has two zones.

**The core** is small and strict:
- the kernel schema and the `WorkspaceStore` interface
- invariants (proof, approval, spend caps, untrusted-content rules)
- the math
- the six runtime operation contracts
- the CLI and MCP contracts

It's guarded by strict TypeScript, zod, unit tests and lint rules that stop it importing from the shell or from Node where it must stay pure.

**The shell** can be generated quickly and replaced:
- views, which are lenses over core objects and never own state
- adapters, each to one cached, spend-capped contract
- domain playbooks and prompts, as Markdown skills

Why: building fast with coding agents fails when generated screens invent their own state and copy business logic. If the core owns truth, math and safety, the shell can change every week without corrupting stored data.

The rule that `src/core` has no Node imports already exists in `AGENTS.md`. Lint will now enforce it.

Decided 2026-12-06.
