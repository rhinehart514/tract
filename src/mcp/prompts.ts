// What an agent is told when it starts a product, runs the weekly review, or
// announces a ship. The same words serve the /mcp__tract__start, /mcp__tract__status
// and /mcp__tract__ship slash commands and the app's "Start from a repo".

export const startSteps = (dir?: string): string =>
  [
    `Set up Tract for the repo ${dir ? `at ${dir}` : "in the current directory"} so its go-to-market board is ready. The person is new to go-to-market: keep every word plain.`,
    "1. Call list_products and get_portfolio. If this repo is already a product (tract init wrote its file), call get_architecture: when its board has cards, skip to step 6; when it's empty, do step 2, propose_offer_change for an empty promise, buyer or offer, propose_claim_change for 3-6 facts (kind fact, proof path#phrase), then step 4, and answer the open \"Draft from the code\" request (if get_architecture lists one) with resolve_agent_request. If get_portfolio names a buyer, this product should sell to that same buyer unless the code clearly says otherwise.",
    "2. Read what the product really does: the README, the landing or marketing page code, pricing, sign-up. If connected tools like Vercel, Stripe or Gmail are available, a quick look at who uses it helps. Never invent facts.",
    `3. Call start_product${dir ? ` with dir "${dir}"` : ""} and: the name, one promise sentence a buyer would remember, who pays, what they get and what it costs, 1-3 audiences, and 3-6 facts, each with a source pointing at the code (path#a phrase that appears in that file). If the product charges, one fact per price, pointing at the pricing code or page where that exact price appears, so a changed price is caught.`,
    '4. Call get_architecture for the product, then propose_architecture with the first board: the audiences, what each needs in their words, where they would find us (pages and places that exist as status "live", ideas as "idea"), the promise, and how they sign up. Give the live website card the real address of the product as url: the canonical domain the code links to most (or the Vercel production domain if a Vercel connector is available).',
    `5. Branch from main: call branch_from_main up to three times. Each branch changes exactly one thing from main, so they compare: one a different buyer, one a different promise, one a different price. Only branch where the code, the docs or the notes make it plausible; fewer is fine. Name each in two or three plain words. Its find says who to look for: people who already said they have this problem, in the words they'd write it ("landlords asking how to chase late rent"), never the product's own words. Never write a branch's prediction: that's the person's.`,
    "6. Call open_board and give the person the link. Then, in at most three short lines: what you drafted (main and its branches), and the two or three things to check first, including writing each branch's prediction (a number, of whom, by a date).",
  ].join("\n");

export const STATUS_STEPS = [
  "Run my weekly go-to-market review across every product.",
  "Call get_portfolio. For each product that isn't killed, give one line: its name, keep, kill or scale, and the number or fact behind the call. A product whose test date has passed without meeting its pass line is a kill unless something real says otherwise; one that passed is a hold; scale only what keeps growing.",
  "Say how a test is going with its chance of passing and its count, as pace.says words it (\"about 1 in 8 chance of reaching 10 by Jan 20, 3 so far\"), never a straight-line projection. When it says too early to tell, say that. A missed checkpoint is the person's own stop rule: name it.",
  "For the product the person is in (match the current directory), also use get_architecture (readings with the value before, briefs, notes), get_signals for new finds and get_assets for copy waiting for a yes.",
  "Then: what waits for my yes, and the one next move across the whole portfolio most likely to bring sign-ups, with open_board's link to that block.",
  "At most ten short plain lines in total. Never recommend more than one next move.",
].join("\n");

export const SHIP_STEPS = [
  "Announce what I just shipped in this repo.",
  "1. See what changed: run git log -1 and git diff HEAD~1 (or the staged diff if nothing is committed yet). Skip it if the change is invisible to users and say so.",
  "2. Call list_products to find this product, then get_offer for its promise and facts, and get_portfolio for my channels, communities and voice.",
  "3. Call get_assets. Suggest the changelog entry with suggest_asset (asset_id \"changelog\", kind changelog): today's date and what a user can now do, in one or two plain sentences, above the earlier entries. No internal names. If the change alters what the homepage hero or pricing says, suggest new words for those too.",
  "4. Suggest one launch post with suggest_asset (a new asset_id like launch-<short-name>, kind post): what changed, who it's for, one proof stated the way its fact says it, one ask. Use the buyers' own words from get_signals where they fit. Follow the voice rules. Suggest each piece once: the person accepts or rejects it in the Tract app, and nothing publishes until they approve it.",
  "5. If the change makes any fact untrue or adds a new thing worth claiming, say which, in plain words. Don't edit facts yourself.",
  "6. Reply in at most four lines: the changelog line, that the suggestions wait on the product's board in the Tract app, and any fact to fix.",
].join("\n");

export const THINK_STEPS = [
  "Think with me on this product's board.",
  "1. Call list_products to find the product for this repo, then begin_run with \"Think on the board\", get_architecture and get_openings.",
  "2. Openings first: an ask in get_openings that an unsaid fact already answers. For each (at most three), draw_line kind opening between the cards involved, with says in one short sentence, and comment_on_board on the card where it should be said, with an act like \"Say it on the homepage\".",
  "3. Then conflicts: copy against a fact, the promise against what people ask, the bet against the numbers. draw_line kind conflicts with says naming the disagreement. At most three.",
  "4. Then drift: commits in work that serve nothing on the board or the bet. comment_on_board on the nearest card (or in open space) asking whether it's a new intent or a detour, with act \"Make it an intent\" or \"Park it\". At most two.",
  "5. My notes in loose: when several are one idea, group_notes; otherwise answer one with comment_on_board on it.",
  "Call show_working as you move between steps so I see where you are. Never invent asks, facts or numbers.",
  "6. Reply in at most four short lines: what you put on the board, most valuable first, and that each waits on the board for me to keep or undo.",
].join("\n");
