// A workspace: what's on screen around one thing somebody is trying to do, as data (docs/adr/0043).
// A person drags, an agent says, and both are the same small changes to the same surfaces. A surface
// never holds a copy of a goal, an idea or a run: it names them, and they're read when somebody looks.
// Pure: the app shows a change before the server has it by running this same code.

import type { Model } from "./model.ts";
import type { Offer } from "./offer.ts";

// Where a thing is, as the protocol writes it.
type Address = string;

export const SHOWS = {
  canvas: "Things laid out in space, joined up and branched",
  document: "Words",
  list: "Many of one thing",
  compare: "Options side by side",
  model: "Numbers to play with",
  offer: "An offer, tried on everyone on record as it's shaped",
  preview: "The real thing, before anyone else sees it",
  run: "Agents at work",
  proof: "What backs it, and what doesn't",
  loop: "What happens by itself",
  made: "Something an agent built for this",
  system: "How a business works, step by step, or a few of its steps",
} as const;
export type Shows = keyof typeof SHOWS;

// What a list, a canvas or a comparison is of, read again whenever something changes.
export interface Query {
  // Left out: the workspace's own business.
  space?: string;
  kind: string;
  text?: string;
  // `over` and `under` may be a day said as a word, like "@month" (./panes.ts).
  where?: { field: string; is?: string | number; in?: (string | number)[]; not?: string | number; over?: number | string; under?: number | string }[];
  order?: { by: string; up?: boolean };
  // Counted by this field, over all it finds.
  group?: string;
  limit?: number;
  count?: boolean;
}
export interface Note {
  id: string;
  says: string;
}
export interface Line {
  id: string;
  // Addresses of things, or notes' ids.
  a: string;
  b: string;
  says?: string;
}
export interface Option {
  id: string;
  name: string;
  // The thing it stands for, when Tract has it.
  at?: Address;
  url?: string;
}
export interface Row {
  id: string;
  name: string;
  // Which way is better, so the best one can be marked. Left out: neither.
  good?: "up" | "down";
  unit?: string;
}
export interface Cell {
  value: string | number;
  why?: string;
  url?: string;
}
export interface Surface {
  id: string;
  shows: Shows;
  name: string;
  // Why it's here, in a line.
  says?: string;
  // Of 12 across, and rows of about 80 pixels. Left out: the workspace gives it the room it needs.
  w?: number;
  h?: number;
  // Down to its one line, or open. Left out: it folds itself once nothing in it needs anyone (./brief.ts).
  fold?: boolean;
  // The things it shows: these, and what the query finds.
  at?: Address[];
  look?: Query;
  // ---- document
  text?: string;
  // ---- canvas
  notes?: Note[];
  lines?: Line[];
  // Where a person or an agent put something. What nobody placed is laid out by itself.
  place?: Record<string, [number, number]>;
  // ---- compare: one option per thing shown too. A cell is "option.row".
  options?: Option[];
  rows?: Row[];
  cells?: Record<string, Cell>;
  pick?: string;
  // ---- model
  model?: Model;
  // ---- offer: its numbers are `model`, its ways the model's cases, `pick` the way that's open.
  offer?: Offer;
  // ---- preview, made
  html?: string;
  url?: string;
  // What a made surface may read, and what it keeps for itself.
  reads?: Query[];
  keeps?: Record<string, unknown>;
  // ---- system: only these steps, by id. Left out, all of them.
  steps?: string[];
  // Why each thing shown is here, by its address.
  why?: Record<string, string>;
  // What's pointed at in it, by address: an act asked for here is about these.
  selected?: string[];
  // Another surface's id: what's picked there narrows this one (docs/adr/0055).
  follows?: string;
  // The months laid out as a pane over time, for something being planned: "@nextquarter".
  span?: string;
  // The form a set of things takes; the query, what's selected and why stay as they are when it changes.
  // ---- list: a table of their numbers, steps by state, over time, or people with why they fit. ---- compare: bets, expected against came.
  // Side by side, a document and something made are `shows`.
  as?: "rows" | "cards" | "table" | "steps" | "chart" | "people" | "timeline" | "bets" | "side" | "document";
}
export interface Workspace {
  id: string;
  name: string;
  goal: string;
  surfaces: Surface[];
  away: boolean;
  // Where it came from, when it was forked or reused.
  from: Address | null;
  // Goes up by one with each change.
  n: number;
}
export type Patch = { id: string } & Record<string, unknown>;
export type Op =
  // Adds it, or puts it in place of the one with that id. `after`: next to which; null is first.
  | { put: Surface; after?: string | null }
  // Only what changes. In lists of things with an id each is matched by it, and { id, gone: true } takes
  // one away. In records each key is matched. null takes a field away.
  // `over`: the text it was written over, so what somebody else wrote since is kept beside it.
  | { set: Patch; over?: string }
  | { move: string; after: string | null }
  | { drop: string }
  | { call: { name?: string; goal?: string; away?: boolean } };

