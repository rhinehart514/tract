# A per-server read policy for catch-all connectors

Amends 0010's rule that agents only ever get a connector's read-only tools, picked by exact name.

Some connectors put every action behind one tool. PostHog's claude.ai connector has a single `exec` that takes a command: `call query-trends {…}` reads a chart, `call dashboard-delete {…}` deletes one. Its name says nothing, so the name filter refused it, and PostHog, the tool that counts visitors, couldn't be granted.

Decided:
- A catch-all tool can be granted when a **read policy** for its server says which commands only read. The policy is data, in one place: `READ_POLICIES` in `src/core/readpolicy.ts`. A new catch-all connector gets an entry there and nothing else.
- The policy reads the tool's **input**, not its name. Anything not listed is refused: other verbs, `call` of any tool not on the read list, flags like `--confirm`, more than one command, and SQL that isn't one SELECT or WITH statement (or that names person properties or emails).
- The runner enforces it on every call twice, in its PreToolUse hook and in canUseTool, for every kind of run. A tool with no policy is still judged by its name when it's granted.
- The person still grants the connector, per product, after reading what it can read. Nothing is granted on its own.
- A run loads only the connectors it was given; every other one Claude Code lists is denied. This keeps a connector the person didn't grant out of the run, and keeps a pull to its few cents.

Why: results by ref need the analytics tool people already use, and the risk of a catch-all tool is in what it's told to do, so that's what is checked. The cost is a list to keep current when PostHog renames a tool: a renamed read is refused until the list catches up, which fails safe.

Decided 2026-12-06.
