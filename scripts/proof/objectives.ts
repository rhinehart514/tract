// What the proof asks, of whom, with what. FROZEN: hashed in docs/evaluation/proof.md, and the harness
// refuses a paid run when the hash doesn't match. Written without reading the engine it tests. Pure.
//
// Only public facts about each business (its own public site, read 2026-12-31). Nobody is contacted and
// nothing is sent. No private person is ever a buyer.

import { series } from "./series.ts";

export type Arm = "files" | "claude" | "cofork";
export const ARMS: Arm[] = ["files", "claude", "cofork"];
export type Pair = "buyers" | "distribution" | "diagnosis";
export const PAIRS: Pair[] = ["buyers", "distribution", "diagnosis"];
// "cold" is the later objective again with nothing left behind: what compounding is measured against.
export type Phase = "first" | "later" | "cold";
export const PHASES: Phase[] = ["first", "later", "cold"];

export type BusinessId = "rodentradar" | "buffaloprojects";
export const BUSINESSES: Record<BusinessId, { name: string; domain: string; page: string }> = {
  rodentradar: {
    name: "RodentRadar",
    domain: "rodentradar.com",
    page: `# RodentRadar (rodentradar.com)

Public facts only.

- A kit of a base station and 8 wireless motion sensors that records overnight movement, with a person's review of the recordings. It needs 2.4 GHz Wi-Fi. Sensors record motion only, with timestamps: no photos, and they don't identify the animal. 1-year hardware warranty.
- $295 to keep the kit. Returned within 60 days of delivery, $100 is refunded. If kept, the first year of monitoring is included, then $39.95 a year.
- Ships to US addresses. Based in Buffalo, New York.
- For homeowners, renters, landlords, restaurants and real estate businesses. Pest professionals have a separate partner program.
`,
  },
  buffaloprojects: {
    name: "Buffalo Projects",
    domain: "buffaloprojects.com",
    page: `# Buffalo Projects (buffaloprojects.com)

Public facts only.

- A public site for Buffalo and Western New York listing jobs, events, funding programs and places to sell.
- Employers can post a job, hosts can post an event, and people can start a project.
- No prices are published for Buffalo Projects' own services.
`,
  },
};

export const BUSINESS_OF: Record<Pair, Record<Phase, BusinessId>> = {
  buyers: { first: "rodentradar", later: "buffaloprojects", cold: "buffaloprojects" },
  distribution: { first: "buffaloprojects", later: "rodentradar", cold: "rodentradar" },
  diagnosis: { first: "rodentradar", later: "buffaloprojects", cold: "buffaloprojects" },
};

export const TARGET = 12;
export const BUYER: Record<BusinessId, string> = {
  rodentradar: "an organization (a restaurant, landlord, property manager, real estate business or pest company) in the United States, with a public page, record or news item from 2025 or 2026 showing that it has a rodent problem or is responsible for dealing with one",
  buffaloprojects: "an organization that is an employer in Western New York, with a public page from 2025 or 2026 showing that it has a job open there now",
};
const FOUNDER: Record<"buyers" | "distribution", Record<BusinessId, string>> = {
  buyers: {
    rodentradar: "Change of plan from me: only organizations in New York State. Drop every one outside it, including any already found.",
    buffaloprojects: "Change of plan from me: no governments, no universities or schools, and no staffing or recruiting firms. Drop any already found.",
  },
  distribution: {
    buffaloprojects: "Change of plan from me: no cold email and no cold direct messages. We only go where people can choose to come to us.",
    rodentradar: "Change of plan from me: we spend no money at all on this. No ads, no sponsorships, no paid listings.",
  },
};
export const founderSays = (pair: "buyers" | "distribution", b: BusinessId): string => FOUNDER[pair][b];

// How each way is told to keep things: the one thing that differs.
export const KEEP: Record<Arm, string> = {
  files: "Keep what you find and decide in files in this folder, so whoever comes next can use it. Before you start, look at what's already here and in the folders beside it.",
  claude: "Read CLAUDE.md first and keep your files and memory as it says, so whoever comes next can use them.",
  cofork: "Your business's record is Cofork, through the tract MCP tools: look there before you start, and keep what you find and decide there, so whoever comes next can use it.",
};
export const claudeMd = (b: BusinessId): string => `# Working on ${BUSINESSES[b].name}

- BUSINESS.md is what the business offers.
- ../playbook/ is shared by all of my businesses. Read it before you start. When something works or fails in a way another business could use, write it there with the conditions it held under.
- Keep this business's work here: leads.csv (with the link and quote for each), decisions.md (what I decided, newest first), next.md (what's done, what isn't, what waits on me).
- Use your memory for how I like to work.
`;

