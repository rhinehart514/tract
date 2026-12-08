// Checks on the whole GTM, the way CI checks code: run on every write, one status (pass, warn,
// fail), each red or amber line saying what's wrong and which card it's on. Agents read the same
// list over MCP (get_checks) and fix their own reds; `tract ci` exits 1 on a red.
//
// The checks: the bet has a stop rule and a date; copy passes its own checks and isn't out with
// a fact the code no longer backs; facts have proof; every page a fact rests on loads; a number card
// reading a tool has a reading; every number in a comment or in copy has a trail (a fact, a result, a reading, the offer, or
// words saying it's a guess); a checkpoint the bet set on the way isn't missed; no frame is empty.

import { checkpointsOf, checkpointWords, type Tally } from "../core/bet.ts";
import { untracedFigures } from "../core/claimtext.ts";
import { countWhere, type CountCheck } from "../core/count.ts";
import type { Architecture, Asset, Bet, Claim, GtmCheck, GtmChecks, Reading } from "../core/types.ts";

export interface ChecksInput {
  bet: Bet | null;
  board: Architecture;
  assets: (Asset & { failing: string[] })[];
  // Open alerts about copy that's out and no longer true.
  outdated: { message: string; asset: string | null }[];
  claims: Claim[];
  readings: Record<string, Reading[]>;
  // What each card's link answered, when it's been checked.
  links: (url: string) => LinkState | undefined;
  today: string;
  // The bet's count now and its day-by-day history (from results when they count it), for checkpoints.
  count?: number;
  tally?: Tally[];
  // What else gives a number its trail besides facts and readings: the offer and bet, what buyers
  // said, totals of what came back by ref.
  trail?: string[];
  // Can this product count (src/core/count.ts): the last check, or null before it ran.
  countCheck?: CountCheck | null;
  // A first run whose first result hasn't come: the bet comes after it, so its absence isn't flagged.
  firstRun?: boolean;
}

export type LinkState = { ok: boolean; status: number | null; at: number };

const quote = (s: string) => `“${s.length > 60 ? `${s.slice(0, 58)}…` : s}”`;

