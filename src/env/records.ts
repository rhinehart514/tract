// The records a pack teaches Tract to keep (docs/adr/0056). Nothing is stored for them: each is what was
// said of it, laid together when someone looks, by the rules the pack gave (./recordrules.ts).

import { localDay, shortDay } from "../core/dates.ts";
import { fold, fromPrivate, valueWhy, type Folded, type Guess, type ReadOnce } from "./recordrules.ts";
import { webLink } from "../core/ref.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { FieldValue, Link, PackField, PackKind, RecordRead, Value } from "../protocol/types.ts";
import { oneLine, plainText, valueText } from "../protocol/words.ts";
import { GtmError } from "../shared/errors.ts";
import { packActs, type Ctx, type Draft, type Kind } from "./kinds.ts";
import { readThinking } from "./ideas.ts";
import { allows, plainAddress, type GrantedPack, type Said } from "./said.ts";

export const isRecordKind = (id: string): boolean => id.includes("/");
const KEY = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,99}$/u;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const no = (says: string, code = "invalid"): never => {
  throw new GtmError(says, code === "not_found" ? 404 : 400, code);
};

interface Def {
  kind: PackKind;
  g: GrantedPack;
}
interface Rec {
  key: string;
  readings: ReadOnce[];
  guesses: Map<string, Guess>;
}
export interface Holder {
  kind: string;
  key: string;
  name: string;
  // Held through a private link: that it's held may be said, and by what only to whoever may see people.
  closed: boolean;
}
export interface Book {
  // What holds an address, whichever kind it is and whatever kind it leads to.
  holding(to: string): Holder[];
  defs: Map<string, Def>;
  of(kind: string): { key: string; rec: Rec; f: Folded; holders: Holder[] }[];
  one(kind: string, key: string): { key: string; rec: Rec; f: Folded; holders: Holder[] } | undefined;
}

export const defsIn = async (said: Said, space: string): Promise<Map<string, Def>> => new Map((await said.kindPacks(space)).flatMap((g) => (g.pack.kinds ?? []).map((kind) => [kind.id, { kind, g }] as const)));

// Where a link leads, whether it was said as a key or as an address.
const linkTo = (space: string, f: PackField, v: string): string => (v.includes("/") ? plainAddress(v) : addressOf(space, f.of ?? "", v));

// Everything kept of a product's own kinds, read once a look.
export const bookOf = async (said: Said, space: string, today: string): Promise<Book> => {
  const defs = await defsIn(said, space);
  const recs = new Map<string, Map<string, Rec>>([...defs.keys()].map((id) => [id, new Map()]));
  const of = (kind: string, key: string): Rec | undefined => {
    const all = recs.get(kind);
    if (!all) return undefined;
    let r = all.get(key);
    if (!r) all.set(key, (r = { key, readings: [], guesses: new Map() }));
    return r;
  };
  for (const k of defs.size ? await said.records(space) : []) {
    if (k.s.is === "saw" && k.s.record) {
      const r = k.s.record;
      const g = defs.get(r.kind)?.g;
      of(r.kind, r.key)?.readings.push({ seq: k.seq, day: r.day ?? k.day, by: k.by, from: k.s.from, trusted: k.by.is === "person" || (g?.judge === true && g.key === k.key), fields: r.fields ?? {}, ...(r.name ? { name: r.name } : {}), ...(r.url ? { url: r.url } : {}), ...(r.quote ? { quote: r.quote } : {}) });
    } else if (k.s.is === "think" && k.s.fields) {
      const p = partsOfAddress(k.s.about);
      const r = recs.get(p.kind)?.get(p.id);
      for (const [id, v] of Object.entries(k.s.fields)) {
        const f = defs.get(p.kind)?.kind.fields.find((x) => x.id === id);
        if (!r || !f || valueWhy(f, v)) continue;
        if (v === null) r.guesses.delete(id);
        else r.guesses.set(id, { value: v, by: k.by, day: k.day, says: k.s.says, closed: defs.get(p.kind)?.kind.fields.some((y) => y.private && y.id in (k.s as { fields: object }).fields) ?? false });
      }
    }
  }
  // Something said of one and then taken back leaves nothing of it.
  for (const all of recs.values()) for (const [key, r] of all) if (!r.readings.length) all.delete(key);
  // What holds others is worked out first: whether something is held rests on whether its holder has ended.
  const done = new Map<string, Map<string, Folded>>();
  const held = new Map<string, Holder[]>();
  const order = [...defs.values()].sort((a, b) => Number(b.kind.fields.some((f) => f.only)) - Number(a.kind.fields.some((f) => f.only)));
  for (const { kind } of order) {
    const here = new Map<string, Folded>();
    for (const r of recs.get(kind.id)?.values() ?? []) {
      const f = fold(kind, r.key, r.readings, today, held.has(addressOf(space, kind.id, r.key)));
      here.set(r.key, f);
      if (f.ended) continue;
      for (const x of kind.fields.filter((y) => y.only)) {
        const c = f.cells.get(x.id);
        if (!c) continue;
        const to = linkTo(space, x, String(c.value));
        held.set(to, [...(held.get(to) ?? []), { kind: kind.id, key: r.key, name: f.name, closed: x.private === true }]);
      }
    }
    done.set(kind.id, here);
  }
  const row = (kind: string, rec: Rec) => ({ key: rec.key, rec, f: done.get(kind)?.get(rec.key) as Folded, holders: held.get(addressOf(space, kind, rec.key)) ?? [] });
  return {
    defs,
    holding: (to) => held.get(to) ?? [],
    of: (kind) => [...(recs.get(kind)?.values() ?? [])].map((r) => row(kind, r)),
    one: (kind, key) => ((r) => r && row(kind, r))(recs.get(kind)?.get(key)),
  };
};
const book = (c: Ctx): Promise<Book> => {
  const key = `records\0${c.product}`;
  let b = c.memo.get(key) as Promise<Book> | undefined;
  if (!b) c.memo.set(key, (b = bookOf(c.said, c.product, c.today ?? localDay())));
  return b;
};

