// Checks on the whole GTM, the way CI checks code: run on every write, one status (pass, warn,
// fail), each red or amber line saying what's wrong and which card it's on. Agents read the same
// list over MCP (get_checks) and fix their own reds; `tract ci` exits 1 on a red.
//
// The checks: the bet has a stop rule and a date; copy passes its own checks and isn't out with
// a fact the code no longer backs; facts have proof; every card's link loads; live cards have a
// number; every number on a card or in copy has a trail (a fact, a result, a reading, the offer, or
// words saying it's a guess); a checkpoint the bet set on the way isn't missed; no frame is empty.

import { checkpointsOf, checkpointWords, type Tally } from "../core/bet.ts";
import { assetName, renderCitations, untracedFigures } from "../core/claimtext.ts";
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
}

export type LinkState = { ok: boolean; status: number | null; at: number };

const quote = (s: string) => `“${s.length > 60 ? `${s.slice(0, 58)}…` : s}”`;
type Found = Omit<GtmCheck, "card" | "asset"> & Partial<Pick<GtmCheck, "card" | "asset">>;
const inside = (at: [number, number] | undefined, f: { at: [number, number]; size: [number, number] }) => Boolean(at && at[0] >= f.at[0] && at[1] >= f.at[1] && at[0] <= f.at[0] + f.size[0] && at[1] <= f.at[1] + f.size[1]);

const bet = ({ bet: b, today }: ChecksInput): Found[] => {
  if (!b?.says) return [{ id: "bet-none", level: "warn", title: "No bet written", detail: "Say what has to be true, the number that decides it and by when." }];
  if (b.stage === "killed") return [];
  const stop: Found[] = b.test?.pass ? [] : [{ id: "bet-stop", level: "fail", title: "The bet has no stop rule", detail: "Without a number that kills it, the test never ends." }];
  if (!b.test?.by) return [...stop, { id: "bet-date", level: "fail", title: "The bet has no test date", detail: "Pick the day you'll call it." }];
  return b.stage === "testing" && b.test.by < today ? [...stop, { id: "bet-due", level: "warn", title: `The test ended ${b.test.by}`, detail: "Keep it, test longer, or kill it." }] : stop;
};

// A checkpoint on the way that the count fell short of, with no call since.
const checkpoints = ({ bet: b, count, tally, today }: ChecksInput): Found[] =>
  b?.stage === "testing"
    ? checkpointsOf(b, count ?? b.count?.n ?? 0, today, tally ?? b.tally ?? [])
        .filter((c) => c.state === "missed")
        .map((c) => ({ id: `bet-checkpoint-${c.by}`, level: "warn", title: checkpointWords(c), detail: "Kill it, or test longer and say why." }))
    : [];

const copy = (i: ChecksInput): Found[] => [
  ...i.assets
    .filter((a) => !a.delivered && a.failing.length)
    .map((a): Found => ({ id: `copy-${a.id}`, level: "fail", title: `${assetName(a, "The")} fails ${a.failing.length === 1 ? "a check" : `${a.failing.length} checks`}`, detail: a.failing.slice(0, 3).join("; "), card: a.card, asset: a.id })),
  ...i.outdated.map((o, n): Found => ({ id: `outdated-${n}`, level: "fail", title: "Copy that's out says something no longer true", detail: o.message, asset: o.asset })),
];

const facts = ({ claims }: ChecksInput): Found[] => {
  const lost = claims.filter((c) => c.status === "removed" || !c.anchor);
  const unsure = claims.filter((c) => c.status !== "verified" && !lost.includes(c));
  return [
    ...lost.map((c): Found => ({ id: `fact-${c.id}`, level: "fail", title: `${quote(c.text)} has no proof in the code`, detail: "Give it new proof or drop it." })),
    ...(unsure.length ? [{ id: "facts-unsure", level: "warn" as const, title: `${unsure.length} fact${unsure.length === 1 ? " isn't" : "s aren't"} confirmed`, detail: unsure.slice(0, 3).map((c) => quote(c.text)).join(", ") }] : []),
  ];
};

const links = (i: ChecksInput): Found[] =>
  i.board.nodes.flatMap((n) => {
    const s = n.url ? i.links(n.url) : undefined;
    return s && !s.ok ? [{ id: `link-${n.id}`, level: "fail" as const, title: `${quote(n.label)}'s link doesn't load`, detail: `${n.url ?? ""} ${s.status ? `answered ${s.status}` : "didn't answer"}.`, card: n.id }] : [];
  });

