// Real-shaped data for the gallery, taken from tests/fixtures/strelva/strelva.tract: Strelva's
// board, facts, bet and copy, plus the states the app meets in use (Claude mid-run, a failed
// request, a long card, a queue of things waiting). Types come from @core, so a shape change
// breaks the gallery's build, not silently its look.

import { DRAFT_BOARD } from "../story/plain";
import type { AgentRequest, ArchNode, Asset, Bet, BoardChange, Claim, GateItem, Workspace } from "@core/types.ts";

const AT = "2026-12-01 22:06:34";

export const LONG_LABEL = "Agency owners who run fifty client sites on care plans and answer personally for every change";

export const nodes: ArchNode[] = [
  { id: "agency-owners", kind: "audience", label: "Agency owners", status: "live", notes: "Run 5-50 client sites and answer for every change.", at: [0, 0] },
  { id: "freelancers", kind: "audience", label: "Freelance developers", status: "live", at: [0, 110] },
  { id: "agents", kind: "audience", label: "Coding agents", status: "building", notes: "Claude Code", at: [0, 200], by: "claude" },
  { id: "is-my-site-ok", kind: "intent", label: "Is my client's site broken?", status: "live", at: [0, 320] },
  { id: "website-check", kind: "surface", label: "Free website check", status: "live", url: "https://strelva.com/website-check", audience: "agency-owners", perception: "It found real problems on my client's site in a minute.", agentReadable: true, at: [332, 0] },
  { id: "mcp-registry", kind: "surface", label: "MCP registry listing", status: "idea", at: [332, 140], by: "claude" },
  { id: "owner-approval", kind: "value", label: "Every change approved by its owner", status: "live", at: [664, 0] },
  { id: "waitlist", kind: "conversion", label: "Waitlist", status: "live", at: [996, 0] },
  { id: "via-referral", kind: "loop", label: "?via= referral", status: "live", notes: "Every approval link a client opens carries the agency's code.", at: [996, 110] },
  { id: "long", kind: "audience", label: LONG_LABEL, status: "idea", notes: "They lose a client the day an agent pushes something the owner never saw, and they know it, so today nothing ships without a call.", at: [0, 440] },
  { id: "note-1", kind: "note", label: "Ask Claude: is the website check what brings agencies, or the guides?", status: "idea", at: [1300, 0] },
];

export const claims: Claim[] = [
  {
    id: "approval",
    text: "Nothing goes live without the owner's yes on the exact version they saw",
    anchor: { kind: "phrase", raw: "DECISIONS.md#Nothing goes live without it", path: "DECISIONS.md", phrase: "Nothing goes live without it" },
    status: "verified",
    confirmedExcerpt: "The owner's yes is on the exact version they saw. Nothing goes live without it.",
    currentExcerpt: "The owner's yes is on the exact version they saw. Nothing goes live without it.",
  },
  {
    id: "check",
    text: "A change counts as done only when Strelva sees it live",
    anchor: { kind: "phrase", raw: "DECISIONS.md#A change is done only when Strelva sees it live", path: "DECISIONS.md", phrase: "A change is done only when Strelva sees it live" },
    status: "stale",
    confirmedExcerpt: "Prepared isn't done. A change is done only when Strelva sees it live.",
    currentExcerpt: "Prepared, approved, made, checked and recovered are separate states.",
  },
];

export const bet: Bet = {
  stage: "testing",
  says: "Agency owners will pay for every change approved by its owner",
  test: { by: "2027-01-15", pass: "3" },
  primary: "Paid workspaces",
  log: [{ on: "2026-11-20", stage: "testing", why: "Started the test." }],
};

const asset = (a: Partial<Asset> & Pick<Asset, "id" | "kind" | "title" | "body">): Asset => ({
  card: null,
  file: null,
  approved: null,
  published: null,
  suggested: null,
  hash: `h-${a.id}`,
  to: null,
  replies: [],
  delivered: null,
  gtm: "main",
  shown: { title: a.title, body: a.body },
  reads: `r-${a.id}`,
  values: [],
  lapsed: [],
  items: [],
  template: null,
  pr: null,
  ...a,
});