// ---- as things

const shownValue = (f: PackField, v: Exclude<FieldValue, null>, nameOf: (v: string) => string): string | number => (typeof v === "boolean" ? (v ? "yes" : "no") : typeof v === "number" ? v : f.is === "link" ? nameOf(v) : f.is === "choice" ? v : plainText(v));
const asValue = (f: PackField, v: Exclude<FieldValue, null>, nameOf: (v: string) => string): Value => ({ id: f.id, label: f.label, value: shownValue(f, v, nameOf), ...(f.unit ? { unit: f.unit } : {}) });
const told = (v: Value): string => valueText(typeof v.value === "string" ? { ...v, value: /^\d{4}-\d{2}-\d{2}$/.test(v.value) ? shortDay(v.value) : oneLine(v.value).replace(/_/g, " ") } : v);

// What a link's name is, when it leads to something a person named.
const namer = async (c: Ctx, b: Book, kinds: PackKind[]): Promise<(at: string) => string> => {
  const thinks = kinds.some((k) => k.fields.some((f) => f.of === "goal" || f.of === "idea")) ? await readThinking(c.gtm, c.product) : null;
  return (at) => {
    const p = partsOfAddress(at);
    return b.one(p.kind, p.id)?.f.name ?? thinks?.ideas.find((i) => i.at === at)?.name ?? thinks?.goals.find((g) => g.at === at)?.says ?? p.id;
  };
};

