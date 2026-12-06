// The product page in plain words: which lane a card sits in, its one sentence, its one
// data-backed signal, whether it's working, and what to ask Claude about it next.
// Pure functions over the workspace and the bet; no React.

import { writtenOnly } from "@core/claimtext.ts";
import type { ArchNode, AssetKind, Bet, Claim, NodeKind, NodeStatus, Reading, Workspace } from "@core/types.ts";
import { dateOf } from "@/lib/utils";

type Group = { kind: NodeKind; label: string | null };
type Column = { title: string; groups: Group[] };

// Four lanes, left to right: who buys (and what they want, in their words), where they find
// you, why it's true, and how they pay. A lane's first group is what "+ Add" makes.
export const COLUMNS: Column[] = [
  { title: "Who", groups: [{ kind: "audience", label: null }, { kind: "intent", label: "What they want" }, { kind: "competitor", label: "Who they'd pick instead" }] },
  { title: "Where", groups: [{ kind: "surface", label: null }, { kind: "partner", label: "Who could send them" }] },
  { title: "Proof", groups: [{ kind: "value", label: null }] },
  { title: "Pay", groups: [{ kind: "conversion", label: null }, { kind: "loop", label: "What brings the next one" }] },
];

// What the card tool places, by lane.
export const PLACEABLE: { kind: NodeKind; label: string }[] = COLUMNS.flatMap((col) => col.groups.map((g) => ({ kind: g.kind, label: g.label ? `${col.title}: ${g.label}` : col.title })));
// A kind's lane (left to right) and its group within the lane, for Tidy. Notes go to the right.
export const laneSlot = (k: NodeKind): [number, number] => {
  const col = COLUMNS.findIndex((c) => c.groups.some((g) => g.kind === k));
  return col < 0 ? [COLUMNS.length, 0] : [col, COLUMNS[col]?.groups.findIndex((g) => g.kind === k) ?? 0];
};
export const laneTitle = (col: number): string => COLUMNS[col]?.title ?? "Notes";
// The small tag on a card: only for a lane's side groups ("What they want"); where the main cards sit says it.
export const cardTag = (k: NodeKind): string => COLUMNS.flatMap((c) => c.groups.slice(1)).find((g) => g.kind === k)?.label ?? "";
// Which lane holds copy of each kind that belongs to no card (on a phone).
export const LANE_COPY: Record<string, AssetKind[] | undefined> = { Where: ["hero", "page", "post", "changelog"], Pay: ["pricing", "email"] };

// Only things you build have a build status. People, needs and promises don't.
const isBuilt = (k: NodeKind): boolean => k === "surface" || k === "conversion" || k === "loop";

export const BUILD_WORDS: Record<NodeStatus, string> = { live: "Live", building: "Being built", idea: "Idea" };

// What a status means on each kind.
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

// What the card itself says: your line about it, else what people should think.
export const sentence = (n: ArchNode): string => n.notes?.trim() || n.perception?.trim() || "";
export const lowerFirst = (s: string): string => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
export const upperFirst = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

// A reading that counts your own work (deploys, commits) says you're shipping, not that anyone came.
export const isActivity = (r: Reading): boolean => /deploy|commit|build|release|push|merge/i.test(r.label);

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

// Each fact sits on the promise it proves (two shared words or more, the most wins); the rest stay loose.
export function placeClaims(claims: Claim[], nodes: ArchNode[]): Map<string, Claim[]> {
  const values = nodes.filter((n) => n.kind === "value").map((n) => ({ id: n.id, w: words(`${n.label} ${n.notes ?? ""}`) }));
  const byNode = new Map<string, Claim[]>();
  for (const c of claims) {
    const cw = words(c.text);
    const scored = values.map((v) => ({ id: v.id, score: [...v.w].filter((w) => cw.has(w)).length })).filter((x) => x.score >= 2);
    const best = scored.sort((a, b) => b.score - a.score)[0];
    if (best) byNode.set(best.id, [...(byNode.get(best.id) ?? []), c]);
  }
  return byNode;
}

