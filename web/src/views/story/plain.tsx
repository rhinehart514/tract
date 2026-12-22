// The product page in plain words: which column a card sits in, its one sentence,
// its one data-backed signal and what to ask Claude about it.
// Pure functions over the workspace, the offer and the bet; no React state.

import { hasStatus } from "@core/architecture.ts";
import { excerpt, unquote, writtenOnly } from "@core/claimtext.ts";
import type { Area, ArchNode, Bet, Claim, NodeKind, NodeStatus, Reading, Workspace } from "@core/types.ts";
import { cameBackWords, dayWords, OUTCOME_KINDS, shortLine, type Totals } from "@core/outcomes.ts";
import { leadOf } from "@core/noise.ts";
import { countShort } from "@core/lists.ts";
import { SECTIONS } from "@core/think.ts";

// A group: the kind of card it holds, its tag on a card ("Demand"), and its heading in the section.
export type Group = { kind: NodeKind; label: string | null; title: string };
// A section: its name, the question it answers, its pastel and its groups.
export type Column = { title: string; question: string; area: Area; groups: Group[] };

// Five sections, left to right, that cover a business and its market: where it can win (Market),
// why someone would choose it (Product), how the world meets it (Presence), how it reaches people
// (Distribution) and whether it's growing (Growth). A section's first group is what "+ Add" makes.
// The stored kinds don't change; this is only how they're laid out. Tidy frames each section, so
// a person can rename, merge or split them like any frame. Two groups aren't stored kinds: places
// off the product's own site are Distribution's Channels, and the bet heads Growth (ProductView).
// Titles and colours come from the board's sections in core, so arrange_board finds the same ones.
export const COLUMNS: Column[] = [
  { ...SECTIONS[0], question: "Where can we win?", groups: [{ kind: "audience", label: null, title: "People" }, { kind: "intent", label: "Demand", title: "Demand" }, { kind: "competitor", label: "Rival", title: "Rivals" }] },
  { ...SECTIONS[1], question: "Why choose us?", groups: [{ kind: "value", label: null, title: "Promises" }] },
  { ...SECTIONS[2], question: "How the world meets us", groups: [{ kind: "surface", label: null, title: "Pages" }] },
  { ...SECTIONS[3], question: "How we reach people", groups: [{ kind: "partner", label: null, title: "Partners" }, { kind: "loop", label: "Loop", title: "Loops" }] },
  { ...SECTIONS[4], question: "Is it growing?", groups: [{ kind: "conversion", label: null, title: "Steps" }] },
];

// Only things you build have a build status. People, needs and promises don't.
export const isBuilt = (k: NodeKind): boolean => k === "surface" || k === "conversion" || k === "loop";

export const BUILD_WORDS: Record<NodeStatus, string> = { live: "Live", building: "Being built", idea: "Idea" };

// What a status means on each kind, for reading Claude's suggested changes.
export const STATUS_IN_WORDS: Record<NodeKind, Record<NodeStatus, string>> = {
  audience: { idea: "Not reaching them yet", building: "Starting to reach them", live: "Reaching them" },
  competitor: { idea: "An alternative", building: "An alternative", live: "An alternative" },
  intent: { idea: "Not answered yet", building: "Partly answered", live: "Answered" },
  partner: { idea: "Not contacted", building: "Talking", live: "Working together" },
  value: { idea: "Not true yet", building: "Being made true", live: "True today" },
  surface: BUILD_WORDS,
  conversion: BUILD_WORDS,
  loop: BUILD_WORDS,
  note: { idea: "", building: "", live: "" },
};

export const NEW_LABEL: Record<NodeKind, string> = {
  audience: "New group of people",
  competitor: "New alternative",
  intent: "New need",
  surface: "New place",
  partner: "New partner",
  value: "New promise",
  conversion: "New sign-up step",
  loop: "New way people spread it",
  note: "Note",
};

