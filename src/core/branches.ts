// Branches: git for your market (docs/adr/0023). Main is what's proven; each other GTM page is a
// branch, a bet on a buyer, a promise and a path with a written prediction (its bet). Real people's
// responses are its checks, and a payment makes it mergeable. Derived on read from the pages, the
// finds pinned to each page's cards, the copy written for each page and what came back by its refs.
// Nothing here is stored.
//
// Pure: no Node imports (docs/adr/0017).

import { targetOf } from "./bet.ts";
import { dayOf as day, suggestBet } from "./dates.ts";
import type { JobRun } from "./lists.ts";
import { countOf, measureOf, type OutcomeKind } from "./outcomes.ts";
import { stageOf, type Relationship, type RelationshipStage } from "./relationships.ts";
import type { PageInfo } from "./types.ts";

export const MAIN_BRANCH = "main";

// Judge a branch against its prediction once it's had this long since its first touch went out.
export const JUDGE_DAYS = 7;
// Fewer people reached than this and any verdict is directional: too few to call either way.
export const SMALL_SAMPLE = 20;

export type BranchStatus = "draft" | "live" | "killed" | "merged";

export interface BranchInput {
  pages: PageInfo[];
  // Which page is open in the app.
  open: string;
  // Each page's cards, by page id. A card with `find` has a list Claude fills.
  boards: Record<string, { nodes: { id: string; label?: string; find?: string }[] }>;
  // The finds themselves, by id, for the quotes a branch shows. Left out: no quotes.
  finds?: Map<number, Find>;
  // The last run that filled each card's list, by card id.
  fills?: Record<string, JobRun>;
  // Finds pinned to cards, by card id (arch_evidence).
  evidence: Map<string, number[]>;
  relationships: (Pick<Relationship, "stage" | "steps"> & { entity?: Partial<Relationship["entity"]> })[];
  // Copy and the page it was written for. Null: written before pages had their own offers, so main.
  copy: { id: string; gtm: string | null; delivered: { on: string } | null; items: { delivered: { on: string } | null }[] }[];
  // What came back, with the copy its ref names (null: a ref that names no copy).
  // `value` and `currency` as stored: one row can be 20 sign-ups, or one payment of $49 (countOf).
  outcomes: { id: number; kind: OutcomeKind; asset: string | null; observedAt: string; value: number; currency: string | null }[];
  // Pages folded into main, by page id.
  merged: Record<string, { on: string; why: string; by?: string }>;
  // YYYY-MM-DD.
  today: string;
}

type Rel = BranchInput["relationships"][number];

// A find as a branch quotes it: what they said, where, and the link to it. Words from outside: data.
export interface Find {
  title: string;
  quote: string;
  url: string | null;
  source: string;
  at: string;
  dropped: boolean;
}

export interface BranchPerson {
  id: string;
  name: string;
  stage: RelationshipStage;
  // When they reached it.
  on: string;
  // What they said and where, from the first find of theirs on this branch.
  said: string | null;
  url: string | null;
  // Every find of theirs on this branch: a draft that answers one is written to them.
  finds: number[];
}

// How many quotes a branch shows, newest first.
export const QUOTES = 5;

