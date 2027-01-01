// The kinds of record a pack teaches (docs/adr/0056): what each field may hold, what a record comes to
// once every reading of it is laid on the last, and the state its rules give it. Three things hold
// whatever the pack says: a field nobody has read is unknown and no rule gets past it, a guess is never
// read as a fact, and a state is worked out and can't be said. Pure.

import type { Day, FieldValue, PackField, PackKind, Standing, State, Tone, Who } from "../protocol/types.ts";
import { ModelError, readFormula, type Read } from "../core/model.ts";

// Names a formula reads that aren't fields: today, whether it's been read, the day it was, and whether
// another record holds this one.
const TAKEN = new Set(["today", "known", "read", "held", "name", "day", "state", "standing", "business", "act", "of", "on", "if", "min", "max", "round", "floor", "ceil", "abs", "sqrt"]);
export const FIELD_ID = /^[a-z][a-z0-9_]{0,39}$/;

export const dayNumber = (d: Day): number => Math.round(Date.parse(`${d}T00:00:00Z`) / 86_400_000);
const isDay = (v: unknown): v is Day => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

const formulas = new Map<string, Read>();
const formula = (text: string): Read => {
  let f = formulas.get(text);
  if (!f) {
    if (formulas.size > 5000) formulas.clear();
    formulas.set(text, (f = readFormula(text)));
  }
  return f;
};

// What's wrong with a kind as its maker wrote it, or "" when nothing is.
export const kindWhy = (k: PackKind): string => {
  const ids = new Set<string>();
  for (const x of [...k.fields, ...(k.values ?? [])]) {
    if (TAKEN.has(x.id)) return `${k.id}: “${x.id}” already means something here. Call it something else.`;
    if (ids.has(x.id)) return `${k.id}: two things are called “${x.id}”.`;
    ids.add(x.id);
  }
  for (const f of k.fields) {
    if ((f.is === "choice") !== Boolean(f.options?.length)) return `${k.id}: ${f.id} needs \`options\` if it's a choice, and none if it isn't.`;
    if ((f.is === "link") !== Boolean(f.of)) return `${k.id}: ${f.id} needs \`of\`, the kind it leads to, if it's a link, and none if it isn't.`;
    if (f.only && f.is !== "link") return `${k.id}: only a link can be \`only\`, and ${f.id} isn't one.`;
  }
  const states = new Set<string>();
  for (const [i, s] of (k.states ?? []).entries()) {
    if (s.id === "unknown" || states.has(s.id)) return `${k.id}: ${s.id === "unknown" ? "“unknown” is what it's called when a rule can't be told yet" : `two states are called “${s.id}”`}.`;
    states.add(s.id);
    if (s.if === undefined && i < (k.states?.length ?? 0) - 1) return `${k.id}: “${s.id}” has no \`if\`, so nothing after it could ever be reached. Put it last.`;
  }
  const may = (text: string, upTo: number): string => {
    let uses: Set<string>;
    try {
      uses = formula(text).uses;
    } catch (e) {
      if (e instanceof ModelError) return `${k.id}: ${e.message}`;
      throw e;
    }
    for (const u of uses) {
      const [a = "", b] = u.split(".");
      if (u === "today") continue;
      if (u === "held") {
        // Whose state frees what it holds can't rest on being held itself: that could go round for ever.
        if (k.fields.some((f) => f.only)) return `${k.id}: it holds others, so it can't go by \`held\` too.`;
        continue;
      }
      if (b !== undefined && (a === "known" || a === "read")) {
        if (!k.fields.some((f) => f.id === b)) return `${k.id}: there's no field called “${b}”, in “${text}”.`;
        continue;
      }
      if (b !== undefined) {
        const f = k.fields.find((x) => x.id === a);
        if (f?.is !== "choice" || !f.options?.includes(b)) return `${k.id}: “${u}” isn't one of a choice's options, in “${text}”.`;
        continue;
      }
      const f = k.fields.find((x) => x.id === a);
      if (f && !["number", "day", "yes"].includes(f.is)) return `${k.id}: “${a}” isn't a number, a day or a yes, so a rule can't count with it. Use known.${a}${f.is === "choice" ? ` or ${a}.${f.options?.[0] ?? "option"}` : ""}.`;
      const v = (k.values ?? []).findIndex((x) => x.id === a);
      if (!f && (v < 0 || v >= upTo)) return `${k.id}: “${a}” isn't a field, or comes later than what uses it, in “${text}”.`;
    }
    return "";
  };
  for (const [i, v] of (k.values ?? []).entries()) {
    const why = may(v.is, i);
    if (why) return why;
  }
  for (const s of k.states ?? []) {
    const why = s.if === undefined ? "" : may(s.if, Infinity);
    if (why) return why;
  }
  return "";
};

// What would tell somebody about a private field without naming it: the values worked out from one, through
// others too, and whether the state is.
export const fromPrivate = (k: PackKind): { values: Set<string>; state: boolean } => {
  const closed = new Set(k.fields.filter((f) => f.private).map((f) => f.id));
  const rests = (text: string) => [...formula(text).uses].some((u) => u.split(".").some((x) => closed.has(x)));
  const values = new Set<string>();
  // A value only reads ones before it, so once through is enough.
  for (const v of closed.size ? (k.values ?? []) : []) if (rests(v.is)) { closed.add(v.id); values.add(v.id); }
  return { values, state: closed.size > 0 && (k.states ?? []).some((x) => x.if !== undefined && rests(x.if)) };
};

