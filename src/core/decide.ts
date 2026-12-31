// What to decide first, across every product: one ranked list. Pure, so the portfolio home, a
// product's Inbox, the phone deck, `tract status` all read the same order and the
// same count.
//
// A decision ranks by two things:
// - What it unblocks. A test that has ended blocks the bet's whole call; a bet that has never been
//   counted can't show a chance of passing, so every line and odds on it waits; a fact only you can
//   vouch for blocks every page that states it, more so the more places say it. Telling people what
//   you shipped, or turning on a check, unblocks less.
// - How soon its bet ends. Of two equal decisions, the one whose bet ends first goes first; a test
//   that's already over is as soon as it gets.
// Ties keep the order they came in (each product's own order, then the products' order), so the
// list is stable as you work through it.

import { betMissing, betWritten } from "./betsentence.ts";
import type { Branch } from "./branches.ts";
import { writtenOnly } from "./claimtext.ts";
import { listedAt } from "./relationships.ts";
import { agentWord } from "./text.ts";
import type { BoardChange, Claim, GateItem, PageInfo } from "./types.ts";

export interface DecisionSource {
  product: string;
  name: string;
  // Days until the product's bet ends; negative once it's over; null with no date.
  daysLeft: number | null;
  items: GateItem[];
}

export interface Decision extends GateItem {
  product: string;
  name: string;
  score: number;
  // A group (groupDecisions): the decisions of one shape across several products, first things
  // first. The group itself has product "" and names how many products it spans.
  group?: Decision[];
  // What one action does for every product in the group, when that's safe to do at once (setup
  // only: never sending or approving words, docs/adr/0001 and 0010).
  batch?: BatchAction;
}

// Setup the person can do for many products in one step.
export const BATCH_ACTIONS = ["commit-check"] as const;
export type BatchAction = (typeof BATCH_ACTIONS)[number];

// Whether an item is a decision, so it counts in "Waiting on you". Setup (turning on the commit check,
// connecting the tool that counts a prediction) is a chore: it's listed with the checks, and never adds
// to a count. A change to the product that would count it is a decision: the person starts it.
// A group is what its members are: each shape holds only decisions or only chores (shapeOf).
export const isDecision = (t: Pick<GateItem, "kind" | "ref"> & { group?: Pick<GateItem, "kind" | "ref">[] }): boolean => (t.group ? t.group.some((m) => isDecision(m)) : t.kind !== "setup" && !(t.kind === "count" && t.ref?.change === undefined));

// Whole days from `today` to `by` (both YYYY-MM-DD); negative once it's passed.
export const daysLeftOf = (by: string | null | undefined, today: string): number | null => {
  if (!by) return null;
  const t = Date.parse(by.slice(0, 10));
  return Number.isNaN(t) ? null : Math.round((t - Date.parse(today)) / 86_400_000);
};

// A yes only the person can give (a fact no file can prove: a service, support hours, a review by
// a person) is asked for again after this many days. A fact the code proves never expires: the
// commit check re-reads it.
export const RECONFIRM_DAYS = 90;

// A verified fact you vouched for, with your yes older than RECONFIRM_DAYS on `today`: the days since.
export const reconfirmDue = (c: Claim, today: string): number | null => {
  if (c.status !== "verified" || !c.confirmedOn || !writtenOnly(c)) return null;
  const days = daysLeftOf(today, c.confirmedOn.slice(0, 10));
  return days !== null && days >= RECONFIRM_DAYS ? days : null;
};

// The decision that asks for it: kind "fact", its id `fact-again-<claim>`.
export const reconfirmItem = (c: Claim, days: number, places = 0): GateItem => ({
  id: `fact-again-${c.id}`,
  kind: "fact",
  title: `Still true? “${c.text}”`,
  sub: `You said yes ${Math.floor(days / 30)} months ago. Only you can vouch for it.${places > 1 ? ` Your copy says it in ${places} places.` : ""}`,
  ref: { claim: c.id },
  places,
});

