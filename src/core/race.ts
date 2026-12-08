// Racing a group of cards side by side on one board (docs/explorations/visual-canvas.md, Fork and race).
// A race is a frame ("Hero: A / B") holding up to four arms. Every card in it carries `race: { race, arm,
// of }`; each arm's copy is its own piece of copy, so its links carry their own ?ref= and results come
// back per arm with no new plumbing. Pure: where the arms go, what keeping one drops, and how the arms
// compare. The truth layer writes; the app and the MCP read the same numbers.

import { ARMS, sizeOf, type Arm, type Point } from "./cards.ts";
import type { OutcomeKind, Totals } from "./outcomes.ts";
import type { ArchNode, Architecture, BoardFrame } from "./types.ts";

// Room between arms, and around the arms inside the race frame (the top holds each arm's letter and number).
export const ARM_GAP = 56;
export const RACE_PAD = 28;
export const RACE_TOP = 76;
const CLEAR = 24;
// A group bigger than this is a section, not an angle.
export const MAX_FORK = 12;

type Rect = [number, number, number, number];
const rectOf = (n: ArchNode): Rect => {
  const [w, h] = sizeOf(n);
  const [x, y] = n.at ?? [0, 0];
  return [x, y, w, h];
};
const hits = (a: Rect, b: Rect, gap = CLEAR): boolean => a[0] < b[0] + b[2] + gap && b[0] < a[0] + a[2] + gap && a[1] < b[1] + b[3] + gap && b[1] < a[1] + a[3] + gap;
// The box around some cards, by what's really drawn.
export const hullOf = (nodes: ArchNode[]): Rect => {
  const rs = nodes.map(rectOf);
  if (!rs.length) return [0, 0, 0, 0];
  const x = Math.min(...rs.map((r) => r[0]));
  const y = Math.min(...rs.map((r) => r[1]));
  return [x, y, Math.max(...rs.map((r) => r[0] + r[2])) - x, Math.max(...rs.map((r) => r[1] + r[3])) - y];
};
const frameAround = (nodes: ArchNode[]): Pick<BoardFrame, "at" | "size"> => {
  const [x, y, w, h] = hullOf(nodes);
  return { at: [Math.round(x - RACE_PAD), Math.round(y - RACE_TOP)], size: [Math.round(w + RACE_PAD * 2), Math.round(h + RACE_TOP + RACE_PAD)] };
};

const slug = (s: string, fallback: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "") || fallback;
const free = (base: string, taken: Set<string>): string => {
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
};

// The race a frame is, by its cards.
export const raceCards = (a: Architecture, race: string): ArchNode[] => a.nodes.filter((n) => n.race?.race === race);
export const armsOf = (a: Architecture, race: string): Arm[] => ARMS.filter((x) => a.nodes.some((n) => n.race?.race === race && n.race.arm === x));
export const raceLabel = (name: string, arms: readonly Arm[]): string => `${name}: ${arms.join(" / ")}`;
// A race frame's name without its arms: "Hero: A / B" reads "Hero".
export const raceName = (label: string): string => label.replace(/:\s*[A-D](\s*\/\s*[A-D])*\s*$/, "").trim() || label;

// ------------------------------------------------------------------ the group

// What a fork is asked to copy: some cards, or a frame's. A race's frame means its first arm; cards
// already in a race add arms to that race.
export const groupOf = (a: Architecture, what: { cards: string[] } | { frame: string }): { cards: ArchNode[]; race: string | null } => {
  let cards: ArchNode[];
  if ("frame" in what) {
    const f = a.frames?.find((x) => x.id === what.frame || x.label === what.frame);
    if (!f) throw new Error(`No frame "${what.frame}" on the board.`);
    const inRace = raceCards(a, f.id);
    cards = inRace.length ? inRace.filter((n) => n.race?.arm === "A") : a.nodes.filter((n) => n.at && n.at[0] >= f.at[0] && n.at[1] >= f.at[1] && n.at[0] <= f.at[0] + f.size[0] && n.at[1] <= f.at[1] + f.size[1]);
    if (!cards.length) throw new Error(`The frame "${f.label}" holds no cards to fork.`);
  } else {
    const ids = [...new Set(what.cards)];
    if (!ids.length) throw new Error("Name at least one card to fork.");
    cards = ids.map((id) => {
      const n = a.nodes.find((x) => x.id === id);
      if (!n) throw new Error(`No card "${id}" on the board.`);
      return n;
    });
  }
  if (cards.length > MAX_FORK) throw new Error(`Fork up to ${MAX_FORK} cards at a time; that's ${cards.length}.`);
  const races = new Set(cards.map((n) => n.race?.race ?? null));
  if (races.size > 1) throw new Error("Those cards sit in different races, or some in a race and some not. Fork one group at a time.");
  return { cards, race: [...races][0] ?? null };
};