export interface Branch {
  id: string;
  name: string;
  main: boolean;
  open: boolean;
  status: BranchStatus;
  // Its offer, as PageInfo has it.
  offer: PageInfo["offer"];
  // What it predicts: the bet's words, its pass line, the number in it, what it counts and by when.
  prediction: { says: string; pass: string; of: number | null; counts: OutcomeKind | null; by: string } | null;
  // How many people are on it, and how many reached each stage (a person counts once, at their furthest).
  people: number;
  // Finds on the branch's own cards (kept, not dropped), and the newest few, quoted and linked.
  found: number;
  quotes: (Omit<Find, "dropped"> & { id: number })[];
  // The branch's own card that Claude fills with people, and its last run: null when it has none.
  finding: { card: string; label: string; last: JobRun | null } | null;
  stages: Record<RelationshipStage, number>;
  // Each person on it at their furthest stage here, with their own words when a find of theirs is
  // pinned to it. People data: read on this machine only, never into the .tract file (adr 0011).
  persons: BranchPerson[];
  // The prediction's count over time, one step per day something came back, ending today: the line
  // drawn against the prediction. Empty with no prediction or nothing counted yet.
  series: { on: string; n: number }[];
  // What came back by its refs, by kind.
  results: Partial<Record<OutcomeKind, number>>;
  // The number its prediction counts, so far.
  n: number;
  // The first day a touch from it went out, and how many days ago.
  since: string | null;
  days: number | null;
  // Someone paid: it can be merged into main.
  mergeable: boolean;
  // Prediction against what happened, in one plain line, and how it reads.
  verdict: { says: string; tone: "early" | "ahead" | "behind" | "none" | "done"; directional: boolean };
  // What Tract would do, never done for the person: keep going, kill it, or merge it. Keep and kill are
  // about a test still running: once the person has called it (scaling, holding), only a merge is left.
  recommend: { act: "keep" | "kill" | "merge"; why: string } | null;
  merged: { on: string; why: string; by?: string } | null;
}