// What an open card is, in the same words as Add: "Group of people", not the shape it's drawn as
// ("Person or company"). A group of buyers is a segment, not a person.
export const kindWord = (k: NodeKind): string => {
  const w = NEW_LABEL[k].replace(/^New /, "");
  return w.charAt(0).toUpperCase() + w.slice(1);
};

// What the card itself says: your line about it, else what people should think. Never a
// stock definition of the column; an empty card stays quiet until you write one.
export const sentence = (n: ArchNode): string => n.notes?.trim() || n.perception?.trim() || "";

export const lowerFirst = (s: string): string => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
export const upperFirst = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const dateOf = (iso: string, year = false): string =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) });

// A reading that counts your own work (deploys, commits) says you're shipping, not that anyone came.
export const isActivity = (r: Reading): boolean => /deploy|commit|build|release|push|merge/i.test(r.label);

export { hasStatus };

// ------------------------------------------------------------------ facts as proof

const STOP = new Set(["the", "and", "for", "with", "its", "their", "your", "every", "never", "only", "when", "that", "this", "they", "them", "what", "exact", "version", "saw"]);
const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/[^a-z\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !STOP.has(w))
      .map((w) => w.slice(0, 5)),
  );

// Each fact sits on the promise it proves; the rest stay loose.
export function placeClaims(claims: Claim[], nodes: ArchNode[]): { byNode: Map<string, Claim[]>; loose: Claim[] } {
  const values = nodes.filter((n) => n.kind === "value");
  const byNode = new Map<string, Claim[]>();
  const loose: Claim[] = [];
  for (const c of claims) {
    const cw = words(c.text);
    let best: { id: string; score: number } | null = null;
    for (const n of values) {
      const score = [...words(`${n.label} ${n.notes ?? ""}`)].filter((w) => cw.has(w)).length;
      if (score >= 2 && (!best || score > best.score)) best = { id: n.id, score };
    }
    if (best) byNode.set(best.id, [...(byNode.get(best.id) ?? []), c]);
    else loose.push(c);
  }
  return { byNode, loose };
}

export const sourceOf = (c: Claim): string => {
  if (!c.anchor) return "your notes";
  if (c.anchor.kind === "url") {
    try {
      return new URL(c.anchor.url).hostname;
    } catch {
      return c.anchor.url;
    }
  }
  return c.anchor.path.split("/").pop() ?? c.anchor.path;
};

export { excerpt, writtenOnly };
export const proofWord = (c: Claim): string => (writtenOnly(c) ? "Only written in" : "Proven by");


// ------------------------------------------------------------------ the card's one signal

export type Signal = { kind: "number"; r: Reading; activity: boolean } | { kind: "text"; text: string; warn: boolean };

// What came back by ref on the links in a card's copy, added up across its pieces; null when nothing did.
export function cardResults(n: Pick<ArchNode, "id">, ws: Pick<Workspace, "assets" | "results">): Totals | null {
  const all = ws.assets.flatMap((a) => {
    const r = a.card === n.id ? ws.results[a.id] : undefined;
    return r?.totals.outcomes ? [r.totals] : [];
  });
  if (!all.length) return null;
  const t: Totals = { n: Object.fromEntries(OUTCOME_KINDS.map((k) => [k, 0])) as Totals["n"], money: {}, first: null, last: null, outcomes: 0 };
  for (const x of all) {
    for (const k of OUTCOME_KINDS) t.n[k] += x.n[k] ?? 0;
    for (const [cur, v] of Object.entries(x.money)) t.money[cur] = (t.money[cur] ?? 0) + v;
    if (x.first && (!t.first || x.first < t.first)) t.first = x.first;
    if (x.last && (!t.last || x.last > t.last)) t.last = x.last;
    t.outcomes += x.outcomes;
  }
  return t;
}