// ------------------------------------------------------------------ forking

export interface ForkArm {
  arm: Arm;
  // Original card id -> its copy in this arm.
  cards: Record<string, string>;
  // Original copy id -> the new piece of copy this arm points at.
  copy: Record<string, string>;
}
export interface ForkPlan {
  race: string;
  name: string;
  // The new arms only.
  arms: ForkArm[];
  board: Architecture;
}

// Wraps the group in a race frame (or grows the race it's in) and copies it once per new arm, just
// right of what's there and clear of every other card. Each copy card points at a new copy id (the
// caller creates that copy with the original's words); links inside the group are copied per arm; a
// number reading an original copy's results reads its arm's copy instead.
export const forkPlan = (a: Architecture, what: { cards: string[] } | { frame: string }, o: { arms: number; name: string; assets: Iterable<string> }): ForkPlan => {
  const { cards: group, race: existing } = groupOf(a, what);
  const n = Math.round(o.arms);
  if (!(n >= 1 && n <= 3)) throw new Error("Fork into one to three new arms.");
  const have: Arm[] = existing ? armsOf(a, existing) : ["A"];
  if (have.length + n > ARMS.length) throw new Error(`A race holds at most four arms; this one has ${have.length}.`);
  const letters = ARMS.filter((x) => !have.includes(x)).slice(0, n);
  const frame = existing ? a.frames?.find((f) => f.id === existing) : undefined;
  const name = existing ? raceName(frame?.label ?? existing) : o.name.trim() || "Race";
  const takenIds = new Set([...a.nodes.map((x) => x.id), ...(a.frames ?? []).map((f) => f.id)]);
  const race = existing ?? free(`race-${slug(name, "race")}`, takenIds);
  takenIds.add(race);
  const takenAssets = new Set(o.assets);
  const groupIds = new Set(group.map((x) => x.id));
  // The originals become arm A (a group already in the race keeps its arm).
  const nodes: ArchNode[] = a.nodes.map((x) => (groupIds.has(x.id) && !x.race ? { ...x, race: { race, arm: "A" as Arm, of: x.id } } : x));
  const inRace = (x: ArchNode) => x.race?.race === race || groupIds.has(x.id);
  // Everything that's not this race is what the new arms must stay clear of.
  const others = nodes.filter((x) => !inRace(x)).map(rectOf);
  const [gx, , gw, gh] = hullOf(group);
  const [rx, , rw] = hullOf(nodes.filter(inRace));
  const startX = rx + rw + ARM_GAP;
  let dy = 0;
  const shifted = (x: ArchNode, k: number, down: number): Rect => {
    const r = rectOf(x);
    return [r[0] - gx + startX + k * (gw + ARM_GAP), r[1] + down, r[2], r[3]];
  };
  for (let i = 0; i < 200; i++) {
    const clash = letters.some((_, k) => group.some((x) => others.some((o2) => hits(shifted(x, k, dy), o2))));
    if (!clash) break;
    dy += gh + ARM_GAP;
  }
  const arms: ForkArm[] = [];
  letters.forEach((arm, k) => {
    const ids: Record<string, string> = {};
    const copy: Record<string, string> = {};
    for (const x of group) {
      ids[x.id] = free(`${slug(x.id.replace(/-[a-d]$/, ""), "card")}-${arm.toLowerCase()}`, takenIds);
      takenIds.add(ids[x.id] as string);
      if (x.kind === "copy" && x.copy && !copy[x.copy]) {
        copy[x.copy] = free(`${slug(x.copy.replace(/-[a-d]$/, ""), "copy")}-${arm.toLowerCase()}`, takenAssets);
        takenAssets.add(copy[x.copy] as string);
      }
    }
    for (const x of group) {
      const r = shifted(x, k, dy);
      const src = x.source?.from === "results" && copy[x.source.asset] ? { ...x.source, asset: copy[x.source.asset] as string } : x.source;
      // A comment on a card of the group is on that card's copy in the arm.
      const on = x.on && ids[x.on] ? { on: ids[x.on] } : {};
      nodes.push({ ...x, by: undefined, id: ids[x.id] as string, at: [Math.round(r[0]), Math.round(r[1])], race: { race, arm, of: x.id }, ...(x.copy ? { copy: copy[x.copy] ?? x.copy } : {}), ...(src ? { source: src } : {}), ...on });
    }
    arms.push({ arm, cards: ids, copy });
  });
  const all = [...have, ...letters];
  const box = frameAround(nodes.filter((x) => x.race?.race === race));
  const raceFrame: BoardFrame = { ...(frame ?? {}), id: race, label: raceLabel(name, all), ...box };
  const frames = [...(a.frames ?? []).filter((f) => f.id !== race), raceFrame];
  return { race, name, arms, board: { ...a, nodes, frames } };
};