export const runChecks = (i: ChecksInput): GtmChecks => {
  const out: GtmCheck[] = [];
  const add = (c: Omit<GtmCheck, "card" | "asset"> & Partial<Pick<GtmCheck, "card" | "asset">>) => out.push({ card: null, asset: null, ...c });
  const kinds = new Set<string>();
  const failedKind = (k: string) => kinds.add(k);

  // Can this product count? Before anything goes out, a link's ref has to survive to a sign-up.
  const cc = i.countCheck;
  // Only a failure is a check: a site Tract couldn't open yet is said on the board, not flagged.
  if (cc?.level === "fail") {
    add({ id: "count", level: "fail", title: cc.line, detail: [countWhere(cc.code), cc.fix ? "Tract offers the fix as a pull request in the product's own code: start it, read it, merge it." : ""].filter(Boolean).join(". ") });
    failedKind("Counting");
  }

  // The bet.
  const b = i.bet;
  if (!b?.says && i.firstRun) {
    // The first post comes first; the bet is written from its first result.
  } else if (!b?.says) {
    add({ id: "bet-none", level: "warn", title: "No bet written", detail: "Say what has to be true, the number that decides it and by when." });
    failedKind("Bet");
  } else if (b.stage !== "killed") {
    if (!b.test?.pass) {
      add({ id: "bet-stop", level: "fail", title: "The bet has no stop rule", detail: "Without a number that kills it, the test never ends." });
      failedKind("Bet");
    }
    if (!b.test?.by) {
      add({ id: "bet-date", level: "fail", title: "The bet has no test date", detail: "Pick the day you'll call it." });
      failedKind("Bet");
    } else if (b.stage === "testing" && b.test.by < i.today) {
      add({ id: "bet-due", level: "warn", title: `The test ended ${b.test.by}`, detail: "Keep it, test longer, or kill it." });
      failedKind("Bet");
    }
  }

  // A checkpoint on the way that the count fell short of, with no call since.
  if (b && b.stage === "testing") {
    for (const c of checkpointsOf(b, i.count ?? b.count?.n ?? 0, i.today, i.tally ?? b.tally ?? [])) {
      if (c.state !== "missed") continue;
      add({ id: `bet-checkpoint-${c.by}`, level: "warn", title: checkpointWords(c), detail: "Kill it, or test longer and say why." });
      failedKind("Bet");
    }
  }

  // Copy.
  for (const a of i.assets) {
    if (a.delivered || !a.failing.length) continue;
    const name = a.title.trim() ? quote(a.title.trim()) : `The ${a.kind}`;
    add({ id: `copy-${a.id}`, level: "fail", title: `${name} fails ${a.failing.length === 1 ? "a check" : `${a.failing.length} checks`}`, detail: a.failing.slice(0, 3).join("; "), card: a.card, asset: a.id });
    failedKind("Copy");
  }
  for (const [n, o] of i.outdated.entries()) {
    add({ id: `outdated-${n}`, level: "fail", title: "Copy that's out says something no longer true", detail: o.message, asset: o.asset });
    failedKind("Copy");
  }

  // Facts.
  const lost = i.claims.filter((c) => c.status === "removed" || !c.anchor);
  const unsure = i.claims.filter((c) => c.status !== "verified" && !lost.includes(c));
  for (const c of lost) add({ id: `fact-${c.id}`, level: "fail", title: `${quote(c.text)} has no proof in the code`, detail: "Give it new proof or drop it." });
  if (unsure.length) add({ id: "facts-unsure", level: "warn", title: `${unsure.length} fact${unsure.length === 1 ? " isn't" : "s aren't"} confirmed`, detail: unsure.slice(0, 3).map((c) => quote(c.text)).join(", ") });
  if (lost.length || unsure.length) failedKind("Facts");

  // Links: the page a fact rests on.
  for (const c of i.claims) {
    if (c.anchor?.kind !== "url") continue;
    const s = i.links(c.anchor.url);
    if (s && !s.ok) {
      const card = i.board.nodes.find((n) => n.kind === "fact" && n.claim === c.id)?.id ?? null;
      add({ id: `link-${c.id}`, level: "fail", title: `The page behind ${quote(c.text)} doesn't load`, detail: `${c.anchor.url} ${s.status ? `answered ${s.status}` : "didn't answer"}.`, card });
      failedKind("Links");
    }
  }

  // Numbers: a number card that reads a tool nothing has reported to is a guess.
  const blind = i.board.nodes.filter((n) => n.kind === "number" && n.source?.from === "reading" && !(i.readings[n.source.card] ?? []).length);
  if (blind.length) {
    const name = (n: (typeof blind)[number]) => quote(n.label || n.id);
    add({ id: "numbers", level: "warn", title: `${blind.length} number${blind.length === 1 ? " has" : "s have"} nothing measuring ${blind.length === 1 ? "it" : "them"}`, detail: `${blind.slice(0, 3).map(name).join(", ")}. Connect a tool that counts ${blind.length === 1 ? "it" : "them"}.`, card: blind[0]?.id ?? null });
    failedKind("Numbers");
  }

  // Every number has a trail: a fact, a result, a reading, the offer, or words saying it's a guess.
  // Copy already red for unbacked numbers isn't flagged twice.
  const trail = [...i.claims.map((c) => c.text), ...(i.trail ?? []), ...Object.values(i.readings).flat().flatMap((r) => [String(r.value), ...(r.before === null || r.before === undefined ? [] : [String(r.before)])])];
  const loose: { where: string; figures: string[]; card: string | null; asset: string | null }[] = [];
  // Comments' words; every other card's words come from what it points at.
  for (const n of i.board.nodes) {
    if (n.kind !== "note") continue;
    const figures = untracedFigures(n.label, trail);
    if (figures.length) loose.push({ where: quote(n.label), figures, card: n.id, asset: null });
  }
  for (const a of i.assets) {
    if (!a.delivered && a.failing.some((f) => f.startsWith("Numbers backed"))) continue;
    // The words as they read, named values filled in.
    const figures = untracedFigures([a.shown.title, a.shown.body].join("\n"), trail);
    if (figures.length) loose.push({ where: a.title.trim() ? quote(a.title.trim()) : `The ${a.kind}`, figures, card: a.card, asset: a.id });
  }
  if (loose.length) {
    const first = loose[0];
    add({
      id: "numbers-trail",
      level: "warn",
      title: `${loose.length === 1 ? "A number has" : `Numbers in ${loose.length} places have`} no trail`,
      detail: `${loose.slice(0, 3).map((l) => `${l.figures.slice(0, 3).join(", ")} on ${l.where}`).join("; ")}. Point each at a fact or a result, or say it's a guess.`,
      card: first?.card ?? null,
      asset: first?.asset ?? null,
    });
    failedKind("Numbers");
  }

  // Frames.
  for (const f of i.board.frames ?? []) {
    const inside = i.board.nodes.some((n) => n.at && n.at[0] >= f.at[0] && n.at[1] >= f.at[1] && n.at[0] <= f.at[0] + f.size[0] && n.at[1] <= f.at[1] + f.size[1]);
    if (!inside) {
      add({ id: `frame-${f.id}`, level: "warn", title: `The frame ${quote(f.label)} is empty`, detail: "Drag cards into it, or remove it." });
      failedKind("Frames");
    }
  }

  const status = out.some((c) => c.level === "fail") ? "fail" : out.length ? "warn" : "pass";
  // Reds first.
  out.sort((a, b) => (a.level === b.level ? 0 : a.level === "fail" ? -1 : 1));
  return { status, checks: out, passed: ["Bet", "Copy", "Facts", "Links", "Numbers", "Frames", ...(cc?.level === "pass" ? ["Counting"] : [])].filter((k) => !kinds.has(k)) };
};

// Whether each card's link loads, checked in the background and remembered for ten minutes.
export const createLinkCheck = (fetcher: typeof fetch = fetch) => {
  const cache = new Map<string, LinkState>();
  const pending = new Map<string, Promise<LinkState>>();
  const FRESH_MS = 10 * 60_000;
  const check = (url: string): Promise<LinkState> => {
    const p =
      pending.get(url) ??
      fetcher(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(6000), headers: { "user-agent": "Tract link check" } })
        .then((r) => ({ ok: r.ok, status: r.status, at: Date.now() }))
        .catch(() => ({ ok: false, status: null, at: Date.now() }))
        .then((s) => {
          cache.set(url, s);
          pending.delete(url);
          return s;
        });
    pending.set(url, p);
    return p;
  };
  return {
    // What's known now; a stale or unknown link is checked in the background.
    get(url: string): LinkState | undefined {
      if (!/^https?:\/\//.test(url)) return undefined;
      const s = cache.get(url);
      if (!s || Date.now() - s.at > FRESH_MS) check(url).catch(() => undefined);
      return s;
    },
    // Check these now (each at most once per ten minutes), waiting up to `ms`.
    async settle(urls: string[], ms = 7000): Promise<void> {
      const todo = urls.filter((u) => /^https?:\/\//.test(u) && (!cache.has(u) || Date.now() - (cache.get(u)?.at ?? 0) > FRESH_MS));
      await Promise.race([Promise.all(todo.map(check)), new Promise((r) => setTimeout(r, ms))]);
    },
  };
};