export function signalOf(n: ArchNode, ws: Workspace, proofs: Claim[]): Signal | null {
  const r = leadOf(ws.readings[n.id]);
  if (r) return { kind: "number", r, activity: isActivity(r) };
  // Results that came back on the links in its copy count it as well as a tool's reading.
  const back = cardResults(n, ws);
  if (back) return { kind: "text", text: `${shortLine(back)} from its copy`, warn: false };
  if (isBuilt(n.kind) && n.status !== "live") {
    const where = n.status === "building" ? "Being built" : "Idea, not built yet";
    if (n.kind === "conversion") return { kind: "text", text: `${where}. Nobody can sign up yet.`, warn: true };
    return { kind: "text", text: where, warn: false };
  }
  if (n.kind === "value") {
    if (proofs.some((c) => c.status !== "verified")) return { kind: "text", text: "Changed since you checked", warn: true };
    const first = proofs[0];
    return { kind: "text", text: first ? `${proofWord(first)} ${sourceOf(first)}` : "Nothing on file proves it yet", warn: false };
  }
  const saved = ws.evidence[n.id]?.length ?? 0;
  if (saved) return { kind: "text", text: `${countShort(saved)} on its list`, warn: false };
  if (n.kind === "surface") return { kind: "text", text: "Nothing counts visits yet", warn: false };
  if (n.kind === "conversion") return { kind: "text", text: "Nothing counts sign-ups yet", warn: false };
  if (n.kind === "loop") return { kind: "text", text: "Nothing counts who it brings", warn: false };
  return null;
}

// ------------------------------------------------------------------ "Is it working?"

export function isWorking(n: ArchNode, ws: Workspace, proofs: Claim[]): string {
  const r = leadOf(ws.readings[n.id]);
  if (r) {
    if (isActivity(r)) return `Counts your own ${r.label.toLowerCase()}, not people.`;
    if (r.before === null) return "Measured once. Nothing earlier to compare with.";
    return r.value > r.before ? `Up from ${r.before} the period before.` : r.value < r.before ? `Down from ${r.before} the period before.` : "Flat since the period before.";
  }
  const back = cardResults(n, ws);
  if (back) return `${n.status === "live" ? "Live. " : ""}${cameBackWords(back)} came back on the links in its copy${back.first ? ` since ${dayWords(back.first)}` : ""}.`;
  if (isBuilt(n.kind) && n.status !== "live") {
    const base = n.status === "idea" ? "Not yet. It isn't built." : "Not yet. It's still being built.";
    return n.kind === "conversion" ? `${base} Nobody can sign up or pay through it.` : base;
  }
  if (n.kind === "value") {
    if (proofs.some((c) => c.status !== "verified")) return "Its proof changed since you checked.";
    if (proofs.length && proofs.every(writtenOnly)) return "Only your docs say it. No code shows it.";
    return proofs.length ? "True today. The quote below is what proves it." : "Can't tell. Nothing on file proves it yet.";
  }
  const saved = ws.evidence[n.id]?.length ?? 0;
  if (saved) return `${countShort(saved)} on its list. Nothing counts what they do yet.`;
  switch (n.kind) {
    case "audience":
      // "What they said" sits right under it and says so itself.
      return "";
    case "intent":
      return "Nothing shows how often people ask this.";
    case "surface":
      return "Live. Nothing counts visits.";
    case "conversion":
      return "Open. Nothing counts sign-ups.";
    case "loop":
      return "Nothing counts who it brings in.";
    case "partner":
      return "Nothing to measure until you work with them.";
    case "competitor":
      return "An alternative buyers have.";
    case "note":
      return "Not measured.";
  }
}

// ------------------------------------------------------------------ asks, by what the card needs now

export type Ask = { label: string; ask: string };
export type NextStep = { text: string; primary: Ask; more: Ask[] };

// Words Claude writes for me become a draft I approve, never text stuffed into a card.
const NOSEND = "Put the words in a draft I can read and approve: first add_signal (kind product, source_name \"claude\", a title saying what it's for), then suggest_asset with kind post, page or email, replies set to that find's id when it answers someone. Don't put the copy in the card's description, and don't send anything.";

// ------------------------------------------------------------------ four capabilities, on every card

