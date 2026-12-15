// Checks on the whole GTM, the way CI checks code: run on every write, one status (pass, warn,
// fail), each red or amber line saying what's wrong and which card it's on. Agents read the same
// list over MCP (get_checks) and fix their own reds; `tract ci` exits 1 on a red.
//
// The checks: the bet has a stop rule and a date; copy passes its own checks and isn't out with
// a fact the code no longer backs; facts have proof; every card's link loads; live cards have a
// number; every number on a card or in copy has a trail (a fact, a result, a reading, the offer, or
// words saying it's a guess); a checkpoint the bet set on the way isn't missed; no frame is empty.

import { checkpointsOf, checkpointWords, type Tally } from "../core/bet.ts";
import { untracedFigures } from "../core/claimtext.ts";
import { confirmCommand } from "../core/checks.ts";
import { communityOf } from "../core/firsttouch.ts";
import { ASSET_KIND_LABEL, type Architecture, type Asset, type Bet, type Claim, type GtmCheck, type GtmChecks, type Reading } from "../core/types.ts";

export interface ChecksInput {
  bet: Bet | null;
  board: Architecture;
  // `confirm`: the facts whose yes is all the copy waits on, when that's its only red.
  assets: (Asset & { failing: string[]; confirm?: string[] })[];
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
  // Where the board's widgets that are on it sit (the bet's, once there is one): a frame holding one isn't empty.
  widgets?: [number, number][];
  // The finds copy answers, by id, with their links: names who or where a reply goes in its check's title.
  signals?: { id: number; sourceUrl: string | null; words?: string }[];
}

export type LinkState = { ok: boolean; status: number | null; at: number };

const quote = (s: string, max = 60) => `“${s.length > max ? `${s.slice(0, max - 2)}…` : s}”`;

// Where a reply goes, by the link of what they said: "Post on r/pestcontrol" into a community,
// "Reply to thedeletorofall on Bluesky" to a person's own feed.
const placeOf = (url: string | null | undefined): string | null => {
  const at = communityOf(url);
  if (at) return `Post on ${at.label}`;
  let u: URL;
  try {
    u = new URL(url ?? "");
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const parts = u.pathname.split("/").filter(Boolean);
  if (host === "bsky.app" && parts[0] === "profile" && parts[1]) return `Reply to ${parts[1].replace(/\.bsky\.social$/, "")} on Bluesky`;
  if ((host === "x.com" || host === "twitter.com") && parts[0] && parts[0] !== "i") return `Reply to @${parts[0]} on X`;
  if (host === "threads.net" && parts[0]?.startsWith("@")) return `Reply to ${parts[0]} on Threads`;
  return null;
};

// One failing check, said short: "needs the prediction", "their rules aren't read yet".
const reasonOf = (failing: string): string => {
  const f = failing.replace(/^Suggested words, /, "");
  const [label = f, value = ""] = f.split(/: (.*)/s);
  if (/'s rules$/.test(label)) return "their rules aren't read yet";
  if (/^Paused/.test(value)) return "that community is paused";
  if (label === "The branch's prediction") return "needs the prediction";
  if (label.startsWith("First touch")) return "needs their words and one question";
  if (label === "First touches today") return "today's limit there is reached";
  if (label === "Not in your own repo") return "that's your own repo";
  if (label === "Facts confirmed") return "a fact isn't confirmed";
  if (label === "Numbers backed") return "a number has no backing";
  if (label === "Every name filled in" || label.startsWith("Item ")) return "a name is left empty";
  if (label === "In your buyers' words") return "not in your buyers' words";
  if (label.startsWith("Fits ")) return `too long for ${label.slice(5)}`;
  return `check “${label}”`;
};

// A failing copy's check title: which copy, and why. "Reply to thedeletorofall on Bluesky: needs the prediction".
const copyTitle = (a: ChecksInput["assets"][number], signals: ChecksInput["signals"]): string => {
  const community = a.failing.map((f) => /^(?:Suggested words, )?(.+)'s rules: /.exec(f)?.[1]).find(Boolean);
  const replies = a.replies ?? [];
  const more = a.failing.length > 1 ? ` (+${a.failing.length - 1} more)` : "";
  const why = reasonOf(a.failing[0] ?? "");
  const room = 96 - more.length - why.length - 2;
  // A post into a community names no person, so their own first words tell one reply from the next.
  const sig = replies.map((id) => signals?.find((s) => s.id === id)).find(Boolean);
  const where = placeOf(sig?.sourceUrl) ?? (community ? `Post on ${community}` : null);
  const words = sig?.words?.trim().replace(/\s+/g, " ");
  const place = where?.startsWith("Post on") && words ? `${where.replace(/^Post on/, "On")}, ${quote(words, Math.max(14, room - where.length - 2))}` : where;
  const kind = ASSET_KIND_LABEL[a.kind];
  const what =
    a.kind === "email" && a.to
      ? `Email to ${a.to}`
      : (place ?? (replies.length ? "A reply" : a.title.trim() ? `${kind} ${quote(a.title.trim(), Math.max(12, room - kind.length - 3))}` : kind));
  return `${what.length > room ? `${what.slice(0, Math.max(12, room - 1))}…` : what}: ${why}${more}`;
};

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
      add({ id: "bet-stop", level: "fail", title: "The bet has no pass mark", detail: "Without a number that kills it, the test never ends." });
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
    // Only a person can confirm a fact: say how, in the app or in one command.
    const confirm = a.confirm?.length ? `. Only your yes is missing: "It's true" in the copy, or ${confirmCommand(a.confirm)}` : "";
    add({ id: `copy-${a.id}`, level: "fail", title: copyTitle(a, i.signals), detail: a.failing.join("; ") + confirm, card: a.card, asset: a.id, cause: reasonOf(a.failing[0] ?? ""), touch: (a.replies ?? []).length > 0 });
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

  // Every number has a trail: a fact, a result, a reading, the offer, or words saying it's a guess.
  // Copy already red for unbacked numbers isn't flagged twice.
  const trail = [...i.claims.map((c) => c.text), ...(i.trail ?? []), ...Object.values(i.readings).flat().flatMap((r) => [String(r.value), ...(r.before === null || r.before === undefined ? [] : [String(r.before)])])];
  const loose: { where: string; figures: string[]; card: string | null; asset: string | null }[] = [];
  // An audience card's numbers say who you chose to sell to ("run 5-50 client sites"): a choice, not a claim.
  for (const n of i.board.nodes) {
    if (n.kind === "audience") continue;
    const figures = untracedFigures([n.label, n.notes ?? "", n.perception ?? ""].join("\n"), trail);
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
    const within = (at: [number, number] | undefined) => Boolean(at && at[0] >= f.at[0] && at[1] >= f.at[1] && at[0] <= f.at[0] + f.size[0] && at[1] <= f.at[1] + f.size[1]);
    const inside = i.board.nodes.some((n) => within(n.at)) || (i.widgets ?? []).some(within);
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
