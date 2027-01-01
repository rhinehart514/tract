// An offer tried on everybody on record before anyone is written to (docs/adr/0057). What a person sets
// and what they guess are a model's inputs; what the record says of each one is read from its fields; and
// whether it pays off for that one is worked out, never said. What nobody has read stays unknown, so a
// company isn't counted as a yes or a no on a guess nobody made. Pure: the app runs it on every drag, and
// an agent asking reads the same answer.

import { amount, type Input, type Model, ModelError, ready, readFormula, rangeOf, type Ready } from "./model.ts";
import { slugify } from "./text.ts";

export interface Words {
  title: string;
  body: string;
}
export interface Offer {
  // The inputs that are the person's to set. The rest are guesses about the people it's for.
  yours: string[];
  // Whether it pays off for one of them: a formula over inputs, outputs and the record's fields.
  fits: string;
  // The output that says how well, in the order they're shown by.
  by: string;
  // The output that's yours when one of them takes it.
  mine?: string;
  // Fields of the record worth showing beside a name.
  shows?: string[];
  // What goes to one of them, with {name}, {price} or any field. "all", or a way's own.
  words?: Record<string, Words>;
  // The page they'd land on, as HTML with the same blanks.
  page?: string;
  // What can happen with one of them, in order: {is} is a formula, like known.paid_on. Somebody who
  // answered no still answered, so each is read from what's on record and not from its state.
  steps?: { id: string; name: string; is: string }[];
  passes?: { step: string; n: number; by: string };
}
// As much of a record as this reads.
export interface Tried {
  at: string;
  name: string;
  state?: { id: string; label: string } | null | undefined;
  values?: { id: string; label: string; value: string | number | null; unit?: string | undefined }[] | undefined;
}
export type Set_ = Record<string, number>;
export interface Answer {
  at: string;
  name: string;
  // Null: it can't be told until somebody reads `missing`.
  fits: boolean | null;
  missing: string[];
  outs: Record<string, number>;
}

class Unread extends Error {
  readonly field: string;
  constructor(field: string) {
    super(field);
    this.field = field;
  }
}
const numberOf = (v: string | number): number => (typeof v === "number" ? v : v === "yes" ? 1 : v === "no" ? 0 : /^\d{4}-\d{2}-\d{2}$/.test(v) ? Math.round(Date.parse(`${v}T00:00:00Z`) / 86_400_000) : NaN);

export interface Reader {
  offer: Offer;
  model: Model;
  r: Ready;
  fits: (s: Record<string, number>) => number;
}
// Reads one, or says in words what's wrong with it. `fields`: what the records have, when that's known.
export const readOffer = (offer: Offer, model: Model, fields?: string[]): Reader => {
  const ins = new Set(model.inputs.map((x) => x.id));
  const outs = new Set(model.outputs.map((x) => x.id));
  const used = new Set<string>();
  for (const o of model.outputs) for (const u of readFormula(o.is).uses) used.add(u);
  const f = readFormula(offer.fits);
  for (const s of offer.steps ?? []) for (const u of readFormula(s.is).uses) used.add(u);
  if (offer.passes && !offer.steps?.some((s) => s.id === offer.passes?.step)) throw new ModelError(`It passes at “${offer.passes.step}”, which isn't one of its steps.`);
  for (const u of f.uses) used.add(u);
  const field = (u: string) => (u.startsWith("known.") ? u.slice(6) : u);
  const theirs = [...used].filter((u) => !ins.has(u) && !outs.has(u));
  for (const u of theirs) {
    if (u === "month" || u.startsWith("was.")) throw new ModelError("An offer is worked out once for each of them, so it can't go month by month.");
    if (fields && !fields.includes(field(u))) throw new ModelError(`It uses “${u}”, which isn't one of its numbers or something kept about them.`);
  }
  for (const y of offer.yours) if (!ins.has(y)) throw new ModelError(`There's no number called “${y}” for you to set.`);
  for (const o of [offer.by, ...(offer.mine ? [offer.mine] : [])]) if (!outs.has(o)) throw new ModelError(`“${o}” isn't one of the things it works out.`);
  return { offer, model, r: ready(model, new Set(theirs)), fits: f.run };
};

export const setOf = (m: Model, way: string | undefined): Set_ => ({ ...Object.fromEntries(m.inputs.map((x) => [x.id, x.value])), ...(m.cases?.find((c) => c.id === way)?.set ?? {}) });