// What an agent can do with any card: see what's real (Observe), find other ways to win (Explore),
// make a change (Execute) and put a number on it (Measure). Observe reads the card's own kind of
// reality; the other three are the same everywhere. Claude proposes; the person decides.
export type Capability = "observe" | "explore" | "execute" | "measure";
export const CAPABILITIES: { id: Capability; label: string }[] = [
  { id: "observe", label: "Observe" },
  { id: "explore", label: "Explore" },
  { id: "execute", label: "Execute" },
  { id: "measure", label: "Measure" },
];

// Each card says the four in its own verbs: what Claude would do for these people, this page,
// this step ("Find 5 to talk to", "Count sign-ups"). The capability underneath stays the same, so
// every card still has an Observe, an Explore, an Execute and a Measure. `channel` is a place off
// the product's own site (Distribution's Channels): a listing, a group, a newsletter.
// The ask that finds people for a buyer's card, by the name it goes by everywhere it's offered.
export const FIND_PEOPLE = "Find 5 to talk to";
// The ask that writes to the people a branch found. Every draft waits for the person's yes.
export const DRAFT_FIRST = "Draft first messages";
export const draftFirstAsk = (branch: string, card: string): string =>
  `Write a first message to each person found for the branch "${branch}" who has no draft yet, up to five. Use suggest_asset once per person, with card "${card}" and replies set to their find's id (get_signals has their words). A first message is their own words, or a pointer to them, and one question: no link, no pitch, no ref. Before writing for a community, read its rules (get_communities, record_community_rule); where it bans AI-written posts, write nothing and tell me, with two or three points I can put in my own words. Don't approve or send anything.`;