export const sourceOf = (c: Claim): string => {
  if (!c.anchor) return "your notes";
  if (c.anchor.kind !== "url") return c.anchor.path.split("/").pop() ?? c.anchor.path;
  try {
    return new URL(c.anchor.url).hostname;
  } catch {
    return c.anchor.url;
  }
};
export const proofWord = (c: Claim): string => (writtenOnly(c) ? "Only written in" : "Proven by");

// ------------------------------------------------------------------ the card's one signal

export type Signal = { kind: "number"; r: Reading; activity: boolean } | { kind: "text"; text: string; warn: boolean };

const UNCOUNTED: Partial<Record<NodeKind, string>> = { surface: "Nothing counts visits yet", conversion: "Nothing counts sign-ups yet", loop: "Nothing counts who it brings" };

const valueSignal = (proofs: Claim[]): Signal => {
  if (proofs.some((c) => c.status !== "verified")) return { kind: "text", text: "Changed since you checked", warn: true };
  const first = proofs[0];
  return { kind: "text", text: first ? `${proofWord(first)} ${sourceOf(first)}` : "Nothing on file proves it yet", warn: false };
};

export function signalOf(n: ArchNode, ws: Workspace, proofs: Claim[]): Signal | null {
  const r = ws.readings[n.id]?.[0];
  if (r) return { kind: "number", r, activity: isActivity(r) };
  if (isBuilt(n.kind) && n.status !== "live") {
    const where = n.status === "building" ? "Being built" : "Idea, not built yet";
    return n.kind === "conversion" ? { kind: "text", text: `${where}. Nobody can sign up yet.`, warn: true } : { kind: "text", text: where, warn: false };
  }
  if (n.kind === "value") return valueSignal(proofs);
  const saved = ws.evidence[n.id]?.length ?? 0;
  if (saved) return { kind: "text", text: `${saved} saved ${saved === 1 ? "find points" : "finds point"} to it`, warn: false };
  const text = UNCOUNTED[n.kind];
  return text ? { kind: "text", text, warn: false } : null;
}

// ------------------------------------------------------------------ "Is it working?"

const UNMEASURED: Record<NodeKind, string> = {
  audience: "Nothing they've said is saved.",
  intent: "Nothing shows how often people ask this.",
  surface: "Live. Nothing counts visits.",
  conversion: "Open. Nothing counts sign-ups.",
  loop: "Nothing counts who it brings in.",
  partner: "Nothing to measure until you work with them.",
  competitor: "An alternative buyers have.",
  value: "Not measured.",
  note: "Not measured.",
};

const readingWords = (r: Reading): string => {
  if (isActivity(r)) return `Counts your own ${r.label.toLowerCase()}, not people.`;
  if (r.before === null) return "Measured once. Nothing earlier to compare with.";
  if (r.value === r.before) return "Flat since the period before.";
  return `${r.value > r.before ? "Up" : "Down"} from ${r.before} the period before.`;
};

const proofWords = (proofs: Claim[]): string => {
  if (proofs.some((c) => c.status !== "verified")) return "Its proof changed since you checked.";
  if (proofs.length && proofs.every(writtenOnly)) return "Only your docs say it. No code shows it.";
  return proofs.length ? "True today. The quote below is what proves it." : "Can't tell. Nothing on file proves it yet.";
};

export function isWorking(n: ArchNode, ws: Workspace, proofs: Claim[]): string {
  const r = ws.readings[n.id]?.[0];
  if (r) return readingWords(r);
  if (isBuilt(n.kind) && n.status !== "live") {
    const base = n.status === "idea" ? "Not yet. It isn't built." : "Not yet. It's still being built.";
    return n.kind === "conversion" ? `${base} Nobody can sign up or pay through it.` : base;
  }
  if (n.kind === "value") return proofWords(proofs);
  const saved = ws.evidence[n.id]?.length ?? 0;
  if (saved) return `${saved === 1 ? "One saved find points" : `${saved} saved finds point`} to it. Nothing counts it.`;
  return UNMEASURED[n.kind];
}

// ------------------------------------------------------------------ asks, by what the card needs now

