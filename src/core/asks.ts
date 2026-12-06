// What Claude is told when a button asks for a known job. Pure words, shared by the app and the tests.
// The work's inputs never ride in the ask: the request's text is capped (2,000 characters), so the
// agent reads them through its own read-only tools instead (get_shipped for what shipped).

// Announce what shipped: a changelog entry and, if one change is worth it, a post meant for X. Any
// number of commits fits, because the agent reads them with get_shipped.
export const shipAsk = (commits: { sha: string }[]): string =>
  [
    `Announce what I shipped: ${commits.length === 1 ? "1 commit hasn't" : `${commits.length >= 50 ? "50+" : commits.length} commits haven't`} been announced yet.`,
    `Call get_shipped first: it lists each one with what it changed and the files it touched. Skip anything users won't notice, and write only what those changes show.`,
    `Call get_assets. Suggest the changelog with suggest_asset (asset_id "changelog", kind changelog, file "CHANGELOG.md" if it's new): today's date and what a user can now do, in one or two plain sentences, above the earlier entries. If a CHANGELOG.md already exists in the repo, keep its entries below the new one.`,
    `If one change is worth telling people about, also suggest one launch post for X with suggest_asset (a new asset_id like launch-<short-name>-x, kind post), 280 characters at most: what changed, who it's for, one proof stated as its fact says it, one ask, in the buyers' words from get_signals where they fit. If it comes back too long, shorten it and suggest again.`,
    `If a change makes a fact untrue, say which in your answer. Don't send or publish anything.`,
  ].join("\n");