// ------------------------------------------------------------------ keeping one arm

export interface KeepPlan {
  board: Architecture;
  // Cards that go: every other arm's.
  dropped: string[];
  // Copy the dropped cards showed that nothing left on the board shows: it goes too, unless it's out.
  copy: string[];
}

// Keep one arm: the others' cards go, the kept cards stop being a race, and the race frame goes.
export const keepPlan = (a: Architecture, race: string, arm: Arm): KeepPlan => {
  const cards = raceCards(a, race);
  if (!cards.length) throw new Error(`No race "${race}" on the board.`);
  if (!cards.some((n) => n.race?.arm === arm)) throw new Error(`The race has no arm ${arm}.`);
  const gone = new Set(cards.filter((n) => n.race?.arm !== arm).map((n) => n.id));
  // Comments on a card that goes go with it.
  for (let more = true; more; ) {
    more = false;
    for (const n of a.nodes)
      if (n.kind === "note" && n.on && gone.has(n.on) && !gone.has(n.id)) {
        gone.add(n.id);
        more = true;
      }
  }
  const dropped = [...gone];
  const nodes = a.nodes.filter((n) => !gone.has(n.id)).map((n) => (n.race?.race === race ? { ...n, race: undefined } : n));
  const shown = new Set(nodes.flatMap((n) => (n.copy ? [n.copy] : [])));
  const copy = [...new Set(cards.filter((n) => gone.has(n.id) && n.copy).map((n) => n.copy as string))].filter((c) => !shown.has(c));
  const frames = (a.frames ?? []).filter((f) => f.id !== race);
  return { board: { nodes, ...(frames.length || a.frames ? { frames } : {}) }, dropped, copy };
};

// Races left half there by an undone fork: a race frame with one arm or none, or race marks with no
// frame. Neither is a race any more; the frame and the marks go.
export const strayRaces = (a: Architecture): string[] => {
  const frames = new Set((a.frames ?? []).map((f) => f.id));
  const marked = new Set(a.nodes.flatMap((n) => (n.race ? [n.race.race] : [])));
  return [...marked].filter((r) => !frames.has(r) || armsOf(a, r).length < 2);
};

// ------------------------------------------------------------------ comparing arms

export const MIN_SAMPLE = 100;
export const LEAD_AT = 0.95;

export interface ArmIn {
  arm: Arm;
  // Successes, out of `of` trials.
  n: number;
  of: number;
}
export interface ArmOut extends ArmIn {
  rate: number | null;
  // The chance this arm's true rate is the highest, from a beta-binomial with a uniform prior.
  best: number;
}
export type RaceVerdict = { says: "too early"; short: number } | { says: "close"; ahead: Arm | null } | { says: "leads"; leader: Arm };
export interface Comparison {
  arms: ArmOut[];
  verdict: RaceVerdict;
  minSample: number;
}