// A live card nobody measures is a guess.
const numbers = (i: ChecksInput): Found[] => {
  const blind = i.board.nodes.filter((n) => n.status === "live" && ["surface", "conversion", "loop"].includes(n.kind) && !Object.hasOwn(i.readings, n.id));
  if (!blind.length) return [];
  const names = blind.slice(0, 3).map((n) => quote(n.label)).join(", ");
  return [{ id: "numbers", level: "warn", title: `${blind.length} live card${blind.length === 1 ? " has" : "s have"} no number`, detail: `${names}. Connect a tool that counts ${blind.length === 1 ? "it" : "them"}.`, card: blind[0]?.id ?? null }];
};

// Every number has a trail: a fact, a result, a reading, the offer, or words saying it's a guess.
// Copy already red for unbacked numbers isn't flagged twice. An audience card's numbers say who you
// chose to sell to ("run 5-50 client sites"): a choice, not a claim.
const trails = (i: ChecksInput): Found[] => {
  const trail = [...i.claims.map((c) => c.text), ...(i.trail ?? []), ...Object.values(i.readings).flat().flatMap((r) => [String(r.value), ...(r.before === null ? [] : [String(r.before)])])];
  const cards = i.board.nodes.filter((n) => n.kind !== "audience").map((n) => ({ where: quote(n.label), figures: untracedFigures([n.label, n.notes ?? "", n.perception ?? ""].join("\n"), trail), card: n.id, asset: null }));
  const copies = i.assets
    .filter((a) => a.delivered || !a.failing.some((f) => f.startsWith("Numbers backed")))
    .map((a) => ({ where: a.title.trim() ? quote(a.title.trim()) : `The ${a.kind}`, figures: untracedFigures(renderCitations([a.title, a.body].join("\n"), i.claims), trail), card: a.card, asset: a.id }));
  const loose = [...cards, ...copies].filter((l) => l.figures.length);
  const [first] = loose;
  if (!first) return [];
  const detail = `${loose.slice(0, 3).map((l) => `${l.figures.slice(0, 3).join(", ")} on ${l.where}`).join("; ")}. Point each at a fact or a result, or say it's a guess.`;
  return [{ id: "numbers-trail", level: "warn", title: `${loose.length === 1 ? "A number has" : `Numbers in ${loose.length} places have`} no trail`, detail, card: first.card, asset: first.asset }];
};

const frames = (i: ChecksInput): Found[] =>
  (i.board.frames ?? []).filter((f) => !i.board.nodes.some((n) => inside(n.at, f))).map((f) => ({ id: `frame-${f.id}`, level: "warn", title: `The frame ${quote(f.label)} is empty`, detail: "Drag cards into it, or remove it." }));

const KINDS: [string, (i: ChecksInput) => Found[]][] = [["Bet", bet], ["Bet", checkpoints], ["Copy", copy], ["Facts", facts], ["Links", links], ["Numbers", numbers], ["Numbers", trails], ["Frames", frames]];

export const runChecks = (i: ChecksInput): GtmChecks => {
  const found = KINDS.map(([kind, f]) => ({ kind, checks: f(i).map((c): GtmCheck => ({ card: null, asset: null, ...c })) }));
  const out = found.flatMap((k) => k.checks);
  // Reds first.
  out.sort((a, b) => Number(b.level === "fail") - Number(a.level === "fail"));
  const status = out.some((c) => c.level === "fail") ? "fail" : "warn";
  const failed = new Set(found.filter((k) => k.checks.length).map((k) => k.kind));
  return { status: out.length ? status : "pass", checks: out, passed: [...new Set(KINDS.map(([k]) => k))].filter((k) => !failed.has(k)) };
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
      if (!s || Date.now() - s.at > FRESH_MS) void check(url);
      return s;
    },
    // Check these now (each at most once per ten minutes), waiting up to `ms`.
    async settle(urls: string[], ms = 7000): Promise<void> {
      const todo = urls.filter((u) => /^https?:\/\//.test(u) && (!cache.has(u) || Date.now() - (cache.get(u)?.at ?? 0) > FRESH_MS));
      await Promise.race([Promise.all(todo.map(check)), new Promise((r) => setTimeout(r, ms))]);
    },
  };
};