const thing = (c: Ctx, b: Book, { kind, g }: Def, r: ReturnType<Book["of"]>[number], nameOf: (at: string) => string): Draft => {
  const people = allows(c.from.people, c.product);
  const { rec } = r;
  const holders = r.holders.filter((h) => people || !h.closed);
  const closed = people ? { values: new Set<string>(), state: false } : fromPrivate(kind);
  const f: Folded = closed.state ? { ...r.f, state: null, missing: [], rests: [], standing: "observed" } : r.f;
  // Where a reading came from and its words can tell what a private field in it holds.
  const open = (seq: number) => people || !rec.readings.some((x) => x.seq === seq && kind.fields.some((y) => y.private && y.id in x.fields));
  const fields = kind.fields.filter((x) => people || !x.private);
  const at = addressOf(c.product, kind.id, r.key);
  // A link is read by the name of what it leads to; its address is in `links`.
  const named = (x: PackField) => (v: string) => oneLine(nameOf(linkTo(c.product, x, v)));
  const values: Value[] = fields.map((x) => {
    const cell = f.cells.get(x.id);
    const guess = rec.guesses.get(x.id);
    return cell ? asValue(x, cell.value, named(x)) : { id: x.id, label: x.label, value: null, ...(x.unit ? { unit: x.unit } : {}), ...(guess ? { guess: { value: shownValue(x, guess.value, named(x)), by: guess.by } } : {}) };
  });
  const links: Link[] = fields.flatMap((x) => {
    const cell = f.cells.get(x.id);
    if (x.is !== "link" || !cell) return [];
    const to = linkTo(c.product, x, String(cell.value));
    return [{ as: x.label.toLowerCase(), to, name: oneLine(nameOf(to)) }];
  });
  const waits = f.missing.map((id) => kind.fields.find((x) => x.id === id)?.label ?? id);
  const known = values.filter((v) => v.value !== null);
  const says = [waits.length ? `Can't tell yet: nobody has read “${waits.join("” or “")}”.` : "", known.length ? `${known.slice(0, 4).map((v) => `${v.label}: ${told(v)}`).join(", ")}.` : waits.length ? "" : "Nothing read about it yet."].filter(Boolean).join(" ");
  const rests = f.rests.map((id) => kind.fields.find((x) => x.id === id)?.label ?? id);
  const more = [
    ...(f.state && rests.length && !waits.length ? [`${f.state.label}: worked out from ${rests.join(", ")}. ${f.standing === "verified" ? "All of it was read by a person or a source they trust." : "No person has confirmed what was read."}`] : []),
    // What was read together is told together, with its source once.
    ...[...new Set(fields.flatMap((x) => f.cells.get(x.id)?.seq ?? []))].map((seq) => {
      const these = fields.flatMap((x) => ((cell) => (cell?.seq === seq ? [{ x, cell }] : []))(f.cells.get(x.id)));
      const { cell } = these[0] as (typeof these)[number];
      if (!open(seq)) return `${these.map(({ x, cell: y }) => `${x.label}: ${told(asValue(x, y.value, named(x)))}`).join(", ")}. Read by ${oneLine(cell.by.name)}, ${shortDay(cell.day)}. The rest of it is about a person.`;
      const url = cell.url ? webLink(cell.url) : null;
      const read = these.map(({ x, cell: y }) => `${x.label}: ${told(asValue(x, y.value, named(x)))}${y.was ? ` (it was ${told(asValue(x, y.was.value, named(x)))} on ${shortDay(y.was.day)})` : ""}`).join(", ");
      return `${read}. ${/^seen by me$/i.test(cell.from.trim()) ? `Seen by ${oneLine(cell.by.name)}` : `Read by ${oneLine(cell.by.name)} in ${oneLine(cell.from)}`}, ${shortDay(cell.day)}${url ? ` (${url})` : ""}.${cell.quote ? ` “${oneLine(cell.quote)}”` : ""}`;
    }),
    ...fields.flatMap((x) => ((y) => (y ? [`${oneLine(y.by.name)} thinks ${x.label} is ${told(asValue(x, y.value, named(x)))}${people || !y.closed ? `: ${oneLine(y.says)}` : "."}`] : []))(rec.guesses.get(x.id))),
    // Two can only hold the same thing when one that had ended came back: said, never settled quietly.
    ...(holders.length > 1 ? [`Held by more than one: ${holders.map((h) => h.name).join(", ")}. Only one can be right.`] : []),
  ];
  const holder = holders[0];
  return {
    at, kind: kind.id, name: oneLine(f.name), says, more,
    ...(f.state ? { state: f.state } : {}),
    standing: f.standing,
    day: f.day,
    values: [...values, ...(kind.values ?? []).filter((v) => !closed.values.has(v.id)).map((v): Value => ({ id: v.id, label: v.label, value: f.worked.get(v.id) ?? null, ...(v.unit ? { unit: v.unit } : {}) })), ...(holder ? [{ id: "held", label: "Held by", value: holder.name }] : [])],
    links: [...links, ...holders.map((h) => ({ as: "held by", to: addressOf(c.product, h.kind, h.key), name: h.name }))],
    can: packActs([g], kind.id),
  };
};