export const MOST_SURFACES = 40;
export class WorkspaceError extends Error {}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const hasIds = (v: unknown): v is { id: string }[] => Array.isArray(v) && v.length > 0 && v.every((x) => isRecord(x) && typeof x.id === "string");
// `keys` is whether an empty record means "nothing changes" (true) or "make it empty": always the first.
const merge = (was: unknown, to: unknown): unknown => {
  if (hasIds(to) && (was === undefined || Array.isArray(was))) {
    const out = [...((was as { id: string }[] | undefined) ?? [])];
    for (const x of to) {
      const i = out.findIndex((y) => y.id === x.id);
      if ((x as { gone?: unknown }).gone === true) {
        if (i >= 0) out.splice(i, 1);
      } else if (i >= 0) out[i] = merge(out[i], x) as { id: string };
      else out.push(merge({}, x) as { id: string });
    }
    return out;
  }
  if (isRecord(to)) {
    const out = new Map(Object.entries(isRecord(was) ? was : {}));
    for (const [k, v] of Object.entries(to)) {
      if (k === "__proto__") continue;
      if (v === null) out.delete(k);
      else out.set(k, merge(out.get(k), v));
    }
    return Object.fromEntries(out);
  }
  return to;
};
// What to say to get back to `was`, touching only what `to` touched: somebody else's change to another
// part of the same surface stays.
const unmerge = (was: unknown, to: unknown): unknown => {
  if (was === undefined) return null;
  if (hasIds(to) && Array.isArray(was)) {
    const had = was as { id: string }[];
    return to.map((x) => ((h) => (!h ? { id: x.id, gone: true } : (x as { gone?: unknown }).gone === true ? h : { ...(unmerge(h, x) as object), id: x.id }))(had.find((y) => y.id === x.id)));
  }
  if (isRecord(to) && isRecord(was)) return Object.fromEntries(Object.keys(to).map((k) => [k, unmerge(was[k], to[k])]));
  return was;
};

// Two people's changes to the same words, line by line. Where both changed the same lines, both stay:
// what's there now, then what was just written.
export const mergeText = (base: string, mine: string, theirs: string): string => {
  const [o, a, b] = [base, mine, theirs].map((t) => t.split("\n")) as [string[], string[], string[]];
  const [toA, toB] = [sameLines(o, a), sameLines(o, b)];
  const out: string[] = [];
  let [i, x, y] = [0, 0, 0];
  const put = (n: number, ax: number, by: number) => {
    const old = o.slice(i, n);
    const [was, ours, now] = [old.join("\n"), a.slice(x, ax), b.slice(y, by)];
    const same = ours.join("\n") === now.join("\n");
    if (ours.join("\n") === was && ours.length === n - i) out.push(...now);
    else if ((now.join("\n") === was && now.length === n - i) || same) out.push(...ours);
    // One only wrote around these lines, and the other changed them: the change goes where they were.
    else if (within(now, old) >= 0) out.push(...now.slice(0, within(now, old)), ...ours, ...now.slice(within(now, old) + old.length));
    else if (within(ours, old) >= 0) out.push(...ours.slice(0, within(ours, old)), ...now, ...ours.slice(within(ours, old) + old.length));
    else out.push(...now, ...(now.length && ours.length ? [""] : []), ...ours);
  };
  for (let n = 0; n < o.length; n++) {
    const [ax, by] = [toA.get(n), toB.get(n)];
    if (ax === undefined || by === undefined) continue;
    put(n, ax, by);
    out.push(o[n] as string);
    [i, x, y] = [n + 1, ax + 1, by + 1];
  }
  put(o.length, a.length, b.length);
  return out.join("\n");
};
// Where these lines are, together and in order, inside those.
const within = (lines: string[], these: string[]): number => (these.some(Boolean) ? lines.findIndex((_, i) => i + these.length <= lines.length && these.every((l, j) => lines[i + j] === l)) : -1);
// Which line of `b` each line of `a` still is.
const sameLines = (a: string[], b: string[]): Map<number, number> => {
  const out = new Map<number, number>();
  let [from, ea, eb] = [0, a.length, b.length];
  while (from < ea && from < eb && a[from] === b[from]) out.set(from, from++);
  while (ea > from && eb > from && a[ea - 1] === b[eb - 1]) out.set(--ea, --eb);
  const [n, m] = [ea - from, eb - from];
  // Too much changed to line up: it's read as one change.
  if (!n || !m || n * m > 4_000_000) return out;
  const long = new Uint16Array((n + 1) * (m + 1));
  const at = (i: number, j: number) => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) long[at(i, j)] = a[from + i] === b[from + j] ? (long[at(i + 1, j + 1)] ?? 0) + 1 : Math.max(long[at(i + 1, j)] ?? 0, long[at(i, j + 1)] ?? 0);
  for (let i = 0, j = 0; i < n && j < m; )
    if (a[from + i] === b[from + j]) out.set(from + i++, from + j++);
    else if ((long[at(i + 1, j)] ?? 0) >= (long[at(i, j + 1)] ?? 0)) i++;
    else j++;
  return out;
};