export function powersFor(n: ArchNode, channel = false): Record<Capability, Ask> {
  const l = unquote(n.label);
  const url = n.url && /^https?:\/\//.test(n.url) ? n.url : null;
  const NUMBER = `Record it on this card with record_reading. Never invent a number: if nothing counts it, say exactly what would.`;
  const explore = (what: string) => `List three ${what} we aren't trying, one line each, ranked by how much each would move the bet. Add the best one as an idea card linked to "${n.id}".`;
  const generic: Record<Capability, Ask> = {
    observe: { label: "Observe", ask: `Look at what's real about "${l}" today, from the code, the live pages and the connected tools. Three short lines on this card.` },
    explore: { label: "Explore", ask: explore(`different ways to win with "${l}"`) },
    execute: { label: "Execute", ask: `Make the one most useful change for "${l}" now: a change to the board, a draft (${NOSEND}), or a change to the product's code with propose_code_change, whichever fits. Say in one line what you did. Never send or publish anything.` },
    measure: { label: "Measure", ask: `Put a number on "${l}": find what measures it in the connected tools or the code and record it on this card. Visits, sign-ups, replies or revenue, never deploys. If nothing measures it, say exactly what would.` },
  };
  if (channel)
    return {
      observe: { label: "Check if it's live", ask: `Is "${l}" live${url ? ` at ${url}` : ""}? Look at it as a stranger would: are we listed or posted there, what does it say about us, and is anything out of date or broken? Three short lines on this card, with links.` },
      explore: { label: "Places like this", ask: explore(`places like "${l}" where the same people gather`) },
      execute: { label: "Draft the listing", ask: `Draft our listing or post for "${l}": read its rules first with get_channels, then write it in the words its readers use, true to what the product does. ${NOSEND}` },
      measure: { label: "Count what it brings", ask: `Count what "${l}" brings: visits and sign-ups that came from it (links with ?ref, the connected tools). ${NUMBER}` },
    };
  switch (n.kind) {
    case "audience":
      return {
        observe: { label: "What they're saying", ask: `Find where ${lowerFirst(l)} are and what they say about this problem, in their own words. For each real quote, call add_signal with the exact words, where it came from as source_name and source_url, then link_evidence to the card "${n.id}". Add the places they gather as cards linked to this one. Never your own summary.` },
        explore: { label: "Who else feels it", ask: explore(`groups close to ${lowerFirst(l)} who might feel this problem more`) },
        execute: { label: FIND_PEOPLE, ask: `Find five real ${lowerFirst(l)} (or the places they talk) I could reach this week, from our finds and connected tools. Save each with add_signal, card "${n.id}" and who they are as its entity (kind person, their name), so they show on this card and their branch. ${NOSEND}` },
        measure: { label: "Count them", ask: `How many ${lowerFirst(l)} are there, and how many have we reached? Use our finds, the connected tools and public sources you can cite. ${NUMBER}` },
      };
    case "intent":
      return {
        observe: { label: "Who asks this", ask: `Find where and how often people ask "${l}" (search, forums, communities). Put what you find on this card in short lines with links.` },
        explore: { label: "Other ways they ask", ask: explore(`other ways people ask for "${l}"`) },
        execute: { label: "Answer it", ask: `Do we have a page that answers "${l}" in those words? If not, write what it should say. ${NOSEND}` },
        measure: { label: "How often it's asked", ask: `How often do people ask "${l}"? Use search data, forum counts or the connected tools. ${NUMBER}` },
      };
    case "competitor":
      return {
        observe: { label: "What they promise", ask: `Read ${l}${url ? ` (${url})` : ""} as a buyer would: what they promise, their price, what changed lately. Put three short lines on this card, with links.` },
        explore: { label: "Where they're weak", ask: explore(`ways to win against ${l}`) },
        execute: { label: "Say how we differ", ask: `How are we different from ${l}, in one line a buyer would repeat? Ground it in what our product really does. ${NOSEND}` },
        measure: { label: "Size them up", ask: `Put numbers on ${l}: price, customers, reviews or traffic, from public sources you can cite. ${NUMBER}` },
      };
    case "value":
      return {
        observe: { label: "Is it true?", ask: `Check "${l}" against the code and our facts. Is it true today? Say what backs it, file and line.` },
        explore: { label: "Say it sharper", ask: explore(`sharper ways to say "${l}" in a buyer's words`) },
        execute: { label: "Find proof", ask: `Find where the code or docs prove "${l}", and propose it as a fact with the file it comes from.` },
        measure: { label: "Does it land?", ask: `Does "${l}" land with buyers? Find replies, sign-ups or results from the pages and copy that say it. ${NUMBER}` },
      };
    case "surface":
      return {
        observe: { label: "Read it fresh", ask: url ? `Read ${url} as a first-time visitor: what it says, what it promises, what's missing. Three short lines on this card.` : `Find where "${l}" lives and who is there. Put the link and one line on this card.` },
        explore: { label: "Other angles", ask: explore(`other angles for "${l}" (a headline, an offer, who it speaks to)`) },
        execute: { label: "Fix what's weak", ask: `Read the code behind "${l}" and make the one change most likely to get more sign-ups, with propose_code_change. Say in one line what you changed. Never publish anything.` },
        measure: { label: "Count visits", ask: `Count visits to "${l}" and how many go on to sign up, from the connected tools. Visits and sign-ups only, never deploys. ${NUMBER}` },
      };
    case "partner":
      return {
        observe: { label: "Who they reach", ask: `Find out who ${l} reaches and what they care about. Two short lines on this card, with links.` },
        explore: { label: "Partners like them", ask: explore(`partners like ${l} who reach the same people`) },
        execute: { label: "Write the first message", ask: `Write the first message I'd send ${l} to work together: why they'd care, in their terms, and what I'd ask for. ${NOSEND}` },
        measure: { label: "Count their reach", ask: `How many people does ${l} reach, and how many came to us from them? ${NUMBER}` },
      };
    case "conversion":
      return {
        observe: { label: "Where people stop", ask: `Where do people drop off before or at "${l}"? Use the connected tools and the code, and put what you find on this card.` },
        explore: { label: "Ways to get more", ask: explore(`ways to get more people through "${l}"`) },
        execute: { label: "Fix the biggest leak", ask: `Find the biggest leak at "${l}" in the code and fix it with propose_code_change. Say in one line what you changed. Never publish anything.` },
        measure: { label: "Count sign-ups", ask: `Count sign-ups through "${l}", this week and the week before, from the connected tools or the database. ${NUMBER}` },
      };
    case "loop":
      return {
        observe: { label: "Who it brings in", ask: `Who has "${l}" brought in so far, and from whom? Three short lines on this card.` },
        explore: { label: "Other ways to spread", ask: explore(`other ways people could spread the product like "${l}"`) },
        execute: { label: "Make sharing easier", ask: `Make "${l}" easier to pass on: the one change in the product's code that would do it, with propose_code_change. Say in one line what you changed.` },
        measure: { label: "Count who it brings", ask: `Count the people "${l}" brought in (links with ?ref, invites, the connected tools). ${NUMBER}` },
      };
    case "note":
      return generic;
  }
}

