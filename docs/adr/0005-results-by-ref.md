# Results come back by ref, not by vendor integrations

Every delivered move gets a short ref that rides along in its links (`?ref=`). Results (reply, call, signup, payment) come back by ref through one path that agents (MCP), the CLI (CSV import) and the local API all share. We chose this over building PostHog, Stripe and email adapters because any agent that already has those tools can query them and record results, and the ref works for any product without gtm knowing its stack.