// One change after another. All of them happen or none do. `back` undoes them.
export const arrange = (w: Workspace, ops: Op[]): { workspace: Workspace; back: Op[] } => {
  let s = [...w.surfaces];
  let head = { name: w.name, goal: w.goal, away: w.away };
  const back: Op[] = [];
  const at = (id: string): number => {
    const i = s.findIndex((x) => x.id === id);
    if (i < 0) throw new WorkspaceError(`There's no “${id}” in this workspace.${s.length ? ` There's ${s.map((x) => x.id).join(", ")}.` : ""}`);
    return i;
  };
  const before = (i: number): string | null => s[i - 1]?.id ?? null;
  const into = (x: Surface, after: string | null | undefined) => {
    if (after === undefined) s.push(x);
    else s.splice(after === null ? 0 : at(after) + 1, 0, x);
  };
  for (const op of ops) {
    if ("put" in op) {
      const i = s.findIndex((x) => x.id === op.put.id);
      if (i >= 0) {
        back.unshift({ put: s[i] as Surface, after: before(i) });
        s = s.map((x, j) => (j === i ? op.put : x));
        if (op.after !== undefined && op.after !== op.put.id) {
          s.splice(i, 1);
          into(op.put, op.after);
        }
      } else {
        if (s.length >= MOST_SURFACES) throw new WorkspaceError(`A workspace holds ${MOST_SURFACES} at most. Take something away first.`);
        into(op.put, op.after);
        back.unshift({ drop: op.put.id });
      }
    } else if ("set" in op) {
      const i = at(op.set.id);
      const was = s[i] as Surface;
      const mine = op.set.text;
      const set: Patch = typeof mine === "string" && op.over !== undefined && was.text !== undefined && was.text !== op.over ? { ...op.set, text: mergeText(op.over, mine, was.text) } : op.set;
      // Undone, only these words go back: what's written after them stays.
      back.unshift({ set: { ...(unmerge(was, set) as object), id: was.id }, ...(typeof set.text === "string" && was.text !== undefined ? { over: set.text } : {}) });
      s = s.map((x, j) => (j === i ? { ...(merge(was, set) as Surface), id: was.id } : x));
    } else if ("move" in op) {
      if (op.after === op.move) continue;
      const i = at(op.move);
      back.unshift({ move: op.move, after: before(i) });
      const [x] = s.splice(i, 1);
      if (x) into(x, op.after);
    } else if ("drop" in op) {
      const i = at(op.drop);
      back.unshift({ put: s[i] as Surface, after: before(i) });
      s.splice(i, 1);
    } else {
      back.unshift({ call: Object.fromEntries(Object.keys(op.call).map((k) => [k, head[k as keyof typeof head]])) });
      head = { ...head, ...op.call };
    }
  }
  return { workspace: { ...w, ...head, surfaces: s, n: w.n + 1 }, back };
};

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
// What changed, for the history: "Added Pricing. Moved Offer."
export const opWords = (w: Workspace, ops: Op[]): string => {
  const name = (id: string) => `“${w.surfaces.find((x) => x.id === id)?.name ?? id}”`;
  const said = ops.map((o) => {
    if ("put" in o) return `${w.surfaces.some((x) => x.id === o.put.id) ? "Changed" : "Added"} “${o.put.name}”`;
    if ("set" in o) return Object.keys(o.set).every((k) => ["id", "w", "h"].includes(k)) ? `Resized ${name(o.set.id)}` : `Changed ${name(o.set.id)}`;
    if ("move" in o) return `Moved ${name(o.move)}`;
    if ("drop" in o) return `Took away ${name(o.drop)}`;
    return o.call.away === undefined ? "Renamed it" : o.call.away ? "Put it away" : "Brought it back";
  });
  const once = [...new Set(said)];
  return once.length > 3 ? `${once.slice(0, 2).join(". ")}, and ${plural(once.length - 2, "more change")}.` : `${once.join(". ")}.`;
};

export const newIdIn = (w: Workspace, name: string): string => {
  const base = name.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 40).replace(/-+$/, "") || "surface";
  for (let i = 1; ; i++) {
    const id = i === 1 ? base : `${base}-${i}`;
    if (!w.surfaces.some((x) => x.id === id)) return id;
  }
};

