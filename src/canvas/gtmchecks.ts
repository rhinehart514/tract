// Checks on the whole GTM, the way CI checks code: run on every write, one status (pass, warn,
// fail), each red or amber line saying what's wrong and which card it's on. Agents read the same
// list over MCP (get_checks) and fix their own reds; `tract ci` exits 1 on a red.
//
// The checks: the bet has a stop rule and a date; copy passes its own checks and isn't out with
// a fact the code no longer backs; facts have proof; every card's link loads; live cards have a
// number; no frame is empty.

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
}

export type LinkState = { ok: boolean; status: number | null; at: number };

const quote = (s: string) => `“${s.length > 60 ? `${s.slice(0, 58)}…` : s}”`;

export const runChecks = (i: ChecksInput): GtmChecks => {
  const out: GtmCheck[] = [];
  const add = (c: Omit<GtmCheck, "card" | "asset"> & Partial<Pick<GtmCheck, "card" | "asset">>) => out.push({ card: null, asset: null, ...c });
  const kinds = new Set<string>();
  const failedKind = (k: string) => kinds.add(k);

  // The bet.
  const b = i.bet;
  if (!b?.says) {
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

  // Links.
  for (const n of i.board.nodes) {
    if (!n.url) continue;
    const s = i.links(n.url);
    if (s && !s.ok) {
      add({ id: `link-${n.id}`, level: "fail", title: `${quote(n.label)}'s link doesn't load`, detail: `${n.url} ${s.status ? `answered ${s.status}` : "didn't answer"}.`, card: n.id });
      failedKind("Links");
    }
  }

  // Numbers: a live card nobody measures is a guess.
  const measured = new Set(Object.keys(i.readings));
  const blind = i.board.nodes.filter((n) => n.status === "live" && (n.kind === "surface" || n.kind === "conversion" || n.kind === "loop") && !measured.has(n.id));
  if (blind.length) {
    add({ id: "numbers", level: "warn", title: `${blind.length} live card${blind.length === 1 ? " has" : "s have"} no number`, detail: `${blind.slice(0, 3).map((n) => quote(n.label)).join(", ")}. Connect a tool that counts ${blind.length === 1 ? "it" : "them"}.`, card: blind[0]?.id ?? null });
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
  return { status, checks: out, passed: ["Bet", "Copy", "Facts", "Links", "Numbers", "Frames"].filter((k) => !kinds.has(k)) };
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