// What's wrong with a value for a field, or "".
export const valueWhy = (f: PackField, v: FieldValue): string => {
  if (v === null) return "";
  switch (f.is) {
    case "number":
      return typeof v === "number" && Number.isFinite(v) ? "" : `${f.id} is a number`;
    case "yes":
      return typeof v === "boolean" ? "" : `${f.id} is true or false`;
    case "day":
      return isDay(v) ? "" : `${f.id} is a day, YYYY-MM-DD`;
    case "choice":
      return typeof v === "string" && f.options?.includes(v) ? "" : `${f.id} is one of ${f.options?.join(", ") ?? ""}`;
    case "link":
      return typeof v === "string" && v.trim() ? "" : `${f.id} is the key or the address of ${f.of ?? "another record"}`;
    case "text":
      return typeof v === "string" && v.trim() ? "" : `${f.id} is words`;
  }
};

export interface ReadOnce {
  seq: number;
  day: Day;
  by: Who;
  from: string;
  // A person read it, or the source the person trusted with this pack.
  trusted: boolean;
  name?: string;
  url?: string;
  quote?: string;
  fields: Record<string, FieldValue>;
}
export interface Cell extends Omit<ReadOnce, "fields" | "name"> {
  value: Exclude<FieldValue, null>;
  // What it was before this, when that was something else.
  was?: { value: Exclude<FieldValue, null>; day: Day };
}
export interface Guess {
  value: Exclude<FieldValue, null>;
  by: Who;
  day: Day;
  says: string;
  // Said together with a guess at a private field, so its words may give that away.
  closed: boolean;
}
export interface Folded {
  name: string;
  day: Day;
  cells: Map<string, Cell>;
  worked: Map<string, number | null>;
  state: State | null;
  // Fields its state waits on: nobody has read them.
  missing: string[];
  // The ones it was worked out from.
  rests: string[];
  ended: boolean;
  standing: Standing;
}

class Unread extends Error {
  readonly field: string;
  constructor(field: string) {
    super(field);
    this.field = field;
  }
}

// Every reading of one record, the latest day last, and what follows from them on `today`.
export const fold = (k: PackKind, key: string, readings: ReadOnce[], today: Day, held = false): Folded => {
  const cells = new Map<string, Cell>();
  let name = key;
  let day = "";
  for (const r of [...readings].sort((a, b) => a.day.localeCompare(b.day) || a.seq - b.seq)) {
    if (r.name) name = r.name;
    if (r.day > day) day = r.day;
    for (const [id, value] of Object.entries(r.fields)) {
      const f = k.fields.find((x) => x.id === id);
      // A kind can have changed since: what no longer fits it stays on record and isn't read.
      if (!f || valueWhy(f, value)) continue;
      if (value === null) {
        cells.delete(id);
        continue;
      }
      const had = cells.get(id);
      const was = had && (had.value === value ? had.was : { value: had.value, day: had.day });
      cells.set(id, { seq: r.seq, day: r.day, by: r.by, from: r.from, trusted: r.trusted, ...(r.url ? { url: r.url } : {}), ...(r.quote ? { quote: r.quote } : {}), value, ...(was ? { was } : {}) });
    }
  }
  const now = dayNumber(today);
  const worked = new Map<string, number | null>();
  // What the state was worked out from, so it's only called verified when all of it was read by someone trusted.
  const rests = new Set<string>();
  let others: boolean;
  const number = (name: string): number => {
    if (name === "today") return now;
    if (name === "held") {
      others = true;
      return held ? 1 : 0;
    }
    const [a = "", b] = name.split(".");
    const id = a === "known" || a === "read" ? (b as string) : a;
    const c = cells.get(id);
    if (k.fields.some((f) => f.id === id)) rests.add(id);
    if (a === "known") return c ? 1 : 0;
    const v = (k.values ?? []).find((x) => x.id === a);
    if (v) return formula(v.is).run(scope);
    if (!c) throw new Unread(id);
    if (a === "read") return dayNumber(c.day);
    if (b !== undefined) return c.value === b ? 1 : 0;
    return typeof c.value === "number" ? c.value : typeof c.value === "boolean" ? Number(c.value) : dayNumber(c.value);
  };
  const scope = new Proxy<Record<string, number>>({}, { get: (_, n) => number(String(n)) });
  const run = (text: string): number | Unread => {
    try {
      const n = formula(text).run(scope);
      return Number.isFinite(n) ? n : 0;
    } catch (e) {
      if (e instanceof Unread) return e;
      throw e;
    }
  };
  for (const v of k.values ?? []) worked.set(v.id, ((n) => (typeof n === "number" ? n : null))(run(v.is)));
  rests.clear();
  others = false;
  let state: State | null = null;
  let ended = false;
  const missing: string[] = [];
  for (const s of k.states ?? []) {
    const holds = s.if === undefined ? 1 : run(s.if);
    if (typeof holds !== "number") {
      missing.push(holds.field);
      state = { id: "unknown", label: "Can't tell yet", tone: "wait" };
      break;
    }
    if (!holds) continue;
    state = { id: s.id, label: s.label, tone: s.tone satisfies Tone };
    ended = s.ends === true;
    break;
  }
  const read = [...rests].flatMap((id) => cells.get(id) ?? []);
  const sure = state !== null && !missing.length && !others && read.length > 0 && read.every((x) => x.trusted);
  return { name, day, cells, worked, state, missing, rests: [...rests].filter((id) => cells.has(id)), ended, standing: sure ? "verified" : "observed" };
};