export const recordKind = ({ kind, g }: Def): Kind => {
  const list = async (c: Ctx): Promise<Draft[]> => {
    const b = await book(c);
    const d = b.defs.get(kind.id);
    if (!d) return [];
    const nameOf = await namer(c, b, [d.kind]);
    return b.of(kind.id).sort((x, y) => y.f.day.localeCompare(x.f.day) || x.f.name.localeCompare(y.f.name)).map((r) => thing(c, b, d, r, nameOf));
  };
  return {
    id: kind.id, one: kind.one, many: kind.many, says: `${kind.says} Kept because of the pack ${g.pack.name}.`,
    list,
    async get(c, id) {
      const b = await book(c);
      const [d, r] = [b.defs.get(kind.id), b.one(kind.id, id)];
      return d && r ? thing(c, b, d, r, await namer(c, b, [d.kind])) : null;
    },
    // What leads to it: a company's trials, a kit's trial.
    async inside(c, id) {
      const b = await book(c);
      const at = addressOf(c.product, kind.id, id);
      const nameOf = await namer(c, b, [...b.defs.values()].map((d) => d.kind));
      return [...b.defs.values()].flatMap((d) => {
        const things = b.of(d.kind.id).map((r) => thing(c, b, d, r, nameOf)).filter((t) => t.links?.some((l) => l.to === at && l.as !== "held by"));
        return things.length ? [{ kind: d.kind.id, things }] : [];
      });
    },
  };
};
// Every record of a kind as whoever asks may see it, with the names of its fields.
export const recordsIn = async (c: Ctx, kind: string): Promise<{ rows: Draft[]; fields: string[]; many: string }> => {
  const d = (await book(c)).defs.get(kind);
  if (!d) return { rows: [], fields: [], many: "of them" };
  return { rows: await recordKind(d).list(c), fields: [...d.kind.fields, ...(d.kind.values ?? [])].map((f) => f.id), many: d.kind.many };
};
// What ties records to what they name, for whoever narrows by it (./ties.ts): what's named, then what names it.
export const recordTies = async (c: Ctx): Promise<[string, string][]> => {
  const b = await book(c);
  const people = allows(c.from.people, c.product);
  return [...b.defs.values()].flatMap(({ kind }) => b.of(kind.id).flatMap((r) => kind.fields.filter((x) => people || !x.private).flatMap((x): [string, string][] => ((cell) => (x.is === "link" && cell ? [[linkTo(c.product, x, String(cell.value)), addressOf(c.product, kind.id, r.key)]] : []))(r.f.cells.get(x.id)))));
};

// ---- the kinds themselves, so anyone can find out what's kept here and how to add to it

const FIELD_IS: Record<PackField["is"], string> = { text: "words", number: "a number", day: "a day, YYYY-MM-DD", yes: "true or false", choice: "one of", link: "the key or address of a" };
const example = (space: string, k: PackKind): string => JSON.stringify({ id: "<new>", space, is: "saw", from: "<where you read it>", record: { kind: k.id, key: "<its own short name>", name: "<what people call it>", fields: Object.fromEntries(k.fields.slice(0, 4).map((f) => [f.id, f.is === "number" ? 1 : f.is === "yes" ? true : f.is === "choice" ? f.options?.[0] : f.is === "day" ? "<YYYY-MM-DD>" : `<${f.label}>`])) } });
const described = (space: string, { kind: k, g }: Def, n: number): Draft => ({
  at: addressOf(space, "kind", k.id), kind: "kind", name: k.many, says: k.says,
  more: [
    `Fields:\n${k.fields.map((f) => `${f.id} (${f.label}): ${FIELD_IS[f.is]}${f.options ? ` ${f.options.join(", ")}` : f.of ? ` ${f.of}` : ""}${f.unit ? `, in ${f.unit}` : ""}${f.only ? ". Only one may hold the same one at a time" : ""}${f.private ? ". Shown only to whoever may see people" : ""}`).join("\n")}`,
    ...(k.values?.length ? [`Worked out, and never said:\n${k.values.map((v) => `${v.id} (${v.label}): ${v.is}`).join("\n")}`] : []),
    ...(k.states?.length ? [`Its state is the first of these that holds, worked out each time:\n${k.states.map((s) => `${s.id} (${s.label})${s.if ? `: ${s.if}` : ": otherwise"}${s.ends ? ". What it held is free again" : ""}`).join("\n")}`] : []),
    `To add to one, say what you read: ${example(space, k)}`,
    "To say what you only think, say `think` about its address with the same `fields`.",
  ],
  values: [{ id: "kept", label: "On record", value: n }],
  data: { kind: k, pack: { id: g.pack.id, name: g.pack.name, version: g.pack.version } },
});
export const OWN_KINDS: Kind = {
  id: "kind", one: "Kind of record", many: "What this business keeps", says: "The kinds of record a pack taught it to keep, with the fields each has and how to add to one.",
  async list(c) {
    const b = await book(c);
    return [...b.defs.values()].map((d) => described(c.product, d, b.of(d.kind.id).length));
  },
};

