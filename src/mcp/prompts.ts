// What an agent is told when it starts a product, runs the weekly review, or
// announces a ship. The same words serve the /mcp__cofork__start, /mcp__cofork__status
// and /mcp__cofork__ship slash commands and the app's "Start from a repo".

import { START_CHECKS, START_GOAL } from "../core/started.ts";

// Starting a product is a goal and the checks that say it's done (docs/done.md, "A goal, not a
// script"), not a fixed list of steps: the agent picks its path, and get_checks with `started` says
// what's still missing. The checks' words come from src/core/started.ts, so the prompt and the
// check can't drift apart.
export const startGoal = (dir?: string): string =>
  [
    `Set up Cofork for the repo ${dir ? `at ${dir}` : "in the current directory"}. The person is new to go-to-market: keep every word plain.`,
    `The goal: ${START_GOAL}`,
    "Done when all of these hold:",
    ...START_CHECKS.map((c) => `- ${c.says}`),
    "get_checks with started: true runs these checks and lists what's missing, in plain lines; run it whenever you want to know where you are, and stop when it says done.",
    "What helps, in any order:",
    `- Read the code first: what a user can really do, the pricing code, sign-up. A vibe-coded repo's README is often a template that says nothing about the product, and its landing page often claims more than the code does (big numbers, certifications, AI, integrations that are a TODO). Never invent facts.`,
    `- start_product${dir ? ` with dir "${dir}"` : ""} writes the .tract file from your draft: name, promise, who pays, what they get and what it costs, 1-3 audiences, 3-6 facts, each with proof path#phrase from the code. If the product charges, one fact per price, proven where that price appears. If the repo already has a .tract file, get_offer and look (kind card) show it, and propose_offer_change and propose_claim_change fill what's empty.`,
    "- propose_architecture puts the first cards up (look, kind card, first): who it's for, what they need in their words, where they'd find it (pages that exist as live with their real address, ideas as idea), the promise, how they sign up.",
    "- A landing-page claim the code doesn't back is flagged in the notes of the card it's about (propose_architecture): name the claim and say what the code does instead.",
    "- branch_from_main starts a branch that changes one thing (buyer, promise or price), only where the code, docs or notes make it plausible. Name it in two or three plain words; its find says who to look for in the words they'd write (\"landlords asking how to chase late rent\"), never the product's own words.",
    "- propose_product with line says what the product does today and what it could turn into, once you've read the code. It waits for the person's yes.",
    "- If the person's other products (look, then get_offer on one) sell to one buyer, this one does too unless the code clearly says otherwise.",
    "Never write a branch's prediction, confirm a fact, approve, send or merge: those are the person's.",
    "When it's done, tell the person to run `cofork open`. Then, in at most three short lines: what you drafted (main and its branches), the landing claims you flagged, and what waits on them, starting with each branch's prediction (a number, of whom, by a date).",
  ].join("\n");

export const STATUS_STEPS = [
  "Run my weekly go-to-market review across every product.",
  "Call look with no `at`, then for each product look with kind \"version\" and kind \"waiting\". For each product that isn't killed, give one line: its name, keep, kill or scale, and the number or fact behind the call. A product whose test date has passed without meeting its pass line is a kill unless something real says otherwise; one that passed is a hold; scale only what keeps growing.",
  "Say how a test is going with its chance of passing and its count, as its version words it (\"about 1 in 8 chance of reaching 10 by Jan 20, 3 so far\"), never a straight-line projection. When it says too early to tell, say that. A missed checkpoint is the person's own stop rule: name it.",
  "For the product the person is in (match the current directory), also look at its changes and breaks, get_signals for new finds, and look with kind \"copy\".",
  "Then: what waits for my yes, and the one next move across the whole portfolio most likely to bring sign-ups, with where to say yes.",
  "At most ten short plain lines in total. Never recommend more than one next move.",
].join("\n");

export const SHIP_STEPS = [
  "Announce what I just shipped in this repo.",
  "1. See what changed: run git log -1 and git diff HEAD~1 (or the staged diff if nothing is committed yet). Skip it if the change is invisible to users and say so.",
  "2. Call get_offer for the product's promise, facts and rules about words, and get_channels for where it can go.",
  "3. Call look with kind \"copy\". Suggest the changelog entry with suggest_asset (asset_id \"changelog\", kind changelog): today's date and what a user can now do, in one or two plain sentences, above the earlier entries. No internal names. If the change alters what the homepage hero or pricing says, suggest new words for those too.",
  "4. Suggest one launch post with suggest_asset (a new asset_id like launch-<short-name>, kind post): what changed, who it's for, one proof stated the way its fact says it, one ask. Use the buyers' own words from get_signals where they fit. Follow the voice rules. Suggest each piece once: the person accepts or rejects it in the Cofork app, and nothing publishes until they approve it.",
  "5. If the change makes any fact untrue or adds a new thing worth claiming, say which, in plain words. Don't edit facts yourself.",
  "6. Reply in at most four lines: the changelog line, that the suggestions wait in Cofork, and any fact to fix.",
].join("\n");

export const THINK_STEPS = [
  "Think with me on this product.",
  "1. begin_run with \"Think it through\", then look at the product, get_asks, and look with kind \"fact\" and kind \"card\".",
  "2. Openings first: something people asked for that a proven fact already answers and nothing says. At most three.",
  "3. Then conflicts: copy against a fact, the promise against what people ask, the bet against the numbers. At most three.",
  "4. Then drift: recent changes (kind \"change\") that serve nothing on the bet. Ask whether it's a new intent or a detour. At most two.",
  "Keep each with say, is \"think\", about the address it's about. Never invent asks, facts or numbers. end_run when done.",
  "5. Reply in at most four short lines: what you found, most valuable first, and the one thing you'd do.",
].join("\n");
