// Sentences the pane reader (src/core/panesaid.ts) is written against. The other half is in
// panes-heldout.ts: written at the same sitting, before the reader, and never tuned to.
// `panes`: each a kind, then the conditions on it, semantically: replied, !replied, paid, !paid, late,
// over:N, under:N, when:<today|week|lastweek|month|lastmonth|quarter|year|q1>, state:x, way:<in|out|limit>.
// `on`: "*" every business, "here" the one being looked at, or the ids named.

export interface Sentence {
  say: string;
  panes: string[];
  on?: "*" | "here" | string[];
  as?: string;
  group?: string;
  // Which pane, by kind, the others follow.
  lead?: string;
}

export const WRITTEN_AGAINST: Sentence[] = [
  { say: "a place to plan Q1: objectives beside the money and the people who replied", panes: ["goal", "money", "person replied"], lead: "goal" },
  { say: "show my objectives", panes: ["goal"] },
  { say: "overdue objectives", panes: ["goal late"] },
  { say: "goals by business", panes: ["goal"], group: "business" },
  { say: "list the approaches next to the evidence for them", panes: ["approach", "evidence"], lead: "approach" },
  { say: "everyone who replied", panes: ["person replied"] },
  { say: "people who haven't paid", panes: ["person !paid"] },
  { say: "show me money in this month", panes: ["money way:in when:month"] },
  { say: "what we spent, as a table", panes: ["money way:out"], as: "table" },
  { say: "spending over $500", panes: ["money way:out over:500"] },
  { say: "give me a dashboard of objectives, approaches and next moves", panes: ["goal", "approach", "next"], lead: "goal" },
  { say: "pull up drafts waiting on my yes", panes: ["waiting", "copy"] },
  { say: "offers and claims side by side", panes: ["offer", "fact"], as: "side" },
  { say: "the channel drawing for Kestrel", panes: ["system"], on: ["kestrel"] },
  { say: "put the flows beside what was done outside", panes: ["flow", "receipt"] },
  { say: "open authority and receipts across all businesses", panes: ["authority", "receipt"], on: "*" },
  { say: "see what's been learned", panes: ["lesson"] },
  { say: "a board of goals that are paused", panes: ["goal state:paused"], as: "steps" },
  { say: "objectives for Kestrel and Larkspur side by side", panes: ["goal"], on: ["kestrel", "larkspur"], as: "side" },
  { say: "a screen with revenue next to the people who paid", panes: ["money way:in", "person paid"] },
  { say: "numbers we've measured for every business", panes: ["system-step"], on: "*" },
  { say: "I want to see the running work and what it costs", panes: ["work state:running", "money way:out"] },
  { say: "set up a workspace with contacts, their replies and the drafts to them", panes: ["person replied", "copy"] },
  { say: "plays, as a table", panes: ["play"], as: "table" },
  { say: "money in and money out, against our budgets", panes: ["money way:in", "money way:out", "money way:limit"] },
  { say: "for each objective, the money and the people", panes: ["goal", "money", "person"], lead: "goal" },
  { say: "next steps across everything", panes: ["next"], on: "*" },
  { say: "replies from this week", panes: ["person replied when:week"] },
  { say: "waiting on me", panes: ["waiting"] },
  { say: "my customers over time", panes: ["person paid"], as: "timeline" },
  { say: "view the evidence", panes: ["evidence"] },
  { say: "drafts and posts not sent yet", panes: ["copy state:draft"] },
  { say: "experiments for Larkspur Works with their results", panes: ["approach", "change"], on: ["larkspur"] },
  { say: "track objectives due this quarter", panes: ["goal when:quarter"] },
  { say: "claims that aren't proven", panes: ["fact state:unproven"] },
  { say: "what went out under my permissions, grouped by business", panes: ["receipt", "authority"], group: "business" },
];

// These go where they go today: no panes.
export const NOT_A_PLACE: string[] = [
  "why did revenue fall",
  "how many people replied this month?",
  "Find 100 buyers",
  "Get to $5,000 MRR by March",
  "Improve conversion",
  "draft a reply to everyone who wrote in",
  "have an agent research the competitors",
  "Prepare for a meeting",
  "send the drafts",
  "Build a saved searches feature",
  "what should I charge for this",
  "Sell 10 kits by February",
];