// ---- before one is kept

// Why a record or a guess at one can't be kept, thrown in words for whoever said it. `there`: whether an
// address that isn't a record's leads anywhere.
export const checkRecord = async (b: Book, space: string, r: Pick<RecordRead, "kind" | "key" | "name" | "fields" | "quote">, there: (at: string) => Promise<unknown>, guess = false): Promise<void> => {
  const d = b.defs.get(r.kind);
  if (!d) return no(`${space} keeps nothing called ${r.kind.slice(0, 100)}. ${b.defs.size ? `It keeps ${[...b.defs.keys()].join(", ")}.` : "It keeps no kinds of its own yet."} To teach it one, want \`pack\` with \`kinds\` in ${space}: look at ~/act/pack.`, "not_found");
  if (!KEY.test(r.key)) no("A key is the record's own short name: letters, numbers, spaces, dots and dashes, 100 at most.");
  if ([r.key, r.name, r.quote, ...Object.values(r.fields ?? {})].some((v) => typeof v === "string" && EMAIL.test(v))) no("Leave email addresses out. Use the name the source gives them.");
  if (!guess && !r.name && !Object.keys(r.fields ?? {}).length) no("Say at least one of its `fields`, or its `name`.");
  for (const [id, v] of Object.entries(r.fields ?? {})) {
    const f = d.kind.fields.find((x) => x.id === id);
    if (!f) {
      const made = d.kind.values?.some((x) => x.id === id) || id === "state" || d.kind.states?.some((x) => x.id === id);
      return no(made ? `“${id}” is worked out from what was read, so nobody can say it. Say what you read instead: ${d.kind.fields.map((x) => x.id).join(", ")}.` : `A ${d.kind.one.toLowerCase()} has no “${id}”. It has ${d.kind.fields.map((x) => x.id).join(", ")}.`);
    }
    const why = valueWhy(f, v);
    if (why) no(`${why}.`);
    if (f.is !== "link" || v === null) continue;
    const to = linkTo(space, f, String(v));
    const p = partsOfAddress(to);
    if (p.space !== space || p.kind !== f.of) no(`${id} leads to ${f.of}, in ${space}: ${addressOf(space, f.of ?? "", "…")}.`);
    if (to === addressOf(space, r.kind, r.key)) no(`${id} can't lead to itself.`);
    if (isRecordKind(p.kind) ? !b.one(p.kind, p.id) : !(await there(to))) no(`There's no ${f.of} called “${p.id}” yet. Say that one first.`, "not_found");
    if (!f.only || guess) continue;
    const other = b.holding(to).find((h) => h.kind !== r.kind || h.key !== r.key);
    if (other) no(`${b.one(p.kind, p.id)?.f.name ?? p.id} is already held by ${other.closed ? "another record" : `${other.name} [${addressOf(space, other.kind, other.key)}]`}. It's free once that ends, or its ${f.label} is cleared.`);
  }
};
// How it stands now that this was said, in a line for whoever said it.
export const recordSays = (b: Book, space: string, kind: string, key: string, people: boolean): string => {
  const r = b.one(kind, key);
  const d = b.defs.get(kind);
  if (!r || !d) return "";
  if (!people && fromPrivate(d.kind).state) return `${r.f.name} [${addressOf(space, kind, key)}].`;
  const waits = r.f.missing.map((id) => d.kind.fields.find((x) => x.id === id)?.label ?? id);
  return `${r.f.name} [${addressOf(space, kind, key)}]${r.f.state ? ` is now: ${r.f.state.label}${waits.length ? `, until somebody reads “${waits.join("” or “")}”` : ""}` : ""}.`;
};