// Claude's advised next step for this card wins over Tract's own guess; its buttons stay.
export function nextFor(n: ArchNode, ws: Workspace, bet: Bet | null, proofs: Claim[]): NextStep {
  const guess = guessNext(n, ws, bet, proofs);
  const advised = ws.briefs[n.id]?.next;
  if (!advised) return guess;
  // What Claude advised is what the button does; the usual question moves beside it.
  const l = unquote(n.label);
  return {
    text: `Claude advises: ${advised}`,
    primary: { label: "Do this", ask: `On "${l}", you advised: ${advised} Do it now: read the code and the board first, make the change as a proposal I can keep or undo, and say in one line what you did. Don't send anything.` },
    more: [guess.primary, ...guess.more].slice(0, 2),
  };
}

function guessNext(n: ArchNode, ws: Workspace, bet: Bet | null, proofs: Claim[]): NextStep {
  const l = unquote(n.label);
  const pass = bet?.test?.pass;
  const by = bet?.test?.by ? dateOf(bet.test.by) : null;
  const measured = Boolean(ws.readings[n.id]?.length);

  // A sign-up or payment step that isn't live: the first few can go through you by hand.
  const byHand: Ask = { label: "Take the first payments by hand?", ask: `Instead of building "${l}" now, how could I take the first sign-ups or payments by hand (a payment link, an invoice, a form)? Say exactly what to send and to whom, and whether that's enough until ${by ?? "the bet's deadline"}.` };
  if (isBuilt(n.kind) && n.status === "idea") {
    const write: Ask = { label: "Write this for me", ask: `Write a first version of "${l}": read the code and the offer, then write what it should say or do, ready for me to ship. ${NOSEND} Then save one line on what you wrote as the brief for this card.` };
    return {
      text: n.kind === "conversion" ? `“${l}” isn't built. Nobody can get through it${pass ? `, and your bet needs ${pass}` : ""}.` : `“${l}” isn't built yet. Claude can write a first version for you to ship.`,
      primary: write,
      more: [...(n.kind === "conversion" ? [byHand] : []), { label: "Is it worth building?", ask: `Is "${l}" worth building before ${by ?? "the bet's deadline"}? Weigh it against what's on the board, and say yes or no in one line, then why.` }],
    };
  }
  if (isBuilt(n.kind) && n.status === "building") {
    return {
      text: n.kind === "conversion" ? `Nobody can get through “${l}” yet${pass ? `, and your bet needs ${pass}${by ? ` by ${by}` : ""}` : ""}. Build it, or handle the first few by hand.` : `Finish “${l}” and put it live.`,
      primary: { label: "What's left to finish?", ask: `Read the code behind "${l}" and list the smallest steps left to put it live, in order. Save it as the brief for this card.` },
      more: [...(n.kind === "conversion" ? [byHand] : []), { label: "Write the copy for me", ask: `Write the words for "${l}" (headline, one paragraph, the button), grounded in what the product really does. ${NOSEND}` }],
    };
  }
  switch (n.kind) {
    case "surface":
      return measured
        ? {
            text: `See whether people who reach “${l}” go on to sign up.`,
            primary: { label: "Is it working?", ask: `Pull the latest numbers for "${l}" from the connected tools and tell me in one line if it's bringing people who sign up. Visits and sign-ups only, not deploys.` },
            more: [{ label: "What would get more sign-ups here?", ask: `Read the code behind "${l}" and suggest the one change most likely to get more sign-ups. Say what to change and where.` }],
          }
        : {
            text: `Find out if anyone actually uses “${l}”.`,
            primary: { label: "Is it working?", ask: `Find out if anyone uses "${l}": check the connected tools for visits, and our finds for mentions. Put any number you find on this card.` },
            more: [{ label: "What's broken here?", ask: `Look for errors or dead ends on "${l}" in the connected tools. Save each real problem as a find.` }],
          };
    case "conversion":
      return {
        text: `Find where people drop off before “${l}”.`,
        primary: { label: "Where do people drop off?", ask: `Where do people drop off before or at "${l}"? Use the connected tools and the code, and put numbers on this card.` },
        more: [],
      };
    case "loop":
      return {
        text: `Check whether “${l}” brings anyone in.`,
        primary: { label: "Is it bringing anyone in?", ask: `Is "${l}" bringing new people in? Use the numbers we have and say what's missing to tell.` },
        more: [],
      };
    case "audience":
      return {
        text: `Talk to five people in “${l}” this week and write down their exact words.`,
        primary: { label: "Find five to talk to", ask: `Find five real ${lowerFirst(l)} (or the places they talk) I could reach this week, from our finds and connected tools. Save each with add_signal, card "${n.id}", so they show on this card. ${NOSEND}` },
        more: [
          {
            label: "What do they say, in their words?",
            ask: `Find what ${lowerFirst(l)} actually say about this problem, in their own words: from our finds, the connected tools (support inbox, email, notes) and public threads you judge relevant. For each real quote, call add_signal with the exact words as evidence, where it came from as source_name and source_url, then link_evidence to the card "${n.id}". Save only words a real person wrote or said, word for word: never your own summary, a count of emails, or a note about what you found. If nobody has said anything yet, save nothing and tell me where their words would come from. Then tell me in two lines what they keep saying.`,
          },
        ],
      };
    case "intent":
      return {
        text: `Make sure one page answers “${l}” in those words.`,
        primary: { label: "Do we answer this?", ask: `Do we have a page or place that answers "${l}" today? If not, say which page should, and what it should say.` },
        more: [{ label: "Who else answers it?", ask: `Who else answers "${l}" for the same people? Add the ones that matter as alternatives.` }],
      };
    case "value":
      return proofs.length
        ? {
            text: `Check “${l}” is still true in the product.`,
            primary: { label: "Is it still true?", ask: `Check the promise "${l}" against the code and our facts. Is it still true? Say what backs it.` },
            more: [],
          }
        : {
            text: `Nothing on file proves “${l}”. Find the line in your code or docs that does.`,
            primary: { label: "Find proof", ask: `Find where the code or docs prove "${l}", and propose it as a fact with the file it comes from.` },
            more: [],
          };
    case "competitor":
      return {
        text: `Write one line on why someone picks you over ${l}.`,
        primary: { label: "How are we different?", ask: `How are we different from ${l}, in one line a buyer would repeat? Ground it in what our product really does.` },
        more: [],
      };
    case "partner":
      return {
        text: `Write down why ${l} would care about you.`,
        primary: { label: "Write the first message for me", ask: `Write the first message I'd send ${l} to work together: why they'd care, in their terms, and what I'd ask for. ${NOSEND}` },
        more: [],
      };
    case "note":
      return { text: "", primary: { label: "What should I do here?", ask: `What should I do next about "${l}"?` }, more: [] };
  }
}

// What Claude is told to announce what shipped: in the shared kernel, so a test holds it under the cap.
export { shipAsk } from "@core/asks.ts";

// What Claude is told when an empty board asks it to draft one (`tract start` asks the same).
export { DRAFT_BOARD } from "@core/asks.ts";
