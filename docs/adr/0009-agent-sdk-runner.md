# Agents Tract starts run on the Claude Agent SDK, not the CLI

Tract's own agent runs, research first, run through the Claude Agent SDK (`query()`) instead of a
one-shot `claude -p` process. The SDK gives what research needs as built-in pieces rather than code we
maintain:
- output checked against a JSON schema
- a spend cap per run (`maxBudgetUsd`) and the run's real cost (`total_cost_usd`)
- parallel subagents with concurrency limits
- a PostToolUse hook that can rewrite tool output before the model sees it, where untrusted web content
  is cleaned and tagged
- a PreToolUse `"defer"` that pauses a run until a person says yes and then resumes the same session

The CLI could do some of this through flags and prompts, but not the hooks, the deferred tool calls or
reliable structured output. Those are what keep ADR 0001 enforced in code.

The tool restrictions stay the same: read-only connector tools by exact name, and no tool that
approves, confirms or sends.

Decided 2026-12-06. See
[docs/explorations/research-architecture.md](../explorations/research-architecture.md).