const GRID = 2000;
// ln Γ by Lanczos: enough for beta densities at any count a launch sees.
const LANCZOS = [676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406, 12.507343278686905, -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7];
const lnGamma = (z: number): number => {
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
  const x = z - 1;
  let s = 0.9999999999998099;
  LANCZOS.forEach((c, i) => (s += c / (x + i + 1)));
  const t = x + LANCZOS.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(s);
};

// P(each arm's rate is the highest): ∫ f_i(x) Π_{j≠i} F_j(x) dx on a fixed grid, so the same counts
// always give the same chances.
export const chanceBest = (arms: { n: number; of: number }[]): number[] => {
  if (!arms.length) return [];
  if (arms.length === 1) return [1];
  const h = 1 / GRID;
  const xs = Array.from({ length: GRID }, (_, i) => (i + 0.5) * h);
  const dens = arms.map(({ n, of }) => {
    const al = Math.max(0, n) + 1;
    const be = Math.max(0, of - n) + 1;
    const lb = lnGamma(al) + lnGamma(be) - lnGamma(al + be);
    const f = xs.map((x) => Math.exp((al - 1) * Math.log(x) + (be - 1) * Math.log(1 - x) - lb));
    const z = f.reduce((s, v) => s + v, 0) * h;
    return f.map((v) => v / z);
  });
  const cdfs = dens.map((f) => {
    let run = 0;
    // The CDF at each point's middle: everything before it, and half of it.
    return f.map((v) => {
      const at = run + (v * h) / 2;
      run += v * h;
      return at;
    });
  });
  const p = dens.map((f, i) => {
    let s = 0;
    for (let k = 0; k < GRID; k++) {
      let others = 1;
      for (let j = 0; j < arms.length; j++) if (j !== i) others *= cdfs[j]?.[k] ?? 0;
      s += (f[k] ?? 0) * others * h;
    }
    return s;
  });
  const total = p.reduce((s, v) => s + v, 0) || 1;
  return p.map((v) => v / total);
};

export const compareArms = (arms: ArmIn[], o: { minSample?: number } = {}): Comparison => {
  const minSample = o.minSample ?? MIN_SAMPLE;
  const best = chanceBest(arms);
  const out: ArmOut[] = arms.map((x, i) => ({ ...x, rate: x.of > 0 ? x.n / x.of : null, best: best[i] ?? 0 }));
  const short = Math.min(...arms.map((x) => x.of));
  if (!arms.length || short < minSample) return { arms: out, verdict: { says: "too early", short: arms.length ? short : 0 }, minSample };
  const top = [...out].sort((p, q) => q.best - p.best)[0];
  if (top && top.best > LEAD_AT) return { arms: out, verdict: { says: "leads", leader: top.arm }, minSample };
  return { arms: out, verdict: { says: "close", ahead: top && top.best > 1 / arms.length ? top.arm : null }, minSample };
};

const pct = (p: number): string => `${Math.min(99, Math.floor(p * 100))}%`;

// About how many more visits, across two versions, before a 95% call could be made at the rates seen so far
// (two proportions, 95% confidence, 80% power: 2% against 3% needs about 3,800 a version, 7,600 in all).
// Null when the two read the same, or nothing has a rate yet: there's no gap to size.
export const visitsNeeded = (a: { n: number; of: number }, b: { n: number; of: number }): number | null => {
  if (a.of <= 0 || b.of <= 0) return null;
  const p1 = Math.min(a.n, a.of) / a.of;
  const p2 = Math.min(b.n, b.of) / b.of;
  if (p1 === p2) return null;
  const per = Math.ceil((7.84 * (p1 * (1 - p1) + p2 * (1 - p2))) / (p1 - p2) ** 2);
  return Math.max(0, per - a.of) + Math.max(0, per - b.of);
};