type Run = (s: Record<string, number>) => number;
const scopeOf = (o: Reader, set: Set_, row: Tried, outs: Record<string, number>): Record<string, number> => {
  const values = new Map((row.values ?? []).map((v) => [v.id, v]));
  return new Proxy<Record<string, number>>({}, {
    get: (_, key) => {
      const k = String(key);
      if (k in set) return set[k];
      if (k in outs) return outs[k];
      if (k.startsWith("known.")) return values.get(k.slice(6))?.value == null ? 0 : 1;
      // Worked out from something nobody has read: unknown for the same reason.
      if (o.model.outputs.some((x) => x.id === k)) throw new Unread("");
      const v = values.get(k);
      const n = v?.value == null ? NaN : numberOf(v.value);
      if (Number.isNaN(n)) throw new Unread(v?.label ?? k);
      return n;
    },
  });
};
// Null when it rests on something nobody has read.
const settle = (run: Run, scope: Record<string, number>, missing: Set<string> | null): number | null => {
  try {
    const n = run(scope);
    return Number.isFinite(n) ? n : 0;
  } catch (e) {
    if (!(e instanceof Unread)) throw e;
    if (e.field) missing?.add(e.field);
    return null;
  }
};

export const tryOn = (o: Reader, set: Set_, row: Tried): Answer => {
  const missing = new Set<string>();
  const outs: Record<string, number> = {};
  const scope = scopeOf(o, set, row, outs);
  const attempt = (run: Run): number | null => settle(run, scope, missing);
  for (const s of o.r.steps) {
    const n = attempt(s.run);
    if (n !== null) outs[s.id] = n;
  }
  const fits = attempt(o.fits);
  return { at: row.at, name: row.name, fits: fits === null ? null : fits !== 0, missing: fits === null ? [...missing] : [], outs };
};

export interface Tally {
  answers: Answer[];
  yes: number;
  no: number;
  unknown: number;
  // What's yours if every one it pays off for took it.
  mine: number | null;
}
const RANK = (a: Answer): number => (a.fits === true ? 0 : a.fits === false ? 1 : 2);
export const tally = (o: Reader, set: Set_, rows: Tried[]): Tally => {
  const answers = rows.map((r) => tryOn(o, set, r));
  const yes = answers.filter((a) => a.fits === true);
  const { mine, by } = o.offer;
  return {
    answers: answers.sort((a, b) => RANK(a) - RANK(b) || (b.outs[by] ?? 0) - (a.outs[by] ?? 0) || a.name.localeCompare(b.name)),
    yes: yes.length,
    no: answers.filter((a) => a.fits === false).length,
    unknown: answers.filter((a) => a.fits === null).length,
    mine: mine ? yes.reduce((n, a) => n + (a.outs[mine] ?? 0), 0) : null,
  };
};

// How many it pays off for, all along one number's range with the others where they are: the track a
// person drags on is the market itself.
export const along = (o: Reader, set: Set_, rows: Tried[], x: Input, points = 32): { at: number; yes: number }[] => {
  const { min, max } = rangeOf(x);
  return Array.from({ length: points + 1 }, (_, i) => {
    const at = min + ((max - min) * i) / points;
    return { at, yes: rows.filter((r) => tryOn(o, { ...set, [x.id]: at }, r).fits === true).length };
  });
};

// ---- the words, with each blank filled from what's known. A blank nobody can fill is left showing.

const BLANK = /\{([a-z][a-z0-9_]*)\}/gi;
export const fill = (text: string, o: Pick<Reader, "model">, set: Set_, row: Tried | null): { text: string; missing: string[] } => {
  const missing: string[] = [];
  const out = text.replace(BLANK, (all, id: string) => {
    if (id === "name") return row?.name ?? all;
    const x = o.model.inputs.find((y) => y.id === id);
    if (x) return amount(set[id] ?? x.value, x.unit);
    const v = row?.values?.find((y) => y.id === id);
    if (v?.value != null) return String(v.value);
    missing.push(v?.label ?? id);
    return all;
  });
  return { text: out, missing: [...new Set(missing)] };
};
const escape = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// What's read from somebody else's site is words in the page, never markup.
export const fillPage = (html: string, o: Pick<Reader, "model">, set: Set_, row: Tried | null): { text: string; missing: string[] } =>
  fill(html, o, set, row && { ...row, name: escape(row.name), values: row.values?.map((v) => (typeof v.value === "string" ? { ...v, value: escape(v.value) } : v)) });
