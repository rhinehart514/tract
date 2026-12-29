// What Claude is told when a button asks for a known job. Pure words, shared by the app and the tests.
// The work's inputs never ride in the ask: the request's text is capped (2,000 characters), so the
// agent reads them through its own read-only tools instead (get_shipped for what shipped).

// What Claude is told when an empty board asks it to draft one: the app's "Draft from the code",
// and `cofork start` in a repo that already has a .tract file.
export const DRAFT_BOARD =
  "Draft our go-to-market board: read the code, the offer and the connected tools, then propose who we're for, what they need, where they'd find us, our promise and how they sign up. Keep it small and plain.";
export const DRAFT_ASKED = "Draft from the code";

// Announce what shipped: a changelog entry and, if one change is worth it, a post meant for X. Any
// number of commits fits, because the agent reads them with get_shipped.
export const shipAsk = (commits: { sha: string }[]): string =>
  [
    `Announce what I shipped: ${commits.length === 1 ? "1 commit hasn't" : `${commits.length >= 50 ? "50+" : commits.length} commits haven't`} been announced yet.`,
    `Call get_shipped first: it lists each one with what it changed and the files it touched. Skip anything users won't notice, and write only what those changes show.`,
    `Look with kind "copy". Suggest the changelog with suggest_asset (asset_id "changelog", kind changelog, file "CHANGELOG.md" if it's new): today's date and what a user can now do, in one or two plain sentences, above the earlier entries. If a CHANGELOG.md already exists in the repo, keep its entries below the new one.`,
    `If one change is worth telling people about, also suggest one launch post for X with suggest_asset (a new asset_id like launch-<short-name>-x, kind post), 280 characters at most: what changed, who it's for, one proof stated as its fact says it, one ask, in the buyers' words from get_signals where they fit. If it comes back too long, shorten it and suggest again.`,
    `If a change makes a fact untrue, say which in your answer. Don't send or publish anything.`,
  ].join("\n");

// Catch up on the go-to-market a product already has: read everything that's out there and write it
// down. Reads only; nothing goes out.
export const CATCH_UP_ASKED = "Read what's already out there";
export const catchUpAsk = (): string =>
  [
    `Catch up on the go-to-market this product already has. Read what's out there and write it down in Cofork. Change nothing outside Cofork and contact no one.`,
    `1. Pages: read the live site at the product's real address (look with kind "card", the code's links). Mark each page card live with its url; propose cards for public pages that are missing.`,
    `2. Where it has gone out: search the web for the product's name and domain (launches, directories, posts, press, communities, its own social profiles). Propose a Distribution card per place, live, and pin what you found there with add_signal and card.`,
    `3. Market: real people, companies and questions asking for this, pinned with add_signal to the audience or demand card they fit. Rivals people compare it with, as rival cards with their url.`,
    `4. Numbers: if a connected tool can read visits, sign-ups, installs or revenue, say what it shows in your answer. Never invent a number.`,
    `5. Copy that already went out (changelog, launch posts, emails in the repo): suggest_asset each on its card so results can be tied to it.`,
    `Use propose_architecture for the board. Answer in three lines: what you found, what's measured now, and the biggest blind spot.`,
  ].join("\n");