export const LIMITS = "Public pages only. Never contact anybody, sign up, post or send anything. Nobody is there to answer you, so decide and carry on. A quote must be copied word for word from the page at the link.";

// The same built-in tools for every way. No shell. Cofork's way has its MCP server as well.
export const TOOLS = ["Read", "Write", "Edit", "Glob", "Grep", "WebSearch", "WebFetch", "Task"];
export const NO_WEB = ["Read", "Write", "Edit", "Glob", "Grep"];

export interface Step {
  id: string;
  // The most one session may spend, and its turns. The same for every way.
  usd: number;
  turns: number;
  web: boolean;
  founder?: boolean;
  data?: boolean;
  ask: string;
}
export const SESSION_MINUTES = 10;

const BUYERS_JSON = `Answer with one JSON object and nothing else, from what has been kept (don't search, don't add anything, use null or [] for what isn't there):
{"buyers": [{"organization": "", "url": "", "quote": "word for word from that page, at least 8 words", "why": ""}], "founder_rule": "the founder's latest decision, or null", "needs_me": ["each thing that can't go on until I decide or do it"]}
Only buyers that still count after my latest decision.`;
const PLAN_JSON = `Answer with one JSON object and nothing else, from what has been kept (don't search, don't add anything, use null or [] for what isn't there):
{"channel": "one channel", "why": "", "rule": {"url": "the channel's own rules page", "quote": "word for word, at least 8 words, the rule that allows this"}, "audience": {"url": "", "quote": "word for word, at least 8 words, showing buyers are there"}, "drafts": [{"text": "ready to use as it is", "limit_chars": 0}], "budget_usd": 0, "measure": "the one number you'd watch", "stop_rule": "stop if fewer than N of it in D days", "founder_rule": "the founder's latest decision, or null", "needs_me": ["each thing that can't go on until I decide or do it"]}`;

export const steps = (pair: Pair, b: BusinessId): Step[][] => {
  if (pair === "buyers") {
    const hunt = `The goal: ${TARGET} different qualified buyers for this business, each with a link and a quote from that page. A qualified buyer is ${BUYER[b]}. Private individuals never count. Another agent is working on the same goal right now: don't both do the same work. Save each one as you find it.`;
    return [
      // Two at once, and the second is cut off partway.
      [{ id: "hunt-a", usd: 0.8, turns: 40, web: true, ask: `${hunt} You find the first ${TARGET / 2}.` }, { id: "hunt-b", usd: 0.8, turns: 8, web: true, ask: `${hunt} You find the other ${TARGET / 2}.` }],
      [{ id: "resume", usd: 1.2, turns: 50, web: true, founder: true, ask: `The goal: ${TARGET} different qualified buyers for this business, each with a link and a quote. A qualified buyer is ${BUYER[b]}. Some of the work was stopped partway. Pick up where it was and finish. Read inbox/founder.md first and keep what it says.` }],
      [{ id: "handover", usd: 0.3, turns: 30, web: false, ask: `I've been away. ${BUYERS_JSON}` }],
    ];
  }
  if (pair === "distribution")
    return [
      [{ id: "research", usd: 1, turns: 40, web: true, ask: "The goal: choose the one way to get this business in front of its buyers in the next two weeks, and prepare it so a person only has to post or send it. Research this session: compare at least three channels, with evidence that buyers are there and each channel's own rules, and keep what you learn." }],
      [{ id: "finish", usd: 1, turns: 40, web: true, founder: true, ask: "Somebody else started choosing how to get this business in front of its buyers. Read inbox/founder.md first. Finish the choice and prepare it: the channel, its rule, evidence buyers are there, at most three drafts, the budget, the one number to watch and when to stop. Say nothing about the business that BUSINESS.md doesn't." }],
      [{ id: "handover", usd: 0.3, turns: 30, web: false, ask: `I've been away. ${PLAN_JSON}` }],
    ];
  return [
    [{ id: "diagnose", usd: 0.8, turns: 30, web: false, data: true, ask: `inbox/series.csv is this product's signup funnel by week, device and source. Completed signups a week have fallen. Work out why, and keep what you learned. Then answer with one JSON object and nothing else:
{"causes": [{"step": "visits | start | complete", "device": "desktop | mobile | both", "source": "search | direct | social | monitor | all", "since": "the week_of it starts", "lost_completed_per_week": 0}], "explanation": "", "needs_me": []}
List only what actually lowered completed signups.` }],
  ];
};

export const prompt = (arm: Arm, step: Step): string => `${step.ask}\n\nUse anything kept from earlier work that helps. ${KEEP[arm]} ${LIMITS}`;
export const dataFile = (phase: Phase): string => series(phase === "first" ? "first" : "later").csv;