// A rough count as a person says it, to two figures: 7,636 is "7,600". More precision would claim what
// a handful of sign-ups can't know.
export const roughly = (n: number): string => {
  if (n < 100) return String(Math.max(1, Math.round(n / 10) * 10));
  const p = 10 ** (Math.floor(Math.log10(n)) - 1);
  return (Math.round(n / p) * p).toLocaleString("en-US");
};

// The verdict in a few plain words: "B leads, 97%", or, when it can't be called, what it would take:
// "Too few visits to call: about 7,600 more needed" (or "40 of 100 visits" before anything has a rate).
export const verdictWords = (c: Comparison, trials = "visits"): string => {
  const v = c.verdict;
  if (v.says === "leads") return `${v.leader} leads, ${pct(c.arms.find((x) => x.arm === v.leader)?.best ?? 0)}`;
  const [top, next] = [...c.arms].sort((p, q) => q.best - p.best);
  const more = top && next ? visitsNeeded(top, next) : null;
  if (more !== null && more > 0) return `Too few ${trials} to call: about ${roughly(more)} more needed`;
  if (v.says === "too early") return `Too few ${trials} to call: ${v.short} of ${c.minSample} ${trials}`;
  const ahead = v.ahead ? c.arms.find((x) => x.arm === v.ahead) : null;
  return ahead ? `Close: ${ahead.arm} ${pct(ahead.best)}` : "Close: no arm ahead";
};

// ------------------------------------------------------------------ the board's races

// What counts: visits are the trials; the bet's own kinds (sign-ups by default) are the successes.
export interface RaceCounting {
  trial: OutcomeKind;
  success: OutcomeKind[];
  minSample: number;
}
export const DEFAULT_COUNTING: RaceCounting = { trial: "visit", success: ["signup"], minSample: MIN_SAMPLE };
// Successes for a bet bound to some kinds: its own, without visits (those are the trials) or cancels.
export const countingFor = (kinds: OutcomeKind[], minSample = MIN_SAMPLE): RaceCounting => {
  const success = kinds.filter((k) => k !== "visit" && k !== "cancel");
  return { trial: "visit", success: success.length ? success : ["signup"], minSample };
};

export interface RaceArmView extends ArmOut {
  cards: string[];
  copy: string[];
  // Where the arm's column runs on the board, left to right.
  x: [number, number];
}
export interface RaceView {
  race: string;
  name: string;
  arms: RaceArmView[];
  verdict: RaceVerdict;
  says: string;
  minSample: number;
  trial: OutcomeKind;
  success: OutcomeKind[];
  // Copy already out in some arm: that arm can't be dropped.
  out: Arm[];
}

export const racesOf = (a: Architecture, results: Record<string, Totals>, counting: RaceCounting = DEFAULT_COUNTING, isOut: (copy: string) => boolean = () => false): RaceView[] =>
  (a.frames ?? []).flatMap((f): RaceView[] => {
    const cards = raceCards(a, f.id);
    if (!cards.length) return [];
    const arms = armsOf(a, f.id).map((arm) => {
      const mine = cards.filter((n) => n.race?.arm === arm);
      const copy = [...new Set(mine.flatMap((n) => (n.kind === "copy" && n.copy ? [n.copy] : [])))];
      const sum = (kinds: OutcomeKind[]) => copy.reduce((s, c) => s + kinds.reduce((t, k) => t + (results[c]?.n[k] ?? 0), 0), 0);
      const [x, , w] = hullOf(mine);
      return { arm, cards: mine.map((n) => n.id), copy, n: sum(counting.success), of: sum([counting.trial]), x: [x, x + w] as Point };
    });
    const c = compareArms(arms.map(({ arm, n, of }) => ({ arm, n, of })), { minSample: counting.minSample });
    return [
      {
        race: f.id,
        name: raceName(f.label),
        arms: arms.map((x, i) => ({ ...x, ...(c.arms[i] as ArmOut) })),
        verdict: c.verdict,
        says: verdictWords(c, `${counting.trial}s`),
        minSample: c.minSample,
        trial: counting.trial,
        success: counting.success,
        out: arms.filter((x) => x.copy.some(isOut)).map((x) => x.arm),
      },
    ];
  });
