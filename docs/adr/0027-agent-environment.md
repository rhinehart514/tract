# Tract is an agent environment; distribution for vibe coders is its first job

Builds on 0001, 0023 and 0025. Widens 0023's coherence test; it doesn't replace it.

Jacob's words since 0023 went wider than "git for your market": "an agentic environement and harness"
(12-14), "native and ready for my agent" (12-15), and on 12-16 an environment for our agents where "we
could be wowed by the fact of different ways that people use it". He accepted the description that now
opens docs/intent.md and asked for the docs to say it.

Decided 2026-12-16:

1. **Tract is a generative agent environment.** Agents see the file, board, branches, people and checks;
   they act through MCP tools and the CLI; a run is scored by whether it finished the job without breaking
   a guardrail, and a branch by real people's replies, asks and payments by `?ref`.
2. **Two tests for new work.** Work either creates, checks or merges a branch against a real person's
   response (0023), or makes agents finish one of Tract's jobs more often, faster or more safely, measured
   on scored runs before and after. Work that passes neither waits.
3. **Least privilege is the invariant.** No capability, on any surface an agent can reach (MCP, the CLI in
   its shell, the app's API), approves, confirms, sends, kills or merges (0001). That's what makes open
   use safe, so it's built before anything that widens use.
4. **See before paving.** Runs leave local traces (tools, order, job; no people data). A path agents keep
   walking gets proposed as a feature. Traces leave the machine only opt-in, and that waits on Jacob's yes.
5. **A team shares a product through its repo.** A teammate who clones it gets the same market and their
   agent gets Tract, with no per-machine setup. Who said yes to what is recorded by name. People data stays
   out of git (0011) until Jacob decides how a team shares it.

Why: a coding agent can do most of what a GTM tool's screens do, so what Tract can own is the place agents
do this work well and safely, plus the record of what happened. Being surprised by uses you didn't design
needs an open surface, a hard invariant and a way to see the paths.

The cost: the old single test was simple to apply. The second test needs a scored-run suite before it
can be cited, so until that suite lands, environment work cites the run it was checked against by hand.