// ------------------------------------------------------------------ an agent's changes, one item a run

const RUN = "run-";
const CHANGE = "change-at-";
// An agent's board changes waiting for Keep or Undo: the run's id, or the one change's time when it
// belongs to no run. Null for any other item.
export const agentWork = (t: Pick<GateItem, "id">): { run: string } | { at: string } | null => (t.id.startsWith(RUN) ? { run: t.id.slice(RUN.length) } : t.id.startsWith(CHANGE) ? { at: t.id.slice(CHANGE.length) } : null);

// "3 cards added, 1 changed", from the changes of one run read oldest first: a card added and then
// removed is nothing.
const didWords = (changes: BoardChange[]): string => {
  const added = new Set<string>();
  const changed = new Set<string>();
  const removed = new Set<string>();
  const lines = new Set<string>();
  for (const h of changes) {
    for (const c of h.added) added.add(c);
    for (const c of h.changed) if (!added.has(c)) changed.add(c);
    for (const c of h.removed) {
      changed.delete(c);
      if (!added.delete(c)) removed.add(c);
    }
    for (const l of h.lines ?? []) lines.add(l);
  }
  const parts = ([[added, "added"], [changed, "changed"], [removed, "removed"]] as const).flatMap(([s, w]) => (s.size ? [{ n: s.size, w }] : []));
  if (parts.length) return parts.map((p, i) => `${p.n}${i ? "" : p.n === 1 ? " card" : " cards"} ${p.w}`).join(", ");
  return lines.size ? `${lines.size} ${lines.size === 1 ? "line" : "lines"} drawn` : "The board changed";
};

// What agents changed on the board that nobody has kept or undone, one item per run: a run is judged
// as one, on however many branches it touched. `history` is newest first; `runs` names each run.
export const agentItems = (history: BoardChange[], runs: ReadonlyMap<string, { agent: string; prompt: string }>, branchName: (page: string) => string | null): GateItem[] => {
  const groups = new Map<string, BoardChange[]>();
  for (const h of history) {
    if (h.settled) continue;
    const id = h.run ? `${RUN}${h.run}` : `${CHANGE}${h.at}`;
    groups.set(id, [h, ...(groups.get(id) ?? [])]);
  }
  return [...groups].map(([id, changes]) => {
    const run = runs.get(changes[0]?.run ?? "");
    const on = [...new Set(changes.flatMap((h) => (h.page ? [branchName(h.page)] : [])).filter((x): x is string => x !== null))];
    const asked = (run?.prompt || changes.at(-1)?.why || "").trim();
    return {
      id,
      kind: "proposal",
      title: `Keep what ${agentWord(run?.agent ?? changes[0]?.by)} did? ${didWords(changes)}`,
      sub: [on.length ? `On ${on.join(" and ")}.` : "", asked ? `“${asked.length > 140 ? `${asked.slice(0, 138)}…` : asked}”` : ""].filter(Boolean).join(" "),
      ref: null,
    };
  });
};

// ------------------------------------------------------------------ what each branch waits on

// The branch an item belongs to when it names one: `bet-<page>`, `call-<page>`, `count-<page>`,
// `merge-<page>`. The open branch's own are "bet", "call" and "count".
export const branchOf = (t: Pick<GateItem, "id" | "kind">): string | null => (t.kind === "bet" || t.kind === "call" || t.kind === "count" ? (/^(?:bet|call|count|merge)-(.+)$/.exec(t.id)?.[1] ?? null) : null);