export const assets: Asset[] = [
  asset({ id: "hero", kind: "hero", card: "website-check", title: "Your agent builds it. Your client says yes.", body: "Strelva sits between your agent and each client's tools: the owner's yes, the live check and undo on every change." }),
  asset({ id: "launch-post", kind: "post", title: "", body: "We ran the free website check on 40 agency client sites last week. 31 had something broken the owner didn't know about.", suggested: { title: "", body: "31 of 40 agency client sites had something broken.", why: "Leads with what they'd find, in their words.", by: "claude", at: AT, stale: false } }),
  asset({ id: "pricing", kind: "pricing", title: "Pilot pricing, set with you", body: "", approved: null }),
  asset({ id: "welcome", kind: "email", title: "Your first approved change", body: "Hi Dana, your client approved the homepage change.", approved: { hash: "h-welcome", on: AT }, to: "dana@northwind.studio" }),
];

// Copy that's out, while an open alert says a fact in it no longer holds.
export const outUntrue: Asset = asset({ id: "launch-undo", kind: "post", title: "", body: "Every change Strelva makes can be undone in one click.", delivered: { via: "copied", on: AT, hash: "h-launch-undo" } });


export const history: BoardChange[] = [{ at: AT, by: "claude", why: "Added the agents lane: they read llms.txt before any person reads the site.", added: ["agents", "mcp-registry"], changed: ["website-check"], removed: [], kept: [] }];

const req = (r: Partial<AgentRequest> & Pick<AgentRequest, "id" | "asked" | "status">): AgentRequest => ({
  product: "strelva",
  branch: "",
  selection: ["website-check"],
  instruction: r.asked,
  progress: "",
  steps: [],
  agent: "Claude Code",
  response: "",
  createdAt: AT,
  costUsd: null,
  durationMs: null,
  model: "",
  ...r,
});

export const requests: AgentRequest[] = [
  req({ id: 1, asked: "Is the website check what brings agencies?", status: "done", steps: ["Reading the board", "Reading the code", "Reading Vercel"], response: "Yes for owners: 412 visits last week, 38 from agency domains. Freelancers come through the guides instead." }),
  req({ id: 2, asked: "Write the launch post", status: "running", steps: ["Reading the facts", "Writing the post"] }),
  req({ id: 3, asked: "Check the live page", status: "failed", response: "Couldn't reach strelva.com: the request timed out after 10 seconds." }),
];

// An ask with no agent connected to pick it up, and a draft waiting the same way.
export const unanswered: AgentRequest = req({ id: 5, asked: "What should I post this week?", status: "open", selection: [] });
export const draftWaiting: AgentRequest = req({ id: 6, asked: "Draft from the code", status: "open", selection: [], instruction: DRAFT_BOARD });

// Claude drafting an empty board, mid-way.
export const drafting: AgentRequest = req({ id: 4, asked: "Draft from the code", status: "running", selection: [], instruction: DRAFT_BOARD, progress: "Reading the README", steps: ["Reading the board", "Reading the README"] });

export const waiting: GateItem[] = [
  { id: "call-1", kind: "call", title: "Your test ends in 43 days: keep, test longer or kill it?", sub: "1 of 3 paid so far.", ref: null },
  { id: "copy-hero", kind: "copy", title: "Read the homepage hero before it goes out", sub: "Claude suggests new words.", ref: { asset: "hero" } },
  { id: "fact-check", kind: "fact", title: "Is “A change counts as done only when Strelva sees it live” still true?", sub: "DECISIONS.md changed since you checked.", ref: { claim: "check" } },
  { id: "find-7", kind: "find", title: "Someone on r/webdev asked how to let a client approve a change without a login, and whether any tool does that today", sub: "“We email screenshots and pray. There has to be a better way to get a yes on the exact version.”", ref: { signal: 7 } },
  { id: "fact-lost-undo", kind: "fact", title: "“Every change can be undone in one click” has no proof", sub: "Its proof is gone from the code.", ref: { claim: "undo" } },
  { id: "proposal-2", kind: "proposal", title: "Make it a rule: say “approve”, not “sign off”", sub: "You swapped it in 3 pieces of copy.", ref: { proposal: 2 } },
];