export type Ask = { label: string; ask: string };
export type NextStep = { text: string; primary: Ask; more: Ask[] };
type Ctx = { l: string; id: string; pass: string | undefined; by: string | null; measured: boolean; proven: boolean };

// Words Claude writes for me become a draft I approve, never text stuffed into a card.
const NOSEND = "Put the words in a draft I can read and approve: first add_signal (kind product, source_name \"claude\", a title saying what it's for), then draft_frame with that find and the right channel (post, page or email). Don't put the copy in the card's description, and don't send anything.";

const byHand = (c: Ctx): Ask => ({ label: "Take the first payments by hand?", ask: `Instead of building "${c.l}" now, how could I take the first sign-ups or payments by hand (a payment link, an invoice, a form)? Say exactly what to send and to whom, and whether that's enough until ${c.by ?? "the bet's deadline"}.` });
const needs = (c: Ctx, by = false) => (c.pass ? `, and your bet needs ${c.pass}${by && c.by ? ` by ${c.by}` : ""}` : "");

// A thing you build that isn't live: write a first version, or finish it.
const unbuilt = (n: ArchNode, c: Ctx): NextStep => {
  const pay = n.kind === "conversion" ? [byHand(c)] : [];
  if (n.status === "idea")
    return {
      text: n.kind === "conversion" ? `“${c.l}” isn't built. Nobody can get through it${needs(c)}.` : `“${c.l}” isn't built yet. Claude can write a first version for you to ship.`,
      primary: { label: "Write this for me", ask: `Write a first version of "${c.l}": read the code and the offer, then write what it should say or do, ready for me to ship. ${NOSEND} Then save one line on what you wrote as the brief for this card.` },
      more: [...pay, { label: "Is it worth building?", ask: `Is "${c.l}" worth building before ${c.by ?? "the bet's deadline"}? Weigh it against what's on the board, and say yes or no in one line, then why.` }],
    };
  return {
    text: n.kind === "conversion" ? `Nobody can get through “${c.l}” yet${needs(c, true)}. Build it, or handle the first few by hand.` : `Finish “${c.l}” and put it live.`,
    primary: { label: "What's left to finish?", ask: `Read the code behind "${c.l}" and list the smallest steps left to put it live, in order. Save it as the brief for this card.` },
    more: [...pay, { label: "Write the copy for me", ask: `Write the words for "${c.l}" (headline, one paragraph, the button), grounded in what the product really does. ${NOSEND}` }],
  };
};

const one = (text: string, label: string, ask: string): NextStep => ({ text, primary: { label, ask }, more: [] });