// The prediction to write, the test to call or the merge to make on main and each branch, one at a
// time each, whichever branch is open. A test is called once its date has passed, the date the person
// set: a kill Tract would make sooner is advice on the branch, not a decision, and once they keep it,
// scale it or move the date the call is gone.
export const branchItems = (pages: PageInfo[], open: string, branches: Pick<Branch, "id" | "recommend" | "verdict">[], today: string): GateItem[] =>
  pages.flatMap((p): GateItem[] => {
    const b = branches.find((x) => x.id === p.id);
    const id = (kind: "bet" | "call") => (p.id === open ? kind : `${kind}-${p.id}`);
    if (b?.recommend?.act === "merge") return [{ id: `merge-${p.id}`, kind: "call", title: `Merge ${p.name} into main?`, sub: b.recommend.why, ref: null }];
    const bet = p.bet && { says: p.bet.says, test: { by: p.bet.by, pass: p.bet.pass } };
    // A page nobody has put anything on is a blank sheet, not a version somebody is trying.
    if (!bet?.says && !p.cards && !p.offer.own.length && p.id !== open) return [];
    if (!bet?.says) return [{ id: id("bet"), kind: "bet", title: `Write the prediction for ${p.name}`, sub: "Without one, nothing says whether it worked.", ref: null }];
    if (!betWritten(bet)) return [{ id: id("bet"), kind: "bet", title: `Finish the prediction for ${p.name}`, sub: `Add ${betMissing(bet) ?? "the stop rule"}.`, ref: null }];
    if (p.bet?.stage === "testing" && bet.test.by < today) return [{ id: id("call"), kind: "call", title: `Keep or kill ${p.name}?`, sub: b?.verdict.says ?? "", ref: null }];
    return [];
  });

// How much a fact you vouch for weighs per place that states it, and the most that adds.
const PER_PLACE = 8;
const PLACES_CAP = 4;

// What each kind of decision unblocks, highest first.
const unblocks = (t: GateItem): number => {
  switch (t.kind) {
    case "call":
      return 100;
    case "bet":
      return 95;
    case "count":
      return 90;
    case "alert":
      return 85;
    case "copy":
      // Approved words waiting to go out come before Claude's words waiting to be read.
      return t.sub.startsWith("Approved") ? 65 : 60;
    case "fact":
      // One with nothing left to point at needs new proof or to go; one only you can vouch for
      // weighs more the more places state it.
      // A yes that's gone old weighs a little less than one never given.
      return t.id.startsWith("fact-lost-") ? 70 : (t.id.startsWith("fact-again-") ? 42 : 50) + PER_PLACE * Math.min(t.places ?? 0, PLACES_CAP);
    case "proposal":
      // Board changes are already in place, so keeping them blocks nothing.
      if (agentWork(t)) return 35;
      // Claude's fix to a fact stands in for the fact itself.
      return t.ref?.claim || t.ref?.proposals ? 70 : 55;
    case "find":
      // People asking about one thing, with their replies drafted, weigh like copy waiting to be read.
      return t.ref?.signals ? (t.ref.asset ? 62 : 50) : 45;
    case "change":
      // A pull request waiting on your merge is the lever already built; a proposal to start comes next.
      return t.title.startsWith("Waiting on your merge") ? 68 : t.title.startsWith("Change the product") ? 62 : 48;
    case "asked":
      // People who asked for what shipped: replies drafted for all of them weigh more than one piece of copy.
      // A suggestion from words alone weighs less than a find: nothing is drafted until you say so.
      return t.ref?.asset ? 66 : t.id.startsWith("maybe-shipped-") ? 44 : 58;
    case "person":
      // Someone answered you and waits for your word back: as pressing as copy waiting to be read.
      return 60;
    case "ship":
      return 40;
    case "setup":
      return 30;
    case "advice":
      return 25;
  }
};

// How soon the bet ends, 0 to 30: over is 30, 90 days or more (or no date) is 0.
const HORIZON = 90;
const soonness = (daysLeft: number | null): number => (daysLeft === null ? 0 : 30 * (1 - Math.min(Math.max(daysLeft, 0), HORIZON) / HORIZON));

export const scoreOf = (t: GateItem, daysLeft: number | null): number => Math.round((unblocks(t) + soonness(daysLeft)) * 10) / 10;

