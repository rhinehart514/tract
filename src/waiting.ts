// What needs the person, worked out in one place: the ranked list of what waits on them for one
// product, and each product's row in the weekly review with the one thing due. Nothing else
// asks for a click.

import { paceOf, paceWords, perWeek, primaryOf, startOf, targetOf, testEnded, type Pace } from "./core/bet.ts";
import { assetName, quoted, writtenOnly } from "./core/claimtext.ts";
import { isDraftNote, type Asset, type Bet, type Claim, type GateItem, type Offer, type PortfolioRow, type Proposal } from "./core/types.ts";
import { alertRef, openAlerts } from "./canvas/alerts.ts";
import type { AgentRequests } from "./canvas/requests.ts";
import type { Sql } from "./shared/sql.ts";
import type { Signals } from "./signal/index.ts";
import type { Readings } from "./signal/readings.ts";
import { unannounced } from "./truth/git.ts";
import { FactChange, type Truth } from "./truth/index.ts";
import { DELIVERED } from "./truth/assets.ts";
import { hookInstalled } from "./truth/start.ts";

export interface Reads {
  db: Sql;
  truth: Truth;
  signals: Signals;
  requests: AgentRequests;
  readings: Readings;
}

export const todayIso = (): string => new Date().toISOString().slice(0, 10);
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const firstSentence = (s: string): string => {
  const t = s.replace(/\s+/g, " ").trim();
  const end = /[.!?](\s|$)/.exec(t);
  return end ? t.slice(0, end.index + 1) : t;
};
// Kinds of find that are someone's words, or something the product itself saw.
const PEOPLE_KINDS = new Set(["person", "inbound", "community", "search", "product"]);

// The changelog's last publish date: commits since then are what nobody has heard about.
export const shippedSince = (r: Reads, product: string, assets: Asset[]) => unannounced(r.truth.repoOf(product), assets.find((a) => a.kind === "changelog" && a.published)?.published?.on ?? null);

// A call to make (the test's date passed, or it's been killed), or a bet to write.
const callItem = (bet: Bet): GateItem => {
  const pass = bet.test?.pass;
  const sub = bet.count ? `${bet.count.n} so far${pass ? `, against ${pass}` : ""}.` : `Nothing counted${pass ? ` against ${pass}` : ""}.`;
  return { id: "call", kind: "call", title: `The test ended ${day(bet.test?.by ?? "")}. Keep it or kill it?`, sub, ref: null };
};
const betItems = (bet: Bet | null, today: string): GateItem[] => {
  if (bet?.stage === "killed") return [{ id: "call", kind: "call", title: "You killed this", sub: [...bet.log].reverse().find((e) => e.stage === "killed")?.why ?? "", ref: null }];
  return [...(bet && testEnded(bet, today) ? [callItem(bet)] : []), ...(bet?.says ? [] : [{ id: "bet", kind: "bet" as const, title: "Write the bet", sub: "", ref: null }])];
};

// Words ready to go out, then words Claude wrote for you to read.
const copyItems = (assets: Asset[]): GateItem[] =>
  assets.flatMap((a): GateItem[] => {
    const ref = { asset: a.id };
    const sends = DELIVERED.has(a.kind);
    if (a.approved && !a.delivered && a.published?.hash !== a.hash) return [{ id: `copy-${a.id}`, kind: "copy", title: `${sends ? "Send" : "Publish"} ${assetName(a)}`, sub: sends ? "Approved" : `Approved · ${a.file ?? "no file chosen"}`, ref }];
    return a.suggested && !a.suggested.stale ? [{ id: `copy-${a.id}`, kind: "copy", title: `Read Claude's words for ${assetName(a)}`, sub: a.suggested.why, ref }] : [];
  });