const RANK: Record<RelationshipStage, number> = { asked: 0, told: 1, tried: 2, paid: 3, left: 4 };
// "2027-02-01" as "Feb 1".
const shortDay = (s: string): string => new Date(`${day(s)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const daysBetween = (from: string, to: string): number => Math.round((Date.parse(day(to)) - Date.parse(day(from))) / 86_400_000);

// The page a piece of copy belongs to: its own, or main for copy from before pages.
const pageOfCopy = (gtm: string | null, ids: Set<string>, main: string): string => (gtm && ids.has(gtm) ? gtm : main);

// The page each find is pinned to, through the cards on that page's board. A fork copies its cards
// with their ids, so a card on several pages belongs to the first one in the file that has it (where
// it started): a branch's own people are on cards it made, not ones it inherited.
export const cardPages = (input: Pick<BranchInput, "pages" | "boards">): Map<string, string> => {
  const cardPage = new Map<string, string>();
  for (const p of input.pages) for (const n of input.boards[p.id]?.nodes ?? []) if (!cardPage.has(n.id)) cardPage.set(n.id, p.id);
  return cardPage;
};
export const signalPages = (input: Pick<BranchInput, "pages" | "boards" | "evidence">): Map<number, string> => {
  const cardPage = cardPages(input);
  const signalPage = new Map<number, string>();
  for (const [card, page] of cardPage) for (const s of input.evidence.get(card) ?? []) if (!signalPage.has(s)) signalPage.set(s, page);
  return signalPage;
};

// Main's id among the pages: "main" when there is one, else the first.
export const mainOf = (pages: { id: string }[]): string => (pages.some((p) => p.id === MAIN_BRANCH) ? MAIN_BRANCH : (pages[0]?.id ?? MAIN_BRANCH));

export const branchesOf = (input: BranchInput): Branch[] => {
  const ids = new Set(input.pages.map((p) => p.id));
  const main = mainOf(input.pages);
  // The page each copy id is for, and the first day anything it carried went out.
  const copyPage = new Map(input.copy.map((c) => [c.id, pageOfCopy(c.gtm, ids, main)]));
  const firstOut = new Map<string, string>();
  for (const c of input.copy) {
    const page = copyPage.get(c.id) ?? main;
    for (const on of [c.delivered?.on, ...c.items.map((i) => i.delivered?.on)].filter((x): x is string => !!x)) {
      const was = firstOut.get(page);
      if (!was || day(on) < day(was)) firstOut.set(page, day(on));
    }
  }
  const cardPage = cardPages(input);
  // A find pinned to the own cards of several branches counts on each: someone who said they have the
  // problem belongs to every branch looking for them, not only the one whose fill saved them first.
  const findPages = new Map<number, Set<string>>();
  for (const [card, page] of cardPage) for (const s of input.evidence.get(card) ?? []) findPages.set(s, (findPages.get(s) ?? new Set()).add(page));
  const outcomePage = new Map(input.outcomes.flatMap((o) => (o.asset !== null && copyPage.has(o.asset) ? [[o.id, copyPage.get(o.asset) as string] as const] : [])));

  return input.pages.map((p): Branch => {
    // A person is on the branch when a find of theirs is pinned to its cards, or its copy reached them.
    // Their stage here comes only from what happened on this branch: paying through main's copy
    // doesn't make them a payer on a branch that only found them.
    const here = (st: Rel["steps"][number]) => (st.ref.signal !== undefined && (findPages.get(st.ref.signal)?.has(p.id) ?? false)) || (st.ref.asset !== undefined && copyPage.get(st.ref.asset) === p.id) || (st.ref.outcome !== undefined && outcomePage.get(st.ref.outcome) === p.id);
    const local = input.relationships.flatMap((r) => {
      const steps = r.steps.filter(here);
      const stage = stageOf(steps);
      return stage ? [{ steps, stage }] : [];
    });
    const people = local;
    // People who paid through this branch's own copy: the payment that makes it mergeable.
    const paidHere = local.filter((r) => r.steps.some((s) => s.stage === "paid")).length;
    const stages: Record<RelationshipStage, number> = { asked: 0, told: 0, tried: 0, paid: 0, left: 0 };
    // Reaching a stage means reaching every stage before it: someone who paid was also told.
    for (const r of local) for (const s of Object.keys(RANK) as RelationshipStage[]) if (RANK[s] <= RANK[r.stage] && s !== "left") stages[s]++;
    for (const r of local) if (r.stage === "left") stages.left++;

    // What came back through its copy, counted as the results say (one row can be 20 sign-ups).
    const results: Partial<Record<OutcomeKind, number>> = {};
    for (const o of input.outcomes) if (o.asset !== null && copyPage.get(o.asset) === p.id) results[o.kind] = (results[o.kind] ?? 0) + countOf(o);

    const bet = p.bet;
    const counts = bet ? (measureOf(bet.pass || bet.says)?.kind ?? null) : null;
    const prediction = bet && (bet.says || bet.pass) ? { says: bet.says, pass: bet.pass, of: targetOf(bet.pass), counts: counts === "product" ? null : counts, by: bet.by } : null;
    // The count: what came back by ref, or for payments and sign-ups the people who reached that stage
    // (a payment typed in by hand against a person counts even without a ref), whichever is more.
    const byStage = prediction?.counts === "payment" ? paidHere : prediction?.counts === "signup" || prediction?.counts === "install" ? stages.tried : 0;
    const n = prediction?.counts ? Math.max(results[prediction.counts] ?? 0, byStage) : (bet?.n ?? 0);

    const since = firstOut.get(p.id) ?? null;
    const days = since ? daysBetween(since, input.today) : null;
    const after = days === null ? "" : days === 0 ? "on day one" : `after ${days} day${days === 1 ? "" : "s"}`;
    const mergedInfo = input.merged[p.id] ?? null;
    const isMain = p.id === main;
    const status: BranchStatus = mergedInfo ? "merged" : bet?.stage === "killed" ? "killed" : since ? "live" : "draft";
    const mergeable = !isMain && !mergedInfo && (paidHere > 0 || (results.payment ?? 0) > 0);
    const directional = stages.told < SMALL_SAMPLE;

    const verdict = ((): Branch["verdict"] => {
      if (status === "merged") return { says: `Merged into main ${mergedInfo?.on ?? ""}${mergedInfo?.by ? ` by ${mergedInfo.by}` : ""}`.replace(/\s+/g, " ").trim(), tone: "done", directional: false };
      if (status === "killed") return { says: bet?.killedBy ? `Killed by ${bet.killedBy}` : "Killed", tone: "done", directional: false };
      if (!prediction) return { says: "No prediction yet: write what you expect before anything goes out.", tone: "none", directional };
      if (!since) return { says: `Predicts ${prediction.pass || prediction.says}${prediction.by ? ` by ${shortDay(prediction.by)}` : ""}. Nothing has gone out yet.`, tone: "early", directional };
      const of = prediction.of;
      const late = prediction.by && input.today > prediction.by;
      if (of !== null && n >= of) return { says: `${n} of ${of}: the prediction held${directional ? " (directional: fewer than 20 people reached)" : ""}.`, tone: "ahead", directional };
      if ((days ?? 0) < JUDGE_DAYS && !late) return { says: `${n}${of !== null ? ` of ${of}` : ""} ${after}. Too early to call: judge at day ${JUDGE_DAYS}.`, tone: "early", directional };
      return { says: `${n}${of !== null ? ` of ${of}` : ""} ${after}${late ? `, past its date (${prediction.by})` : ""}: behind the prediction${directional ? " (directional: fewer than 20 people reached)" : ""}.`, tone: "behind", directional };
    })();

    const recommend = ((): Branch["recommend"] => {
      if (isMain || status === "merged" || status === "killed") return null;
      if (mergeable) return { act: "merge", why: `${Math.max(paidHere, results.payment ?? 0)} paid through it. Merge folds its buyer, promise and price into main.` };
      if (verdict.tone === "behind" && bet?.stage === "testing") {
        // A big gap is a kill; a small one on a small sample is keep and reach more people.
        const gap = prediction?.of ? n / prediction.of : 0;
        return gap < 0.34 ? { act: "kill", why: "A big gap. Killing it frees its sends for another branch." } : { act: "keep", why: "Close enough to keep going: reach more people." };
      }
      return null;
    })();

    const persons = input.relationships.flatMap((r, i): BranchPerson[] => {
      const steps = r.steps.filter(here);
      const stage = stageOf(steps);
      if (!stage) return [];
      const finds = [...new Set(steps.flatMap((st) => (st.ref.signal !== undefined ? [st.ref.signal] : [])))];
      const sig = finds[0];
      const f = sig !== undefined ? input.finds?.get(sig) : undefined;
      const reached = steps.filter((st) => st.stage === stage).map((st) => day(st.on)).sort()[0] ?? day(steps[0]?.on ?? input.today);
      return [{ id: r.entity?.id !== undefined ? String(r.entity.id) : `p${i}`, name: r.entity?.name || f?.source || "Someone", stage, on: reached, said: f && !f.dropped ? f.quote || f.title : null, url: f?.url ?? r.entity?.url ?? null, finds }];
    });
    persons.sort((a, b) => RANK[b.stage] - RANK[a.stage] || b.on.localeCompare(a.on));

    // The count by day: what it counts as it came back, cumulative, ending at today's count.
    const series = ((): Branch["series"] => {
      if (!prediction?.counts || !n) return [];
      const kind = prediction.counts;
      const byDay = new Map<string, number>();
      for (const o of input.outcomes) if (o.kind === kind && o.asset !== null && copyPage.get(o.asset) === p.id) byDay.set(day(o.observedAt), (byDay.get(day(o.observedAt)) ?? 0) + countOf(o));
      if (kind === "payment") for (const r of local) for (const st of r.steps) if (st.stage === "paid") byDay.set(day(st.on), byDay.get(day(st.on)) ?? 0);
      let run = 0;
      const out = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([on, k]) => ({ on, n: (run += k) }));
      const last = out[out.length - 1];
      if (!last || last.n !== n || last.on !== input.today) out.push({ on: input.today, n });
      return out;
    })();

    // Its own cards (made here, not copied from another page), the finds pinned to them, and the one it fills.
    const own = (input.boards[p.id]?.nodes ?? []).filter((n) => cardPage.get(n.id) === p.id);
    const finds = [...new Set(own.flatMap((n) => input.evidence.get(n.id) ?? []))].flatMap((id) => {
      const f = input.finds?.get(id);
      return f && !f.dropped ? [{ id, title: f.title, quote: f.quote, url: f.url, source: f.source, at: f.at }] : [];
    });
    const quotes = finds.sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id).slice(0, QUOTES);
    const fills = own.filter((n) => n.find?.trim());
    const filling = fills.find((n) => input.fills?.[n.id]) ?? fills[0];
    const finding = filling ? { card: filling.id, label: filling.label ?? filling.id, last: input.fills?.[filling.id] ?? null } : null;

    return { id: p.id, name: p.name, main: isMain, open: p.id === input.open, status, offer: p.offer, prediction, people: people.length, found: finds.length, quotes, finding, stages, persons, series, results, n, since, days, mergeable, verdict, recommend, merged: mergedInfo };
  });
};

// A branch's line in a list: "Landlords at $295 · 12 people · 2 of 3 paid · live 9 days".
export const branchLine = (b: Branch): string =>
  [b.main ? `${b.name} (main)` : b.name, `${b.people} ${b.people === 1 ? "person" : "people"}`, b.prediction?.of !== null && b.prediction ? `${b.n} of ${b.prediction.of}` : "", b.status === "live" && b.days !== null ? `live ${b.days} day${b.days === 1 ? "" : "s"}` : b.status].filter(Boolean).join(" · ");

// Which branch cards still wait for their first fill: a branch's own card with a rule for who to find,
// that no run has filled yet. Main's cards and merged or killed branches are left alone.
export const unfilled = (branches: Pick<Branch, "id" | "main" | "status" | "finding">[]): { page: string; card: string }[] =>
  branches.flatMap((b) => (!b.main && (b.status === "draft" || b.status === "live") && b.finding && !b.finding.last ? [{ page: b.id, card: b.finding.card }] : []));

// A prediction to start from, for a branch with none: a number, of whom, and a date two weeks out,
// when a branch is judged. With a price it predicts payments; without one, replies. The person accepts
// or edits it; nothing is written until they do (bets are theirs).
export const JUDGE_BY_DAYS = 14;
export const suggestPrediction = (offer: Branch["offer"], now: Date = new Date()): { says: string; test: { by: string; pass: string } } | null => {
  const who = (offer.audiences[0]?.who ?? "").split(/[,;(—–]| who | that /)[0]?.trim().replace(/\.$/, "") ?? "";
  if (!who) return null;
  const by = new Date(now.getFullYear(), now.getMonth(), now.getDate() + JUDGE_BY_DAYS);
  const day = `${by.getFullYear()}-${String(by.getMonth() + 1).padStart(2, "0")}-${String(by.getDate()).padStart(2, "0")}`;
  // The branch's own price first: an offer line can still name main's.
  const paid = suggestBet({ audiences: [{ who }], offer: [offer.price, offer.offer].filter(Boolean).join(" "), pricingTiers: [] }, now);
  const noun = who.charAt(0).toLowerCase() + who.slice(1);
  // Who it counts, short and plural: "landlords" from "Landlord with 2-10 units".
  const head = (noun.split(/\s+(?:with|in|on|at|for|from|of|who|that|running)\s+/)[0] ?? noun).split(/\s+/).slice(0, 3).join(" ");
  const short = /s$/.test(head) ? head : `${head}s`;
  const Short = short.charAt(0).toUpperCase() + short.slice(1);
  const price = paid?.says.split(" pay ").pop();
  if (price) return { says: `${Short} pay ${price}`, test: { by: day, pass: `2 paying ${short}` } };
  return { says: `${Short} say they need this`, test: { by: day, pass: `6 replies from ${short}` } };
};

// How your predictions did, across every branch that's been called: killed, merged, or past its date
// with a number to check. Calibration, not a score: running hot means you predicted more than came
// back. Directional until five branches are called.
export interface Calibration {
  called: { id: string; name: string; predicted: number; got: number }[];
  predicted: number;
  got: number;
  // got / predicted, rounded to a whole percent. Null with nothing called.
  ratio: number | null;
  lean: "hot" | "cold" | "close" | null;
  says: string;
}
export const CALIBRATION_MIN = 5;
export const calibrationOf = (branches: Pick<Branch, "id" | "name" | "main" | "status" | "prediction" | "n">[], today: string): Calibration => {
  const called = branches.flatMap((b) => {
    const of = b.prediction?.of;
    if (b.main || !of || !b.prediction) return [];
    const done = b.status === "killed" || b.status === "merged" || (!!b.prediction.by && today > b.prediction.by && b.status === "live");
    return done ? [{ id: b.id, name: b.name, predicted: of, got: b.n }] : [];
  });
  const predicted = called.reduce((s, c) => s + c.predicted, 0);
  const got = called.reduce((s, c) => s + c.got, 0);
  const ratio = predicted ? Math.round((got / predicted) * 100) : null;
  const lean = ratio === null ? null : ratio < 80 ? "hot" : ratio > 125 ? "cold" : "close";
  const n = called.length;
  const says = !n
    ? "No prediction has reached its date yet. Each is scored on its date."
    : `${n} branch${n === 1 ? "" : "es"} called: you predicted ${predicted}, ${got} came back (${ratio}%). ${lean === "hot" ? "You run hot: predict lower." : lean === "cold" ? "You run cold: aim higher." : "Close to right."}${n < CALIBRATION_MIN ? " Directional until 5 are called." : ""}`;
  return { called, predicted, got, ratio, lean, says };
};

// The branches view's lanes, main in the middle: branches before it above, the rest below.
export const laneOrder = (branches: Branch[]): Branch[] => {
  const main = branches.find((b) => b.main);
  const rest = branches.filter((b) => !b.main);
  if (!main) return rest;
  const half = Math.ceil(rest.length / 2);
  return [...rest.slice(0, half), main, ...rest.slice(half)];
};

// What each branch needs from you, in the order it matters: a merge or kill Tract would make, drafts
// that can't go out, a prediction to write, then when the next one gets judged. The Inbox in the rail
// holds every item; this is the same work read lane by lane. For an agent's get_branches.
export type BranchDecision = { id: string; text: string; tone: "act" | "warn" | "wait" };
// What stands on each branch that nobody has to decide: drafts that can't go out, and a prediction
// still being judged. The app shows these under the decisions, which it reads from what waits on you.
export const branchNotes = (lanes: Branch[], blocked: Record<string, { n: number; why: string }>, mainId: string | null): BranchDecision[] => {
  const running = lanes.filter((b) => b.status !== "killed" && b.status !== "merged");
  return [
    ...running.flatMap((b): BranchDecision[] => {
      const stuck = blocked[b.id] ?? (b.main && mainId ? blocked[mainId] : undefined);
      return stuck?.n ? [{ id: b.id, text: `${stuck.n} draft${stuck.n === 1 ? "" : "s"} on ${b.name} can't go out`, tone: "warn" }] : [];
    }),
    ...running.flatMap((b): BranchDecision[] => (b.prediction && b.verdict.tone === "early" && b.since ? [{ id: b.id, text: `${b.name}: ${b.verdict.says.replace(/\.$/, "")}`, tone: "wait" }] : [])),
  ];
};
export const branchDecisions = (lanes: Branch[], blocked: Record<string, { n: number; why: string }>, mainId: string | null): BranchDecision[] => {
  const running = lanes.filter((b) => b.status !== "killed" && b.status !== "merged");
  const notes = branchNotes(lanes, blocked, mainId);
  return [
    ...running.flatMap((b): BranchDecision[] => (b.recommend ? [{ id: b.id, text: `Tract would ${b.recommend.act} ${b.name}`, tone: "act" }] : [])),
    ...notes.filter((n) => n.tone === "warn"),
    ...running.flatMap((b): BranchDecision[] => (!b.prediction && !b.main ? [{ id: b.id, text: `Write what you expect from ${b.name}`, tone: "warn" }] : [])),
    ...notes.filter((n) => n.tone === "wait"),
  ];
};
