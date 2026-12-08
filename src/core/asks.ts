// What Claude is told when a button asks for a known job. Pure words, shared by the app and the tests.
// The work's inputs never ride in the ask: the request's text is capped (2,000 characters), so the
// agent reads them through its own read-only tools instead (get_shipped for what shipped).

// What Claude is told when an empty board asks it to draft one: the app's "Draft from the code",
// and `tract start` in a repo that already has a .tract file.
export const DRAFT_BOARD =
  "Draft our go-to-market board: read the code, the offer and the connected tools, then propose who we're for, what they need, where they'd find us, our promise and how they sign up. Keep it small and plain.";
export const DRAFT_ASKED = "Draft from the code";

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

// Catch up on the go-to-market a product already has: read everything that's out there and put it on
// the board, measured where a connected tool can measure it. Reads only; nothing goes out.
export const CATCH_UP_ASKED = "Read what's already out there";
export const catchUpAsk = (): string =>
  [
    `Catch up on the go-to-market this product already has. Read what's out there and put it on the board. Change nothing outside Tract and contact no one.`,
    `1. Pages: read the live site at the product's real address (get_architecture, the code's links). Mark each page card live with its url; propose cards for public pages that are missing.`,
    `2. Where it has gone out: search the web for the product's name and domain (launches, directories, posts, press, communities, its own social profiles). Propose a Distribution card per place, live, and pin what you found there with add_signal and card.`,
    `3. Market: real people, companies and questions asking for this, pinned with add_signal to the audience or demand card they fit. Rivals people compare it with, as rival cards with their url.`,
    `4. Numbers: if a connected tool can read visits, sign-ups, installs or revenue, record_reading each one on the card it measures. Never invent a number.`,
    `5. Copy that already went out (changelog, launch posts, emails in the repo): suggest_asset each on its card so results can be tied to it.`,
    `Use propose_architecture for the board. Answer in three lines: what you found, what's measured now, and the biggest blind spot.`,
  ].join("\n");

// One section of the board, asked about as a whole: how it's doing, other ways to win it, and how
// to measure what nothing measures yet.
export const sectionAsk = (section: string, question: string, cards: string[]) => {
  const on = cards.length ? `Its cards: ${cards.slice(0, 20).join("; ")}.` : "It has no cards yet.";
  return {
    observe: `Observe the ${section} section of the board (${question}). ${on} Read get_architecture with its readings, the lists pinned to its cards (get_signals), and the results on its copy (get_outcomes). Answer in at most five short lines: what's working, what isn't, what nothing measures, and the one move most likely to help. Don't change the board.`,
    explore: `Explore other ways to win the ${section} section (${question}). ${on} Read the board, the offer and what's on its lists first. Propose three different approaches as new cards in this section with status idea: three different bets, not variations of one, each with notes saying in one sentence why it could work and which number would show it. Use propose_architecture; the person keeps or undoes them. Answer with the three, one line each.`,
    measure: `Measure the ${section} section (${question}). ${on} For each card nothing measures: if a connected tool can count it, record_reading it on that card; if it's a list of people, places or events, propose a find rule for it in its card (what belongs on its list); otherwise say which tool or tracking would count it. Never invent a number. Answer with what's measured now and what still isn't.`,
  };
};

// Think with Claude: a pass over the board that brings openings first, then conflicts, then drift,
// and groups the person's loose notes. It thinks on the board (comments, lines, ideas); it changes
// nothing a person wrote and sends nothing.
export const THINK_ASKED = "Think with me";
export const thinkAsk = (): string =>
  [
    `Think with me on this board. Work on the board itself, the way an agent works in a pen.dev file: show_working while you work, so I can see where you are.`,
    `1. Call get_openings. Openings first: people asked for something the code already does and nothing says. For each real one, draw_line kind opening from their ask to the fact, and comment_on_board on it with one act (for example "Make the listing" or "Say it on the README").`,
    `2. Conflicts: copy or a promise that the code, the market or the numbers disagree with. draw_line kind conflicts between the two, with says naming the disagreement in a few words, and comment_on_board with the fix as its act.`,
    `3. My notes: where two or more say the same thing, group_notes them into one idea and say why in a comment. Where a note is a question you can answer from the board, the facts or the code, answer it in a comment on it.`,
    `4. Drift: recent work that serves nothing on the board. comment_on_board asking whether it's a new intent or a detour, with act "Make it an intent".`,
    `At most six comments in all, the most valuable first. Never change or remove a card I wrote. Answer in three short lines: openings, conflicts, drift.`,
  ].join("\n");

// One comment's offer, taken up: Claude does the one thing it offered.
export const actAsk = (comment: string, act: string): string =>
  `On the board you commented: "${comment}" and offered to "${act}". Do it now with the board tools (group_notes, draw_line, comment_on_board, propose_architecture) or suggest_asset for copy. Nothing goes out; drafts wait for my yes. Answer in one line.`;

// Several notes picked together: one idea from them, if they are one.
export const groupAsk = (notes: string[]): string =>
  `These notes are picked together: ${notes.map((n) => `"${n}"`).join("; ")}. If they share one idea, group_notes them into it and comment_on_board on the idea saying what backs it (notes, quotes from get_signals, facts). If they don't, comment_on_board saying how they differ. Answer in one line.`;

// The one thing to do next: Claude reads the board, the bet and what waits, and offers to do it.
export const NEXT_ASKED = "What should I do next?";
export const nextAsk = (): string =>
  [
    `Look at the board, the bet, the checks and what waits on me (get_architecture, get_checks, get_openings).`,
    `Say the one thing I should do next and why, in two short sentences. If it's work on the board or a draft, do it now with the board tools or suggest_asset, and say what you did. Nothing goes out; anything that leaves the machine waits for my yes.`,
  ].join("\n");