export const ws: Workspace = {
  product: "strelva",
  pages: [
    { id: "main", name: "Agencies first", cards: 19, bet: { says: "Agency owners pay for owner approval", stage: "testing", n: 1, of: 3, by: "2027-01-05", pass: "3 paying agencies", tally: [{ on: "2026-11-24", n: 1 }], start: "2026-11-20" }, offer: { promise: "Your agent builds it. Your client says yes.", price: "Pilot pricing, set with you", offer: "The owner's yes, the live check and undo on every change.", audiences: [{ id: "agency-owner", who: "Agency owners" }], own: [] } },
    { id: "agents-first", name: "Agents as the front door", cards: 14, bet: null, offer: { promise: "The safe way for an agent to change a client's site.", price: "$49 a month per agency", offer: "The owner's yes, the live check and undo on every change.", audiences: [{ id: "freelancer", who: "Solo developers" }], own: ["promise", "price", "audiences"] } },
  ],
  page: "main",
  file: "strelva.tract",
  subjects: [],
  architecture: {
    nodes,
    edges: [
      { from: "agency-owners", to: "is-my-site-ok" },
      { from: "is-my-site-ok", to: "website-check" },
      { from: "website-check", to: "owner-approval" },
      { from: "owner-approval", to: "waitlist" },
      { from: "via-referral", to: "agency-owners" },
    ],
  },
  history,
  evidence: {},
  lists: {},
  previews: [{ url: "https://strelva.com/website-check", title: "Free website check · Strelva", description: "Find what's broken on a client's site in a minute: links, forms, speed and what changed since last week.", image: null, fetchedAt: AT }],
  requests,
  readings: { "website-check": [{ nodeId: "website-check", label: "Visits", value: 412, period: "last 7 days", source: "Vercel", at: AT, before: 351, history: [180, 220, 205, 260, 300, 351, 412] }] },
  runner: "claude",
  briefs: { "website-check": { nodeId: "website-check", text: "It's the only place owners meet Strelva before an agency tells them about it.", agent: "Claude Code", at: AT } },
  bet,
  assets,
  threads: {},
  said: { "agency-owners": [{ id: 1, quote: "I answer for every change on 30 sites. I can't have an agent push something my client never saw.", source: "A call with Dana, Northwind Studio", url: null }] },
  unshipped: { commits: [{ sha: "a1b2c3d", subject: "Approval links carry the agency's referral code", at: AT }], problem: null },
  commitCheck: true,
  waiting,
  activity: [
    { id: 6, page: "main", at: AT, who: "Codex", kind: "board", said: "Added 3 cards to Where", cards: ["mcp-registry", "vercel-directory", "client-approval"], run: "r1" },
    { id: 5, page: "main", at: AT, who: "Vercel", kind: "number", said: "visits: 592 this week, up from 410", cards: ["website-check"], run: null },
    { id: 4, page: "main", at: AT, who: "you", kind: "board", said: "Changed “Agency owners”", cards: ["agency-owners"], run: null },
    { id: 3, page: "main", at: AT, who: "file", kind: "board", said: "The file changed outside Tract: moved 2 cards", cards: [], run: null },
  ],
  runs: [
    {
      id: "r1",
      agent: "Codex",
      prompt: "make agents the front door",
      startedAt: AT,
      lastAt: AT,
      thread: "",
      branch: "",
      endedAt: null,
      added: ["mcp-registry", "vercel-directory", "client-approval"],
      changed: [],
      removed: [],
      changes: [AT],
      settled: false,
      costUsd: null,
      lines: [{ id: 6, page: "main", at: AT, who: "Codex", kind: "board", said: "Added 3 cards to Where", cards: ["mcp-registry"], run: "r1" }],
    },
  ],
  checks: {
    status: "warn",
    checks: [{ id: "numbers", level: "warn", title: "2 live cards have nothing counting them", detail: "“Waitlist”, “?via= referral”. Connect a tool that counts them.", card: "waitlist", asset: null }],
    passed: ["Bet", "Copy", "Facts", "Links", "Frames"],
  },
  checkpoints: [{ id: 1, page: "main", name: "Before the pricing blitz", by: "you", at: AT, cards: 22 }],
  trusted: false,
  heat: { "website-check": 5, "agency-owners": 2 },
  results: {},
  betCount: null,
  countProposal: null,
  recentResults: [],
  pulls: { last: null, spent: 0, ceiling: 0.25 },
};

export const empty: Workspace = { ...ws, architecture: { nodes: [], edges: [] }, history: [], requests: [], assets: [], waiting: [], said: {}, readings: {}, briefs: {}, bet: null, activity: [], runs: [], checks: { status: "pass", checks: [], passed: ["Bet", "Copy", "Facts", "Links", "Numbers", "Frames"] }, checkpoints: [], heat: {} };