const NEXT: Record<NodeKind, (c: Ctx) => NextStep> = {
  surface: (c) =>
    c.measured
      ? { text: `See whether people who reach “${c.l}” go on to sign up.`, primary: { label: "Is it working?", ask: `Pull the latest numbers for "${c.l}" from the connected tools and tell me in one line if it's bringing people who sign up. Visits and sign-ups only, not deploys.` }, more: [{ label: "What would get more sign-ups here?", ask: `Read the code behind "${c.l}" and suggest the one change most likely to get more sign-ups. Say what to change and where.` }] }
      : { text: `Find out if anyone actually uses “${c.l}”.`, primary: { label: "Is it working?", ask: `Find out if anyone uses "${c.l}": check the connected tools for visits, and our finds for mentions. Put any number you find on this card.` }, more: [{ label: "What's broken here?", ask: `Look for errors or dead ends on "${c.l}" in the connected tools. Save each real problem as a find.` }] },
  conversion: (c) => one(`Find where people drop off before “${c.l}”.`, "Where do people drop off?", `Where do people drop off before or at "${c.l}"? Use the connected tools and the code, and put numbers on this card.`),
  loop: (c) => one(`Check whether “${c.l}” brings anyone in.`, "Is it bringing anyone in?", `Is "${c.l}" bringing new people in? Use the numbers we have and say what's missing to tell.`),
  audience: (c) => ({
    text: `Talk to five people in “${c.l}” this week and write down their exact words.`,
    primary: { label: "Find five to talk to", ask: `Find five real ${lowerFirst(c.l)} (or the places they talk) I could reach this week, from our finds and connected tools. Save each as a find. ${NOSEND}` },
    more: [
      {
        label: "What do they say, in their words?",
        ask: `Find what ${lowerFirst(c.l)} actually say about this problem, in their own words: from our finds, the connected tools (support inbox, email, notes) and public threads you judge relevant. For each real quote, call add_signal with the exact words as evidence, where it came from as source_name and source_url, then link_evidence to the card "${c.id}". Save only words a real person wrote or said, word for word: never your own summary, a count of emails, or a note about what you found. If nobody has said anything yet, save nothing and tell me where their words would come from. Then tell me in two lines what they keep saying.`,
      },
    ],
  }),
  intent: (c) => ({ text: `Make sure one page answers “${c.l}” in those words.`, primary: { label: "Do we answer this?", ask: `Do we have a page or place that answers "${c.l}" today? If not, say which page should, and what it should say.` }, more: [{ label: "Who else answers it?", ask: `Who else answers "${c.l}" for the same people? Add the ones that matter as alternatives.` }] }),
  value: (c) => (c.proven ? one(`Check “${c.l}” is still true in the product.`, "Is it still true?", `Check the promise "${c.l}" against the code and our facts. Is it still true? Say what backs it.`) : one(`Nothing on file proves “${c.l}”. Find the line in your code or docs that does.`, "Find proof", `Find where the code or docs prove "${c.l}", and propose it as a fact with the file it comes from.`)),
  competitor: (c) => one(`Write one line on why someone picks you over ${c.l}.`, "How are we different?", `How are we different from ${c.l}, in one line a buyer would repeat? Ground it in what our product really does.`),
  partner: (c) => one(`Write down why ${c.l} would care about you.`, "Write the first message for me", `Write the first message I'd send ${c.l} to work together: why they'd care, in their terms, and what I'd ask for. ${NOSEND}`),
  note: (c) => one("", "What should I do here?", `What should I do next about "${c.l}"?`),
};

// Claude's advised next step for this card wins over Tract's own guess; its buttons stay.
export function nextFor(n: ArchNode, ws: Workspace, bet: Bet | null, proofs: Claim[]): NextStep {
  const c: Ctx = { l: n.label.replace(/^["“]|["”]$/g, ""), id: n.id, pass: bet?.test?.pass, by: bet?.test?.by ? dateOf(bet.test.by) : null, measured: Boolean(ws.readings[n.id]?.length), proven: proofs.length > 0 };
  const guess = isBuilt(n.kind) && n.status !== "live" ? unbuilt(n, c) : NEXT[n.kind](c);
  const advised = ws.briefs[n.id]?.next;
  return advised ? { ...guess, text: `Claude advises: ${advised}` } : guess;
}

// What Claude is told to announce what shipped: these commits, as a changelog entry and a launch post.
export const shipAsk = (commits: { sha: string; subject: string }[]): string =>
  [
    `Announce what I shipped. These commits haven't been announced yet:`,
    ...commits.slice(0, 30).map((c) => `- ${c.sha} ${c.subject}`),
    `Read what they changed with git show (stat and the parts users see); skip anything users won't notice.`,
    `Call get_assets. Suggest the changelog with suggest_asset (asset_id "changelog", kind changelog, file "CHANGELOG.md" if it's new): today's date and what a user can now do, in one or two plain sentences, above the earlier entries. If a CHANGELOG.md already exists in the repo, keep its entries below the new one.`,
    `If one change is worth telling people about, also suggest one launch post with suggest_asset (a new asset_id like launch-<short-name>, kind post): what changed, who it's for, one proof stated as its fact says it, one ask, in the buyers' words from get_signals where they fit.`,
    `If a change makes a fact untrue, say which in your answer. Don't send or publish anything.`,
  ].join("\n");

// What Claude is told when an empty board asks it to draft one.
export const DRAFT_BOARD = "Draft our go-to-market board: read the code, the offer and the connected tools, then propose who we're for, what they need, where they'd find us, our promise and how they sign up. Keep it small and plain.";