// Claude's suggested fix to a fact, in words.
const fixItem = (offer: Offer, pr: Proposal & { kind: "fact" }, fix: FactChange): GateItem => {
  const words = quoted(fix.text ?? offer.claims.find((c) => c.id === fix.claim)?.text ?? "a fact that's no longer in the file");
  const path = fix.proof ? fix.proof.slice(0, fix.proof.indexOf("#")).trim() : "";
  const changes = path ? `Claude suggests: ${words} now proven by ${path}` : `Claude suggests new words: ${words}`;
  return { id: `proposal-${pr.id}`, kind: "proposal", title: fix.drop ? `Claude suggests dropping ${words}` : changes, sub: firstSentence(pr.rationale), ref: { proposal: pr.id, claim: fix.claim } };
};

const why = (c: Claim): string => {
  switch (c.status) {
    case "removed":
      return "Its proof is gone from the code.";
    case "stale":
      return "Its proof changed in the code.";
    case "verified":
    case "unverified":
      if (!c.anchor) return "Nothing in the code proves it.";
      return writtenOnly(c) ? "Only your docs say it." : "Tract couldn't check its proof.";
  }
};

// Facts nothing proves right now. While Claude's fix for a fact waits, the fix stands in for the
// fact: one thing to decide, not two. Fixes to a fact already gone from the file come last.
const factItems = (offer: Offer, proposals: Proposal[]): GateItem[] => {
  const fixes = new Map<string, GateItem[]>();
  for (const pr of proposals.filter((x): x is Proposal & { kind: "fact" } => x.kind === "fact").sort((a, b) => a.id - b.id)) {
    const parsed = FactChange.safeParse(pr.payload);
    if (parsed.success) fixes.set(parsed.data.claim, [...(fixes.get(parsed.data.claim) ?? []), fixItem(offer, pr, parsed.data)]);
  }
  const items = offer.claims.flatMap((c): GateItem[] => {
    const fix = fixes.get(c.id) ?? [];
    fixes.delete(c.id);
    if (c.status === "verified" || fix.length) return fix;
    // A fact with nothing left to point at can't be vouched for: it needs new proof, or to go.
    const lost = c.status === "removed" || !c.anchor;
    return [{ id: `${lost ? "fact-lost" : "fact"}-${c.id}`, kind: "fact", title: lost ? `${quoted(c.text)} has no proof` : `Is this true? ${quoted(c.text)}`, sub: why(c), ref: { claim: c.id } }];
  });
  return [...items, ...[...fixes.values()].flat()];
};

// Copy that's out and no longer true. An "out and outdated" flag ends once that copy has gone
// out again with new words.
const alertItems = (r: Reads, product: string, assets: Asset[]): GateItem[] => {
  const outNow = new Map(assets.map((a) => [a.id, a.published?.hash ?? a.delivered?.hash ?? ""]));
  return openAlerts(r.db, r.truth, product)
    .filter((al) => al.kind === "promise_vs_product" && [undefined, outNow.get(alertRef(al, "asset") ?? "")].includes(alertRef(al, "out")))
    .map((al) => ({ id: `alert-${al.id}`, kind: "alert", title: al.message, sub: "", ref: { asset: alertRef(al, "asset") } }));
};

// What you shipped that nobody's heard about, unless Claude is already announcing it.
const shipItems = (r: Reads, product: string, assets: Asset[]): GateItem[] => {
  const { commits } = shippedSince(r, product, assets);
  const announcing = r.requests.list(product).some((q) => (q.status === "running" || q.status === "open") && q.instruction.startsWith("Announce what I shipped")) || assets.some((a) => a.kind === "changelog" && a.suggested !== null);
  if (!commits.length || announcing) return [];
  const n = commits.length >= 50 ? "50+" : String(commits.length);
  return [{ id: "ship", kind: "ship", title: `Tell people what you shipped: ${n} ${commits.length === 1 ? "change" : "changes"}`, sub: `Latest: “${commits[0]?.subject ?? ""}”.`, ref: null }];
};

// What someone said that isn't pinned to a card or answered yet.
const findItems = (r: Reads, product: string): GateItem[] => {
  const pinned = new Set([...r.truth.evidence(product).values()].flat());
  return r.signals
    .signals({ product, status: "open" })
    .filter((x) => PEOPLE_KINDS.has(x.kind) && !isDraftNote(x) && !pinned.has(x.id))
    .slice(0, 8)
    .map((s) => ({ id: `find-${s.id}`, kind: "find", title: s.kind === "product" ? s.title : `“${(s.evidence || s.title).slice(0, 160)}”`, sub: s.sourceName, ref: { signal: s.id } }));
};