// ---- the room each gets, when nobody said

const ROOM: Record<Shows, [w: number, h: number]> = { canvas: [8, 7], document: [5, 5], list: [4, 5], compare: [8, 5], model: [12, 6], offer: [12, 8], preview: [6, 7], run: [4, 5], proof: [4, 5], loop: [8, 5], made: [6, 6], system: [12, 5] };
export interface Placed {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
// Left to right, then down: a row that would be left with a gap is stretched to fill it. `across` is 12
// on a wide screen and fewer on a narrow one, so the same workspace is recomposed, never scrolled sideways.
// `needs`: rows enough for what each holds now, for those nobody gave a height.
export const layOut = (surfaces: Surface[], across: number, needs?: ReadonlyMap<string, number>): { placed: Placed[]; tall: number } => {
  const rows: { x: Surface; w: number; h: number; set: boolean }[][] = [];
  let used = 0;
  for (const x of surfaces) {
    const [dw, dh] = ROOM[x.shows];
    const only = surfaces.length === 1;
    const ask = x.w ?? (only ? 12 : dw);
    // On a narrow screen anything over half goes the whole way across.
    const w = across >= 12 ? Math.min(12, ask) : across <= 4 ? across : ask > 6 ? across : Math.max(Math.ceil(across / 2), Math.min(across, ask));
    const row = rows.at(-1);
    const item = { x, w, h: Math.max(x.fold ? 1 : 2, Math.min(24, x.h ?? needs?.get(x.id) ?? dh)), set: x.w !== undefined };
    if (row && used + w <= across) {
      row.push(item);
      used += w;
    } else {
      rows.push([item]);
      used = w;
    }
  }
  const placed: Placed[] = [];
  let y = 0;
  for (const row of rows) {
    const tall = Math.max(...row.map((i) => i.h));
    let left = across - row.reduce((n, i) => n + i.w, 0);
    const free = row.filter((i) => !i.set);
    for (let i = 0; left > 0 && free.length; i = (i + 1) % free.length, left--) (free[i] as { w: number }).w++;
    let x = 0;
    for (const i of row) {
      placed.push({ id: i.x.id, x, y, w: i.w, h: i.x.h === undefined ? tall : i.h });
      x += i.w;
    }
    y += tall;
  }
  return { placed, tall: y };
};

// What a business shows before anyone has arranged anything: what needs a person, what's being done,
// what could be done next, and what happens by itself.
export const firstWorkspace = (name: string): Workspace => ({
  id: "main",
  name,
  goal: "",
  away: false,
  from: null,
  n: 0,
  surfaces: [
    { id: "ideas", shows: "canvas", name: "Where it could go", look: { kind: "idea", limit: 60 }, w: 8 },
    { id: "waiting", shows: "list", name: "Waiting on you", look: { kind: "waiting", limit: 50 }, w: 4 },
    { id: "work", shows: "run", name: "Agents at work", look: { kind: "work", limit: 30 } },
    { id: "loops", shows: "list", name: "What happens by itself", look: { kind: "flow", limit: 30 } },
    { id: "numbers", shows: "list", name: "Who is looking", look: { kind: "page", limit: 12 }, as: "chart" },
  ],
});