export const rankDecisions = (sources: DecisionSource[]): Decision[] =>
  sources
    .flatMap((s) => s.items.map((t) => ({ ...t, product: s.product, name: s.name, score: scoreOf(t, s.daysLeft) })))
    // Array.prototype.sort is stable: equal scores keep the order they came in.
    .sort((a, b) => b.score - a.score);

// One product's own list, in the same order the portfolio puts it.
export const rankItems = <T extends GateItem>(items: T[], daysLeft: number | null): T[] =>
  items
    .map((t) => ({ t, score: scoreOf(t, daysLeft) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.t);

// ------------------------------------------------------------------ finds, by what they ask about

// What someone said that waits for an answer, with the themes it was tagged with.
export interface OpenFind {
  id: number;
  kind: string;
  title: string;
  evidence: string;
  sourceName: string;
  themes: string[];
}

// A reply drafted for one or more finds: the copy's id, the finds it answers, and whether it's approved.
export interface DraftedReply {
  asset: string;
  replies: number[];
  approved: boolean;
}

const themeWords = (t: string): string => t.replace(/[-_]+/g, " ").trim();

// Finds as decisions. Two or more about the same theme are one decision ("8 people asked about
// pricing: replies drafted"), with their drafted replies inside, never one "Write a reply" each: a
// research run can't flood the list. Each find joins the biggest group it belongs to. Anything left
// stands alone, at most `alone` of them. `inside`: the drafts the groups hold, so their own "Read
// Claude's words" rows can go.
export const findDecisions = (finds: OpenFind[], drafts: DraftedReply[], alone = 8): { items: GateItem[]; inside: Set<string> } => {
  const count = new Map<string, number>();
  // Themes match whatever their case; each reads the way it was first written.
  const said = new Map<string, string>();
  for (const f of finds)
    for (const t of new Set(f.themes.map((x) => x.trim()).filter(Boolean))) {
      const k = t.toLowerCase();
      count.set(k, (count.get(k) ?? 0) + 1);
      if (!said.has(k)) said.set(k, t);
    }
  const groups = new Map<string, OpenFind[]>();
  const single: OpenFind[] = [];
  for (const f of finds) {
    const best = [...new Set(f.themes.map((x) => x.trim().toLowerCase()))].filter((t) => (count.get(t) ?? 0) >= 2).sort((a, b) => (count.get(b) ?? 0) - (count.get(a) ?? 0))[0];
    if (best) groups.set(best, [...(groups.get(best) ?? []), f]);
    else single.push(f);
  }
  // A theme left with one find (its others joined a bigger group) stands alone too.
  for (const [t, fs] of [...groups]) if (fs.length < 2) {
    groups.delete(t);
    single.push(...fs);
  }
  const inside = new Set<string>();
  const items: GateItem[] = [...groups]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([theme, fs]) => {
      const ids = fs.map((f) => f.id);
      const mine = drafts.filter((d) => d.replies.some((r) => ids.includes(r)));
      for (const d of mine) inside.add(d.asset);
      const covered = ids.filter((id) => mine.some((d) => d.replies.includes(id))).length;
      // The draft to open first: one still waiting for a yes, else the first.
      const open = mine.find((d) => !d.approved) ?? mine[0];
      const state = !covered ? "" : covered === ids.length ? ": replies drafted" : `: ${covered} of ${ids.length} replies drafted`;
      const first = fs[0];
      // A listing or a company's own site is about them: nobody there asked anything.
      const listed = fs.filter((f) => listedAt(f.sourceName)).map((f) => f.id);
      const asked = ids.length - listed.length;
      const about = themeWords(said.get(theme) ?? theme);
      const who = !listed.length ? `${ids.length} people asked about ${about}` : !asked ? `${ids.length} on file about ${about}` : `${asked} ${asked === 1 ? "person" : "people"} asked about ${about}, and ${listed.length} more ${listed.length === 1 ? "is" : "are"} on file`;
      return {
        id: `finds-${theme.replace(/[^a-z0-9]+/g, "-")}`,
        kind: "find" as const,
        title: `${who}${state}`,
        sub: first ? `“${(first.evidence || first.title).slice(0, 140)}”${first.sourceName ? ` · ${first.sourceName}` : ""}` : "",
        ref: { signals: ids, ...(listed.length ? { listed } : {}), theme, ...(open ? { asset: open.asset } : {}), ...(covered && covered < ids.length ? { undrafted: ids.filter((id) => !mine.some((d) => d.replies.includes(id))) } : {}) },
      };
    });
  // A find with a theme can be built on its own too: its theme rides along.
  for (const f of single.slice(0, alone)) {
    const theme = f.themes.map((x) => x.trim()).find(Boolean);
    items.push({ id: `find-${f.id}`, kind: "find", title: f.kind === "product" ? f.title : `“${(f.evidence || f.title).slice(0, 160)}”`, sub: f.sourceName, ref: { signal: f.id, ...(listedAt(f.sourceName) ? { listed: [f.id] } : {}), ...(theme ? { theme } : {}) } });
  }
  return { items, inside };
};

// ------------------------------------------------------------------ alike, across products

// A decision's shape: what deciding it means, whatever product, fact or words it's about. Two of the
// same shape are decided the same way.
export const shapeOf = (d: GateItem): string => {
  switch (d.kind) {
    case "bet":
      return d.title.startsWith("Finish") ? "bet-finish" : "bet";
    case "copy":
      return d.title.startsWith("Read") ? "copy-read" : d.title.startsWith("Send") ? "copy-send" : "copy-publish";
    case "fact":
      return d.id.startsWith("fact-lost-") ? "fact-lost" : d.id.startsWith("fact-again-") ? "fact-again" : "fact";
    case "proposal":
      return agentWork(d) ? "run" : d.ref?.claim ? "proposal-fact" : d.title.startsWith("New rule") ? "proposal-rule" : "proposal";
    case "find":
      return d.ref?.signals ? "finds" : "find";
    case "advice":
      return d.id === "advice-taken" ? "advice-taken" : "advice";
    case "person":
      return "person";
    case "setup":
      return d.id;
    case "change":
      return d.title.startsWith("Waiting on your merge") ? "change-merge" : d.title.startsWith("Couldn't prepare") ? "change-failed" : d.title.startsWith("Closed without merging") ? "change-closed" : "change";
    case "asked":
      return d.id.startsWith("maybe-shipped-") ? "asked-maybe" : "asked";
    case "call":
      return d.id.startsWith("merge-") ? "merge" : "call";
    case "count":
      return isDecision(d) ? "count-change" : "count";
    case "alert":
    case "ship":
      return d.kind;
  }
};

// What a group of each shape says, with how many there are.
const GROUP_TITLE: Record<string, (n: number) => string> = {
  call: (n) => `${n} predictions to keep or kill`,
  merge: (n) => `${n} branches to merge into main`,
  bet: (n) => `${n} predictions to write`,
  "bet-finish": (n) => `${n} predictions with no stop rule or date yet`,
  count: (n) => `${n} predictions to count for the first time`,
  "count-change": (n) => `${n} changes that would count a prediction`,
  run: (n) => `${n} agent runs to keep or undo`,
  "copy-read": (n) => `${n} drafts to read`,
  "copy-send": (n) => `${n} approved pieces to send`,
  "copy-publish": (n) => `${n} approved pieces to publish`,
  fact: (n) => `${n} facts to vouch for`,
  "fact-lost": (n) => `${n} facts with no proof`,
  "fact-again": (n) => `${n} facts to confirm again`,
  alert: (n) => `${n} pieces of copy say something no longer true`,
  ship: (n) => `${n} products shipped changes nobody has heard about`,
  asked: (n) => `${n} groups of people asked for what shipped`,
  "asked-maybe": (n) => `${n} things may have shipped what people asked for`,
  finds: (n) => `${n} topics people asked about`,
  find: (n) => `${n} things people said`,
  "proposal-fact": (n) => `${n} suggested fixes to facts`,
  "proposal-rule": (n) => `${n} suggested rules`,
  proposal: (n) => `${n} suggestions to accept or reject`,
  advice: (n) => `Claude has advice for ${n} products`,
  "advice-taken": (n) => `${n} pieces of advice you took`,
  change: (n) => `${n} changes to the product Claude can prepare`,
  "change-merge": (n) => `${n} pull requests waiting on your merge`,
  "change-failed": (n) => `${n} changes Claude couldn't prepare`,
  "change-closed": (n) => `${n} pull requests closed without merging`,
  "setup-commit-check": (n) => `${n} products: check facts on every commit`,
};
const BATCH: Record<string, BatchAction> = { "setup-commit-check": "commit-check" };

const namesLine = (names: string[]): string => {
  const shown = names.slice(0, 3);
  const more = names.length - shown.length;
  return more > 0 ? `${shown.join(", ")} and ${more} more` : shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : (shown[0] ?? "");
};

// The ranked list with decisions of one shape across two or more products folded into one, in the
// place of its first: "48 products: check facts on every commit". Each group holds its decisions,
// first things first, so nothing is lost and the count stays the same (flatDecisions). Alike
// decisions within one product stay as they are.
export const groupDecisions = (ranked: Decision[]): Decision[] => {
  const byShape = new Map<string, Decision[]>();
  for (const d of ranked) {
    if (d.group) continue;
    const k = shapeOf(d);
    byShape.set(k, [...(byShape.get(k) ?? []), d]);
  }
  const out: Decision[] = [];
  const done = new Set<string>();
  for (const d of ranked) {
    const k = shapeOf(d);
    const members = d.group ? [] : (byShape.get(k) ?? []);
    if (d.group || new Set(members.map((m) => m.product)).size < 2) {
      out.push(d);
      continue;
    }
    if (done.has(k)) continue;
    done.add(k);
    const products = [...new Map(members.map((m) => [m.product, m.name])).values()];
    const title = GROUP_TITLE[k]?.(k.startsWith("bet") || k === "call" || k.startsWith("count") || k === "merge" || k === "run" || k.startsWith("fact") || k.startsWith("copy") || k.startsWith("proposal") || k === "find" || k === "finds" || k.startsWith("asked") || k === "alert" || k === "advice-taken" || k.startsWith("change") ? members.length : products.length) ?? `${members.length} alike: ${d.title}`;
    out.push({
      id: `group-${k}`,
      kind: d.kind,
      title,
      // The products it spans, by name: how many is already beside it.
      sub: `${namesLine(products)}.`,
      ref: null,
      product: "",
      name: `${products.length} products`,
      score: d.score,
      group: members,
      ...(BATCH[k] ? { batch: BATCH[k] } : {}),
    });
  }
  return out;
};

// Every decision, with groups opened: the one count the menu, each Inbox and the home agree on.
export const flatDecisions = (ds: Decision[]): Decision[] => ds.flatMap((d) => d.group ?? [d]);

// The home after one product changed: its row and its decisions swapped for new ones, every other
// product's left as it was, then ranked and grouped again the same way. What the app does with one
// product's answer instead of reading the whole portfolio again.
export const withProduct = <R extends { product: string; name: string; daysLeft: number | null; bet: { stage: string } | null }>(home: { products: R[]; decisions: Decision[] }, product: string, row: R | null, source: DecisionSource | null): { products: R[]; decisions: Decision[] } => {
  const products = row ? home.products.map((r) => (r.product === product ? row : r)) : home.products.filter((r) => r.product !== product);
  const flat = flatDecisions(home.decisions);
  const sources: DecisionSource[] = products.map((r) =>
    r.product === product && source ? source : { product: r.product, name: r.name, daysLeft: r.bet?.stage === "testing" ? r.daysLeft : null, items: flat.filter((d) => d.product === r.product) },
  );
  return { products, decisions: groupDecisions(rankDecisions(sources)) };
};