const proposalItem = (pr: Proposal): GateItem => ({ id: `proposal-${pr.id}`, kind: "proposal", title: pr.kind === "rule" ? `New rule: ${pr.payload.value}` : "A new promise or offer line", sub: pr.rationale, ref: { proposal: pr.id } });

// What waits on the person for one product, most pressing first.
export const waiting = (r: Reads, product: string, today = todayIso()): GateItem[] => {
  const offer = r.truth.offer(product);
  if (offer.bet?.stage === "killed") return betItems(offer.bet, today);
  const assets = r.truth.assets(product);
  const open = r.truth.proposals(product).filter((x) => x.status === "open");
  const brief = r.truth.briefs(product)[""];
  return [
    ...betItems(offer.bet, today),
    ...copyItems(assets),
    ...factItems(offer, open),
    ...alertItems(r, product, assets),
    ...shipItems(r, product, assets),
    ...findItems(r, product),
    ...open.filter((x) => x.kind !== "fact").map(proposalItem),
    // Setup is a to-do like any other, not a status light: once it's done it's gone.
    ...(hookInstalled(r.truth.repoOf(product)) ? [] : [{ id: "setup-commit-check", kind: "setup" as const, title: "Check facts on every commit", sub: "A commit that makes a fact untrue will stop.", ref: null }]),
    ...(brief?.next ? [{ id: brief.adopted ? "advice-taken" : "advice", kind: "advice" as const, title: brief.next, sub: brief.adopted ? "You took this advice" : "Claude's advice", ref: null }] : []),
  ];
};

// The one thing due on a product for the weekly review, or null.
const dueOf = (row: Omit<PortfolioRow, "due" | "pace">, pace: Pace | null, today: string): string | null => {
  const b = row.bet;
  if (b?.stage === "killed") return null;
  if (testEnded(b, today)) return `The test ended ${-(row.daysLeft ?? 0)}d ago. Keep, kill or scale?`;
  if (pace?.verdict === "passed") return "It passed. Keep and scale?";
  if (pace?.verdict === "behind") return `Behind pace: needs ${perWeek(pace.need ?? 0)} a week, getting ${perWeek(pace.rate ?? 0)}. Change the plan or the bet?`;
  if (row.factsToCheck) return `Check ${row.factsToCheck} fact${row.factsToCheck === 1 ? "" : "s"}`;
  return b?.says ? null : "Write the bet";
};

// How a testing bet is going, counted from the tool's reading when there is one.
const paceNow = (b: Bet | null, n: number | undefined, today: string): Pace | null => (b?.stage === "testing" ? paceOf({ n: n ?? b.count?.n ?? 0, of: targetOf(b.test?.pass), start: startOf(b), by: b.test?.by ?? "" }, today) : null);

// Every product as the weekly review sees it: its bet, its test, its number, what's due.
export const portfolio = (r: Reads, today = todayIso()): PortfolioRow[] =>
  r.truth.list().map((p): PortfolioRow => {
    const offer = r.truth.offer(p.id);
    const b = offer.bet;
    // The primary number is the reading whose label the bet names, if a tool measured it.
    const hit = primaryOf(b?.primary, Object.values(r.readings.latest(p.id)).flat());
    const pace = paceNow(b, hit?.value, today);
    const row = {
      product: p.id,
      name: p.name,
      bet: b,
      daysLeft: b?.test?.by ? Math.round((Date.parse(b.test.by) - Date.parse(today)) / 86_400_000) : null,
      primary: hit ? { label: hit.label, value: hit.value, before: hit.before, period: hit.period } : null,
      factsToCheck: offer.claims.filter((c) => c.status !== "verified").length,
    };
    return { ...row, pace: pace ? { verdict: pace.verdict, says: paceWords(pace) } : null, due: dueOf(row, pace, today) };
  });