export const wordsOf = (o: Offer, way: string | undefined): Words | null => o.words?.[way ?? ""] ?? o.words?.all ?? null;

// The name a letter to one of them is kept under: the same each time it's drafted, and nobody else's.
// Two names can read the same once they're made plain ("Acme Inc", "Acme-Inc"), so the whole address is in it.
export const draftId = (surface: string, way: string | undefined, to: string): string => {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (const c of JSON.stringify([surface, way ?? "", to])) {
    const n = c.codePointAt(0) ?? 0;
    a = Math.imul(a ^ n, 2654435761);
    b = Math.imul(b ^ n, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  const mark = [a, b].map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
  return `${slugify(`${way ?? "offer"}-${to.split("/").at(-1) ?? ""}`) || "offer"}-${mark}`;
};

// ---- what came back

export interface Came {
  steps: { id: string; name: string; n: number }[];
  // Of those who got to the first step: how many went further, among the ones it was said to pay off for
  // and the ones it wasn't. This is what says whether the offer's sums mean anything.
  right: { fit: { of: number; on: number }; not: { of: number; on: number } } | null;
  // Who got to the step it passes at: for them it isn't a guess any more.
  there: string[];
}
export const cameBack = (o: Reader, set: Set_, rows: Tried[], answers: Answer[]): Came => {
  const steps = (o.offer.steps ?? []).map((s) => ({ ...s, run: readFormula(s.is).run }));
  // A step can rest on what was worked out for them, so it's read with the same numbers.
  const outs = new Map(answers.map((a) => [a.at, a.outs]));
  const got = new Map(rows.map((r) => [r.at, steps.map((s) => settle(s.run, scopeOf(o, set, r, outs.get(r.at) ?? {}), null) === 1)]));
  const side = (is: boolean) => ((mine) => ({ of: mine.length, on: mine.filter((a) => got.get(a.at)?.[1]).length }))(answers.filter((a) => a.fits === is && got.get(a.at)?.[0]));
  const count = (i: number) => [...got.values()].filter((g) => g[i]).length;
  return {
    steps: steps.map(({ id, name }, i) => ({ id, name, n: count(i) })),
    right: count(1) ? { fit: side(true), not: side(false) } : null,
    there: ((i) => [...got].filter(([, g]) => g[i]).map(([at]) => at))(steps.findIndex((s) => s.id === o.offer.passes?.step)),
  };
};

// What happened last, newest first: the steps kept as a day.
export const latest = (o: Reader, rows: Tried[], most = 5): { at: string; name: string; step: string; day: string }[] =>
  (o.offer.steps ?? [])
    .flatMap((s, i) => {
      const field = /^known\.([a-z0-9_]+)$/i.exec(s.is.trim())?.[1];
      return rows.flatMap((r) => ((v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? [{ at: r.at, name: r.name, step: s.name, day: v, i }] : []))(r.values?.find((x) => x.id === field)?.value));
    })
    .sort((a, b) => b.day.localeCompare(a.day) || b.i - a.i)
    .slice(0, most)
    .map(({ at, name, step, day }) => ({ at, name, step, day }));

// One offer in words, for an agent and the terminal.
export const offerWords = (o: Reader, rows: Tried[], way: string | undefined, many: string): string[] => {
  const say = (name: string, w: string | undefined) => ((t) => `${name}: pays off for ${t.yes} of ${rows.length} ${many}${t.unknown ? `, ${t.unknown} can't be told yet` : ""}.`)(tally(o, setOf(o.model, w), rows));
  const guesses = o.model.inputs.filter((x) => !o.offer.yours.includes(x.id) && !x.from);
  return [
    ...(o.model.cases?.length ? o.model.cases.map((c) => say(c.id === way ? `${c.name} (the one open)` : c.name, c.id)) : [say("As it stands", way)]),
    ...(guesses.length ? [`Rests on guesses: ${guesses.map((x) => `${x.name} ${amount(setOf(o.model, way)[x.id] ?? x.value, x.unit)}`).join(", ")}. Nobody has said they'd buy.`] : []),
  ];
};
