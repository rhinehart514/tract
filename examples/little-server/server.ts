// A whole Tract server in one file: look, say, a person's yes, packs. It was written from
// src/protocol/README.md and shares no code with Tract, only its types. Everything is in memory.
// Read it top to bottom to build your own: what's said, what follows from it, look, say, the door.

import { createHash, randomBytes, verify } from "node:crypto";
import { createServer } from "node:http";
import type { Address, Answer, Can, Day, Did, Look, Pack, Plan, Receipt, Refusal, Saw, Seen, Series, State, Statement, Thing, Want, Who } from "../../src/protocol/types.ts";

type Draft = Omit<Thing, "version">;
type Bag = Record<string, unknown>;
interface Key { id: number; who: Who; publicKey: string; spaces: string[] | null }
interface Kept { seq: number; key: Key; day: Day; s: Statement }
interface Granted { pack: Pack; judge: boolean; key: Key }
interface Kind { id: string; many: string; says: string; list(space: string): Draft[] }

// A whole request that's wrong, and one statement that's wrong.
class Wrong extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, says: string) {
    super(says);
    this.status = status;
    this.code = code;
  }
}
class No extends Error {
  readonly code: Refusal;
  constructor(code: Refusal, says: string) {
    super(says);
    this.code = code;
  }
}
const need: (ok: unknown, says: string) => asserts ok = (ok, says) => { if (!ok) throw new No("invalid", says); };

// The sorts of event with their own way in.
const OWN_WAY = new Set("found fell rose visit signup payment reply install cancel booking call donation listing subscriber other removed flagged bot_question".split(" "));
const MOST = 2_000_000;
const DAY = 86_400_000;
const isBag = (v: unknown): v is Bag => typeof v === "object" && v !== null && !Array.isArray(v);
const isDay = (v: unknown): v is Day => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const addDays = (d: Day, n: number): Day => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const today = (): Day => new Date().toISOString().slice(0, 10);
const mean = (ns: number[]) => ns.reduce((a, b) => a + b, 0) / ns.length;
const clip = (s: string) => (s.length > 140 ? `${s.slice(0, 139)}…` : s);

// The same thing always written the same way: keys in order, no spaces.
const canonical = (v: unknown): string => Array.isArray(v) ? `[${v.map(canonical).join()}]` : isBag(v) ? `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join()}}` : JSON.stringify(v ?? null);
// Refused before it's kept: something nobody can write back out would break every look after it.
const shallow = (v: unknown, left = 40): boolean => typeof v !== "object" || v === null || (left > 0 && Object.values(v).every((x) => shallow(x, left - 1)));
const digest = (v: unknown): string => `sha256:${createHash("sha256").update(canonical(v)).digest("base64")}`;

const address = (...parts: string[]): Address => parts.map(encodeURIComponent).join("/");
const partsOf = (at: Address): { space: string; kind: string; id: string } => {
  try {
    const [space = "", kind = "", id = "", more] = at.split("/").map(decodeURIComponent);
    if (more === undefined) return { space, kind, id };
  } catch {
    // Half an escape: said the same way as one part too many.
  }
  throw new Wrong(404, "not_found", `“${clip(at)}” isn't an address. One has three parts at most, like acme/page/%2Fprices.`);
};

export const createLittle = (products: Record<string, string> = { acme: "Acme" }) => {
  // ---- What's said. Only ever added to; everything else here is worked out from it.
  const keys = new Map<string, Key>();
  const log: Kept[] = [];
  const answers = new Map<number, boolean>();
  const taken = new Set<number>();
  const waiters = new Set<() => void>();
  const names = new Map(Object.entries(products));

  const addKey = (name: string, is: Who["is"], o: { publicKey?: string; spaces?: string[] } = {}): string => {
    const token = `little_${randomBytes(18).toString("base64url")}`;
    keys.set(token, { id: keys.size + 1, who: { name, is }, publicKey: o.publicKey ?? "", spaces: o.spaces ?? null });
    return token;
  };
  const allows = (key: Key, space: string) => key.spaces === null || key.spaces.includes(space);
  const saidAt = (k: Kept): Address => address(k.s.space, "said", String(k.seq));
  const keep = (key: Key, s: Statement): Kept => {
    const k: Kept = { seq: log.length + 1, key, day: today(), s };
    log.push(k);
    for (const wake of waiters) wake();
    return k;
  };
  const findSaid = (at: Address): Kept | undefined => log.find((k) => saidAt(k) === at);
  // Newest first, less what was taken back.
  const said = (space: string): Kept[] => log.filter((k) => k.s.space === space && k.s.is !== "unsay" && !taken.has(k.seq)).reverse();

  // ---- What follows from it.
  const packs = (): Granted[] => {
    const by = new Map<string, Granted>();
    // In the order the yeses came.
    for (const [seq, yes] of answers) {
      const k = log[seq - 1];
      if (!yes || k?.s.is !== "want" || k.s.space !== "~") continue;
      const input = k.s.input as { pack?: Pack; judge?: boolean; id?: string };
      if (k.s.act === "drop-pack") by.delete(input.id ?? "");
      else if (input.pack) by.set(input.pack.id, { pack: input.pack, judge: input.judge === true, key: k.key });
    }
    return [...by.values()];
  };
  const actOf = (id: string) => packs().flatMap((g) => (g.pack.acts ?? []).map((a) => ({ g, a }))).find((x) => x.a.id === id);

  const planOf = (k: Kept): Plan => {
    const s = k.s as Want;
    const input = s.input ?? {};
    const act = actOf(s.act);
    let shows = `${act?.a.label ?? s.act}\n\n${act?.a.then ?? "Its pack is gone."}\n\nWith: ${JSON.stringify(input)}`;
    if (s.act === "drop-pack") shows = `Drop ${String(input.id)}. Its numbers stop counting and its acts go.`;
    if (s.act === "pack") {
      const p = input.pack as Pack;
      const counts = (p.metrics ?? []).filter((m) => m.adds === "sum" && m.good === "up").map((m) => m.many);
      shows = [`Add ${p.name} (${p.id}, version ${p.version}). ${p.says}`, ...(p.metrics ?? []).map((m) => `It counts ${m.many}.`), input.judge && counts.length ? `Its ${counts.join(" and ")} will say whether a change worked, so say yes only if you trust ${k.key.who.name}.` : "Its numbers are only shown.", ...(p.acts ?? []).map((a) => `It can be asked to: ${a.label}. ${a.then}`)].join("\n\n");
    }
    return { want: saidAt(k), by: k.key.who, act: s.act, on: s.on ?? null, input, shows: s.why ? `${shows}\n\nWhy: ${s.why}` : shows, undo: s.act === "pack" ? "Drop the pack." : s.act === "drop-pack" ? "Add it again." : (act?.a.undo ?? null) };
  };
  const wantState = (k: Kept): State => {
    if (taken.has(k.seq)) return { id: "unsaid", label: "Taken back", tone: "quiet" };
    const yes = answers.get(k.seq);
    if (yes === undefined) return { id: "waiting", label: "Waiting for a yes", tone: "wait" };
    if (!yes) return { id: "no", label: "Said no", tone: "quiet" };
    const last = said(k.s.space).find((d) => d.s.is === "did" && d.s.for === saidAt(k))?.s;
    if (last?.is === "did" && last.failed) return { id: "failed", label: "Failed", tone: "bad" };
    if (k.s.space !== "~" && !last && !actOf((k.s as Want).act)) return { id: "gone", label: "Yes, but what does it is gone", tone: "quiet" };
    return last || k.s.space === "~" ? { id: "done", label: "Done", tone: "good" } : { id: "approved", label: "Yes, not done yet", tone: "wait" };
  };
  const wordsOf = (s: Statement): string => {
    switch (s.is) {
      case "saw": return s.event?.says ?? s.words?.text ?? `${s.numbers?.length ?? 0} numbers from ${s.from}`;
      case "did": case "think": return s.says;
      case "want": return `Asked for ${s.act}`;
      case "answer": return s.yes ? "Yes" : "No";
      case "unsay": return "Took something back";
    }
  };
  const saidThing = (k: Kept): Draft => {
    const { s } = k;
    const all = wordsOf(s);
    const state = s.is === "want" || taken.has(k.seq) ? wantState(k) : undefined;
    const plan = state?.id === "waiting" ? planOf(k) : null;
    const to = s.is === "think" ? s.about : s.is === "want" ? s.on : s.is === "did" ? s.for : s.is === "answer" ? s.to : s.is === "unsay" ? s.of : undefined;
    return {
      at: saidAt(k), kind: "said", name: clip(all), says: `Said by ${k.key.who.name} on ${k.day}.`, by: k.key.who, day: s.is === "did" ? s.day : k.day,
      ...(state ? { state } : {}),
      ...(s.is === "want" ? { asks: { act: s.act, on: s.on ?? null, input: s.input ?? {} } } : {}),
      ...(plan ? { more: [plan.shows], waits: { plan, digest: digest(plan) } } : all.length > 140 ? { more: [all] } : {}),
      ...(to ? { links: [{ as: "about", to, name: to }] } : {}),
      ...(s.is === "saw" && s.words ? { open: { label: "Where it was said", url: s.words.url } } : {}),
    };
  };

  // One line for each metric and whoever filed it, for the whole site or for one page.
  const lines = (space: string, about?: Address): Series[] => {
    const by = new Map<string, { k: Kept; metric: string; on: Map<Day, number> }>();
    for (const k of said(space).reverse()) {
      for (const n of (k.s as Saw).numbers ?? []) {
        if (n.about !== about) continue;
        const id = `${k.key.id} ${n.metric}`;
        const line = by.get(id) ?? { k, metric: n.metric, on: new Map<Day, number>() };
        by.set(id, line);
        line.on.set(n.day, n.value);
      }
    }
    const granted = packs();
    return [...by.values()].map(({ k, metric, on }): Series => {
      const g = granted.find((x) => x.pack.metrics?.some((m) => m.id === metric));
      const m = g?.pack.metrics?.find((x) => x.id === metric);
      const read = [...on.keys()].sort();
      const [first = "", through = ""] = [read[0], read.at(-1)];
      const days: Series["days"] = [];
      for (let d = first; d <= through; d = addDays(d, 1)) days.push([d, on.get(d) ?? null]);
      return { metric, label: g && m ? `${g.pack.name} ${m.many}` : metric, unit: m?.many ?? metric, from: k.key.who, good: m?.good ?? "neither", judged: g?.judge === true && g.key.id === k.key.id && m?.adds === "sum" && m.good === "up", through, days, breaks: [] };
    });
  };

  // What a change did: worked out here, from the numbers, and never written by anyone.
  const verdict = (k: Kept & { s: Did }): { state: State; why: string } => {
    if (Date.parse(k.day) - Date.parse(k.s.day) > 3 * DAY) return { state: { id: "unknown", label: "Can't tell", tone: "quiet" }, why: `It was written down on ${k.day}, after its numbers could be seen, so it isn't judged.` };
    const judged = (k.s.about ?? []).flatMap((a) => lines(k.s.space, a)).filter((l) => l.judged).flatMap((l) => l.days);
    const between = (from: Day, to: Day) => judged.flatMap(([d, v]) => (v !== null && d >= from && d <= to ? [v] : []));
    const before = between(addDays(k.s.day, -14), addDays(k.s.day, -1));
    const after = between(addDays(k.s.day, 3), addDays(k.s.day, 16));
    if (before.length < 7 || after.length < 7) return { state: { id: "waiting", label: "Too early to say", tone: "wait" }, why: "It takes a week of trusted numbers for its pages, before and after." };
    const [a, b] = [mean(before), mean(after)];
    const state: State = b > a * 1.4 ? { id: "worked", label: "Worked", tone: "good" } : b < a * 0.7 ? { id: "hurt", label: "Went down after", tone: "bad" } : { id: "none", label: "No clear difference", tone: "quiet" };
    return { state, why: `About ${Math.round(a)} a day before, about ${Math.round(b)} after.` };
  };

  // ---- Looking. A kind is one entry here, and no client needs to be told about it.
  const changeOf = (k: Kept): Draft[] => {
    const s = k.s;
    if (s.is !== "did" || s.failed || (s.for && !s.about?.length)) return [];
    const { state, why } = verdict({ ...k, s });
    return [{ at: address(s.space, "change", String(k.seq)), kind: "change", name: clip(s.says), says: `${state.label}.`, more: [why], day: s.day, state, by: k.key.who, links: [{ as: "said in", to: saidAt(k), name: "How it was said" }] }];
  };
  const kinds: Kind[] = [
    { id: "waiting", many: "Waiting on you", says: "What only a person can say yes or no to.", list: (p) => said(p).filter((k) => k.s.is === "want" && !answers.has(k.seq)).map(saidThing) },
    { id: "change", many: "What was done", says: "Something done to the product, and what came of it.", list: (p) => said(p).flatMap(changeOf) },
    { id: "page", many: "Pages", says: "A page someone has filed numbers for.", list: (p) => [...new Set(said(p).flatMap((k) => (k.s.is === "saw" ? (k.s.numbers ?? []).flatMap((n) => n.about ?? []) : [])))].map((at) => ({ at, kind: "page", name: partsOf(at).id, says: "What's been read about it.", series: lines(p, at) })) },
    { id: "said", many: "What was said", says: "Everything anyone said, newest first.", list: (p) => said(p).map(saidThing) },
  ];
  const acts = (): Can[] => packs().flatMap((g) => (g.pack.acts ?? []).map((a): Can => ({ act: a.id, label: a.label, ...(a.input ? { input: a.input } : {}), needs: "yes", then: a.then, undo: a.undo })));
  const packActs: Can[] = [
    { act: "pack", label: "Add a pack", input: { type: "object", properties: { pack: { type: "object" }, judge: { type: "boolean" } }, required: ["pack"] }, needs: "yes", then: "Its numbers and acts show everywhere.", undo: "Drop the pack." },
    { act: "drop-pack", label: "Drop a pack", input: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false }, needs: "yes", then: "Its numbers stop counting and its acts go.", undo: "Add it again." },
  ];
  const product = (id: string): Draft => {
    const series = lines(id);
    return { at: address(id), kind: "product", name: names.get(id) ?? id, says: series.length ? `${series.length} ${series.length === 1 ? "number is" : "numbers are"} being read.` : "Nothing has been read about it yet.", state: series.length ? { id: "read", label: "Being read", tone: "quiet" } : { id: "unread", label: "Not being read", tone: "wait" }, series, can: acts() };
  };
  const nothing = (what: string) => new Wrong(404, "not_found", `There's no ${clip(what)} here. Look at "" for what there is.`);

  // One place, and what's in it by kind.
  const place = (at: Address, key: Key): { thing: Draft; groups: [Pick<Kind, "id" | "many">, Draft[]][] } => {
    const { space, kind, id } = partsOf(at);
    const mine = [...names.keys()].filter((p) => allows(key, p));
    const asks = key.spaces === null ? (kinds[0]?.list("~") ?? []) : [];
    if (!at) return { thing: { at, kind: "everything", name: "Everything", says: `${mine.length} ${mine.length === 1 ? "product" : "products"}.` }, groups: [[{ id: "product", many: "Products" }, mine.map(product)], ...kinds.map((k): [Kind, Draft[]] => [k, [...(k.id === "waiting" ? asks : []), ...mine.flatMap((p) => k.list(p))]])] };
    if (space !== "~" && !mine.includes(space)) throw nothing(space);
    const about: Draft[] = kinds.map((k) => ({ at: address("~", "kind", k.id), kind: "kind", name: k.many, says: k.says }));
    const inside: Draft[] = packs().map((g) => ({ at: address("~", "pack", g.pack.id), kind: "pack", name: g.pack.name, says: g.pack.says, state: g.judge ? { id: "trusted", label: "Its numbers can say if a change worked", tone: "good" } : { id: "shown", label: "Its numbers are only shown", tone: "quiet" } }));
    if (!kind && space === "~") return { thing: { at, kind: "about", name: "This server", says: `${kinds.length} kinds of thing and ${inside.length} packs.`, can: packActs }, groups: [[{ id: "waiting", many: "Waiting on you" }, asks], [{ id: "pack", many: "Packs" }, inside], [{ id: "kind", many: "Kinds of thing" }, about]] };
    if (!kind) return { thing: product(space), groups: kinds.map((k) => [k, k.list(space)]) };
    let thing: Draft | undefined;
    if (kind === "said") {
      // Read from the log, since what was taken back stays on record. Asks in ~ are for keys to everything.
      const k = space === "~" && key.spaces !== null ? undefined : findSaid(at);
      thing = k && saidThing(k);
    } else thing = (space === "~" ? [...about, ...inside] : (kinds.find((k) => k.id === kind)?.list(space) ?? [])).find((d) => d.at === at);
    if (!thing) throw nothing(id ? `${kind} ${id}` : kind);
    return { thing, groups: [] };
  };

  const fieldOf = (t: Draft, f: string) => (f === "name" ? t.name : f === "day" ? t.day : f === "state" ? t.state?.id : f === "act" && t.asks ? t.asks.act : t.values?.find((v) => v.id === f)?.value) ?? null;
  const matches = (t: Draft, q: Look): boolean => {
    const all = [t.name, t.says, ...(t.more ?? [])].join("\n").toLowerCase();
    return (q.text ?? "").toLowerCase().split(/\s+/).every((w) => all.includes(w)) && (q.where ?? []).every((w) => {
      const v = fieldOf(t, w.field);
      // A number is compared with numbers; text (a day) with text that sorts.
      const past = (x: number | string, way: 1 | -1) => v !== null && typeof v === typeof x && (v > x ? 1 : v < x ? -1 : 0) === way;
      return (w.is === undefined || v === w.is) && (w.in === undefined || w.in.some((x) => x === v)) && (w.not === undefined || v !== w.not) && (w.over === undefined || past(w.over, 1)) && (w.under === undefined || past(w.under, -1));
    });
  };
  const versioned = (d: Draft): Thing => ({ ...d, version: digest(d) });
  // A page ends at a thing, not at a number, so what's added while someone reads moves nothing.
  const pageOf = (ds: Draft[], q: Look): { things: Draft[]; more: string | null } => {
    const [at, n] = q.after ? q.after.split(" ") : [];
    const i = ds.findIndex((d) => d.at === at);
    if (q.after && !/^\d+$/.test(n ?? "")) throw new Wrong(400, "invalid", "`after` has to be the `more` an earlier answer gave.");
    const from = !q.after ? 0 : i < 0 ? Number(n) : i + 1;
    const to = from + (q.limit ?? (q.kind ? 50 : 8));
    const last = ds[to - 1];
    return { things: ds.slice(from, to), more: last && to < ds.length ? `${last.at} ${to - 1}` : null };
  };
  const once = (q: Look, key: Key): Seen => {
    const at = q.at ?? "";
    const here = place(at, key);
    const asked = here.groups.filter(([k]) => !q.kind || k.id === q.kind);
    if (q.kind && !asked.length) throw new Wrong(404, "not_found", `There's no kind called ${clip(q.kind)} there. There's ${here.groups.map(([k]) => k.id).join(", ") || "nothing inside it"}.`);
    if (q.after && !q.kind) throw new Wrong(400, "invalid", "Say which `kind` the next page is of.");
    const groups = asked.flatMap(([k, ds]) => {
      const some = ds.filter((d) => matches(d, q));
      const { by, up } = q.order ?? {};
      if (by) some.sort((a, b) => ((x, y) => (x === y ? 0 : x === null ? 1 : y === null ? -1 : (x < y ? -1 : 1) * (up ? 1 : -1)))(fieldOf(a, by), fieldOf(b, by)));
      if (!some.length && !q.kind) return [];
      const { things, more } = pageOf(some, q);
      return [{ kind: k.id, label: k.many, total: some.length, more, things: things.map(versioned).map((t) => {
        if (q.brief || !q.kind) delete t.can;
        if (q.brief || (!q.kind && t.kind !== "product")) delete t.series;
        if (!q.kind && !t.waits) delete t.more;
        return t;
      }) }];
    });
    const thing = versioned(here.thing);
    const { space, kind } = partsOf(at);
    const seen: Omit<Seen, "version"> = { protocol: "tract/0", thing, groups, path: [...(at ? [{ as: "in", to: "", name: "Everything" }] : []), ...(kind ? [{ as: "in", to: address(space), name: names.get(space) ?? "This server" }] : [])] };
    const version = digest(seen);
    if (q.brief) {
      delete thing.series;
      delete thing.can;
    }
    return { ...seen, version };
  };
  const look = async (q: Look, key: Key): Promise<Seen> => {
    const end = Date.now() + (q.wait ?? 0) * 1000;
    for (;;) {
      const seen = once(q, key);
      if (!q.unless || seen.version !== q.unless) return seen;
      const left = end - Date.now();
      if (left <= 0) return { ...seen, thing: null, groups: [], path: [] };
      // Nothing else runs between the look above and this, so no change is missed.
      await new Promise<void>((resolve) => {
        const wake = () => { clearTimeout(timer); waiters.delete(wake); resolve(); };
        const timer = setTimeout(wake, left);
        waiters.add(wake);
      });
    }
  };

  // ---- Saying. First what a statement has to look like; fields it doesn't have are left behind.
  const text = (v: unknown, what: string, most = 5000): string => {
    need(typeof v === "string" && v.trim() && v.length <= most, `\`${what}\` has to be words, ${most} letters at most.`);
    return v;
  };
  const list = <T>(v: unknown, what: string, each: (x: Bag) => T): T[] => {
    need(Array.isArray(v) && v.length <= 5000 && v.every(isBag), `\`${what}\` has to be a list.`);
    return (v as Bag[]).map(each);
  };
  const day = (v: unknown): Day => {
    // A day ahead is let through: it may already be tomorrow where the speaker is.
    need(isDay(v) && v <= addDays(today(), 1), "`day` has to be a day that has happened, as YYYY-MM-DD.");
    return v;
  };
  const inside = (v: unknown, space: string, what: string): Address => {
    const at = text(v, what, 600);
    need(partsOf(at).space === space, `\`${what}\` has to be an address in ${space}, like ${address(space, "page", "/prices")}.`);
    return at;
  };
  const readPack = (v: unknown): Pack => {
    need(isBag(v) && typeof v.id === "string" && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v.id), "A pack's `id` is a domain its maker holds, like citewatch.example.");
    const own = (x: unknown): string => {
      need(typeof x === "string" && x.startsWith(`${String(v.id)}/`) && x.length < 160, `An id in a pack starts with ${String(v.id)}/`);
      return x;
    };
    return {
      id: v.id, version: text(v.version, "version", 30), name: text(v.name, "name", 60), says: text(v.says, "says", 300),
      metrics: list(v.metrics ?? [], "metrics", (m) => {
        need((m.good === "up" || m.good === "down" || m.good === "neither") && (m.adds === "sum" || m.adds === "latest"), "A metric says whether `good` is up, down or neither, and `adds` is sum or latest.");
        return { id: own(m.id), one: text(m.one, "one", 60), many: text(m.many, "many", 60), good: m.good, adds: m.adds };
      }),
      acts: list(v.acts ?? [], "acts", (a) => {
        need(a.input === undefined || isBag(a.input), "An act's `input` is a JSON Schema.");
        return { id: own(a.id), label: text(a.label, "label", 60), ...(a.input ? { input: a.input } : {}), then: text(a.then, "then", 300), undo: a.undo === null ? null : text(a.undo, "undo", 300) };
      }),
    };
  };
  // Something that happened. Money, finds and numbers have their own ways in, so it can't claim one.
  const happening = (e: unknown, space: string): NonNullable<Saw["event"]> => {
    need(isBag(e), "`event` has to be an object.");
    const sort = text(e.sort, "sort", 110);
    need(/^(?:[a-z][a-z0-9-]{0,39}|[a-z0-9-]+(?:\.[a-z0-9-]+)+\/[a-z0-9-]{1,60})$/.test(sort), "`sort` is one lowercase word, or a pack's id and a slash.");
    need(!OWN_WAY.has(sort), `"${sort}" has its own way in.`);
    need(e.facts === undefined || (isBag(e.facts) && Object.values(e.facts).every((v) => ["string", "number", "boolean"].includes(typeof v))), "`facts` are words, numbers and yes or no.");
    need(e.url === undefined || (typeof e.url === "string" && /^https?:\/\/\S+$/.test(e.url)), "`url` has to be a web address.");
    const out = {
      sort, says: text(e.says, "says"),
      ...(e.key === undefined ? {} : { key: text(e.key, "key", 200) }), ...(e.url === undefined ? {} : { url: e.url as string }),
      ...(e.who === undefined ? {} : { who: text(e.who, "who", 200) }), ...(e.ref === undefined ? {} : { ref: text(e.ref, "ref", 100) }),
      ...(e.day === undefined ? {} : { day: day(e.day) }), ...(e.about === undefined ? {} : { about: inside(e.about, space, "about") }),
      ...(e.facts === undefined ? {} : { facts: e.facts as Record<string, string | number | boolean> }),
    };
    need(out.day === undefined || out.day <= today(), "That day hasn't happened yet.");
    need(![out.says, out.who, out.key, ...Object.values(out.facts ?? {})].some((v) => typeof v === "string" && /[^\s@]+@[^\s@]+\.[^\s@]+/.test(v)), "Leave email addresses out.");
    return out;
  };
  const read = (raw: Bag): Statement => {
    const base = { id: text(raw.id, "id", 200), space: text(raw.space, "space", 100) };
    const { space } = base;
    // Hidden characters would make two ids that look the same.
    need(!/\p{C}/u.test(base.id), "`id` can't have control characters in it.");
    switch (raw.is) {
      case "saw": {
        need([raw.numbers, raw.words, raw.event].filter((v) => v !== undefined).length === 1, "Say `numbers`, `words` or an `event`, one of the three.");
        const from = text(raw.from, "from", 100);
        if (raw.event !== undefined) return { ...base, is: "saw", from, event: happening(raw.event, space) };
        if (raw.words !== undefined) {
          need(isBag(raw.words) && typeof raw.words.url === "string" && /^https?:\/\/\S+$/.test(raw.words.url), "`words` come with the `url` they were read at.");
          return { ...base, is: "saw", from, words: { text: text(raw.words.text, "text"), url: raw.words.url, ...(raw.words.about === undefined ? {} : { about: inside(raw.words.about, space, "about") }) } };
        }
        return { ...base, is: "saw", from, numbers: list(raw.numbers, "numbers", (n) => {
          need(typeof n.value === "number", "`value` has to be a number. Leave out a day nobody read.");
          return { metric: text(n.metric, "metric", 160), day: day(n.day), value: n.value, ...(n.about === undefined ? {} : { about: inside(n.about, space, "about") }) };
        }) };
      }
      case "did": {
        need(raw.about === undefined || Array.isArray(raw.about), "`about` has to be a list of addresses.");
        need(raw.failed === undefined || (raw.failed === true && raw.for !== undefined), "`failed` is `true`, about something asked for: give its address in `for`.");
        return { ...base, is: "did", says: text(raw.says, "says"), day: day(raw.day), ...(raw.about ? { about: (raw.about as unknown[]).map((a) => inside(a, space, "about")) } : {}), ...(raw.for === undefined ? {} : { for: inside(raw.for, space, "for") }), ...(raw.failed ? { failed: true as const } : {}) };
      }
      case "think": return { ...base, is: "think", says: text(raw.says, "says"), about: inside(raw.about, space, "about") };
      case "want": {
        need(raw.input === undefined || isBag(raw.input), "`input` has to be an object.");
        return { ...base, is: "want", act: text(raw.act, "act", 160), input: raw.input ?? {}, ...(raw.on === undefined ? {} : { on: inside(raw.on, space, "on") }), ...(raw.why === undefined ? {} : { why: text(raw.why, "why", 1000) }), ...(raw.read === undefined ? {} : { read: text(raw.read, "read", 200) }) };
      }
      case "answer": {
        need(typeof raw.yes === "boolean", "`yes` has to be true or false.");
        return { ...base, is: "answer", to: inside(raw.to, space, "to"), yes: raw.yes, digest: text(raw.digest, "digest", 200), signed: text(raw.signed, "signed", 400), ...(raw.words === undefined ? {} : { words: text(raw.words, "words", 1000) }) };
      }
      case "unsay": return { ...base, is: "unsay", of: inside(raw.of, space, "of") };
      default: throw new No("invalid", "`is` has to be saw, did, think, want, answer or unsay.");
    }
  };
  // As much of JSON Schema as this server's acts and most packs use.
  const fit = (schema: Bag | undefined, input: Bag): void => {
    const props = new Map(Object.entries(isBag(schema?.properties) ? schema.properties : {}));
    for (const k of Array.isArray(schema?.required) ? (schema.required as string[]) : []) need(input[k] !== undefined, `The input needs \`${k}\`.`);
    for (const [k, v] of Object.entries(input)) {
      const type = (props.get(k) as Bag | undefined)?.type;
      need(props.has(k) || (schema && schema.additionalProperties !== false), `The input has no \`${clip(k)}\`.`);
      need(type === undefined || (type === "integer" ? Number.isInteger(v) : type === "array" ? Array.isArray(v) : type === "object" ? isBag(v) : typeof v === type), `\`${clip(k)}\` has to be: ${String(type)}.`);
    }
  };

  // Then what it does.
  const stale = (s: Statement, now: Draft): Receipt => ({ id: s.id, was: "stale", now: versioned(now), says: "It has changed since you read it. This is how it stands." });
  const waits = (k: Kept): Receipt => ((plan) => ({ id: k.s.id, was: "waiting", at: saidAt(k), plan, digest: digest(plan) }))(planOf(k));
  const answer = (s: Answer, key: Key): Receipt => {
    if (key.who.is !== "person" || !key.publicKey) throw new No("not_allowed", "Only a person can answer. Show them this address instead.");
    const signed = Buffer.from(`tract/0 answer\n${s.to}\n${s.yes ? "yes" : "no"}\n${s.digest}`);
    if (!verify("sha256", signed, { key: Buffer.from(key.publicKey, "base64"), format: "der", type: "spki", dsaEncoding: "ieee-p1363" }, Buffer.from(s.signed, "base64"))) throw new No("not_allowed", "The signature doesn't match this answer and this key.");
    const k = findSaid(s.to);
    if (k?.s.is !== "want" || taken.has(k.seq)) throw new No("not_found", "Nothing waits there.");
    if (answers.has(k.seq)) throw new No("already_answered", "Someone already answered this.");
    if (digest(planOf(k)) !== s.digest) return stale(s, saidThing(k));
    answers.set(k.seq, s.yes);
    return { id: s.id, was: "done", at: saidAt(keep(key, s)), says: !s.yes ? "Said no. Nothing was done." : s.space === "~" ? "Done." : "Yes. Whoever made the pack can go ahead." };
  };
  const sayOne = (raw: unknown, key: Key): Receipt => {
    const id = isBag(raw) && typeof raw.id === "string" ? raw.id : "";
    try {
      need(isBag(raw), "A statement is an object with an `id`, a `space` and what it `is`.");
      need(shallow(raw), "That has too many things inside each other.");
      const s = read(raw);
      if (s.space === "~" ? key.spaces !== null : !names.has(s.space) || !allows(key, s.space)) throw new No("not_found", `There's no ${clip(s.space)} here.`);
      const before = log.find((k) => k.key.id === key.id && k.s.id === s.id);
      if (before) {
        if (canonical(before.s) !== canonical(s)) throw new No("same_id", "You already said something else with this id. Give a new statement a new id.");
        return { id, was: "had", at: saidAt(before) };
      }
      switch (s.is) {
        case "answer": return answer(s, key);
        case "saw": break;
        case "think": place(s.about, key); break;
        case "want": {
          const known = s.space === "~" ? packActs.find((a) => a.act === s.act) : actOf(s.act)?.a;
          if (!known) throw new No("not_found", `Nothing here does ${clip(s.act)}. What can be asked for is in \`can\`.`);
          fit(known.input, s.input ?? {});
          if (s.act === "pack") s.input = { pack: readPack(s.input?.pack), judge: s.input?.judge === true };
          if (s.on === undefined) return waits(keep(key, s));
          const on = place(s.on, key).thing;
          return s.read !== undefined && s.read !== versioned(on).version ? stale(s, on) : waits(keep(key, s));
        }
        case "did": {
          if (s.for === undefined) break;
          const w = findSaid(s.for);
          if (w?.s.is !== "want") throw new No("not_found", "`for` has to be the address of something wanted.");
          if (actOf(w.s.act)?.g.key.id !== key.id) throw new No("not_allowed", "Only whoever added that act can say it's done.");
          if (answers.get(w.seq) !== true) throw new No("not_allowed", "Nobody has said yes to that.");
          break;
        }
        case "unsay": {
          const k = findSaid(s.of);
          if (!k) throw new No("not_found", "Nothing was said there.");
          if (k.key.id !== key.id) throw new No("not_allowed", "Only whoever said it can take it back.");
          if (k.s.is === "answer" || k.s.is === "unsay" || answers.has(k.seq)) throw new No("not_allowed", "It has been answered, so it can't be taken back.");
          taken.add(k.seq);
        }
      }
      return { id, was: "kept", at: saidAt(keep(key, s)) };
    } catch (e) {
      if (e instanceof No) return { id, was: "refused", code: e.code, says: e.message };
      if (e instanceof Wrong) return { id, was: "refused", code: "not_found", says: e.message };
      // Whatever else is wrong with a statement is still only that statement's problem.
      return { id, was: "refused", code: "invalid", says: "That statement couldn't be read." };
    }
  };

  // ---- The door.
  const checkLook = (q: Bag): Look => {
    const is = (k: string, ok: (v: unknown) => boolean, says: string) => { if (q[k] !== undefined && !ok(q[k])) throw new Wrong(400, "invalid", `\`${k}\` has to be ${says}.`); };
    for (const k of ["at", "kind", "text", "after", "unless"]) is(k, (v) => typeof v === "string", "text");
    is("limit", (v) => Number.isInteger(v) && Number(v) >= 1 && Number(v) <= 200, "a number from 1 to 200");
    is("wait", (v) => typeof v === "number" && v >= 0 && v <= 25, "seconds, 25 at most");
    is("where", (v) => Array.isArray(v) && v.every((w) => isBag(w) && typeof w.field === "string"), "a list of {field, is, over, under}");
    is("order", (v) => isBag(v) && typeof v.by === "string", "{by, up}");
    return q;
  };
  const handle = async (req: Request): Promise<Response> => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST" };
    const json = (status: number, v: unknown) => new Response(JSON.stringify(v), { status, headers: { ...cors, "content-type": "application/json", "cache-control": "no-store" } });
    try {
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      const verb = /^\/tract\/v0(?:\/(\w*))?$/.exec(new URL(req.url).pathname)?.[1] ?? "";
      if (req.method === "GET" && !verb) return json(200, { protocol: "tract/0", says: "A little server that speaks the Tract protocol. POST look to read and POST say to add, with a key." });
      const key = keys.get(/^Bearer (\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "");
      if (!key) throw new Wrong(401, "no_key", "A key goes with every request: Authorization: Bearer <key>.");
      if (req.method !== "POST" || (verb !== "look" && verb !== "say")) throw new Wrong(404, "not_found", "There are two verbs: POST look and POST say.");
      const body = await req.text();
      if (body.length > MOST) throw new Wrong(413, "invalid", "That's too much at once: 2 MB at most.");
      let v: unknown;
      try {
        v = JSON.parse(body || "{}");
      } catch {
        throw new Wrong(400, "invalid", "The body isn't JSON.");
      }
      if (!isBag(v)) throw new Wrong(400, "invalid", "The body has to be an object.");
      if (verb === "look") return json(200, await look(checkLook(v), key));
      if (!Array.isArray(v.say)) throw new Wrong(400, "invalid", '`say` has to be a list: {"say": [statement, …]}.');
      return json(200, { receipts: v.say.map((s) => sayOne(s, key)) });
    } catch (e) {
      return e instanceof Wrong ? json(e.status, { code: e.code, says: e.message }) : json(500, { code: "internal", says: "Something went wrong here. Try again." });
    }
  };
  return { addKey, handle };
};

// Over HTTP. A person's key is only given to whoever has the launch key, printed once in the terminal.
export const serve = async (little: ReturnType<typeof createLittle>, port: number, launch: string) => {
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      // Read to the end either way, or the caller never hears why; kept only until it's too much.
      if (size <= MOST) chunks.push(c);
      size += c.length;
    });
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString();
      void (async () => {
        if (req.method === "POST" && req.url === "/api/key" && req.headers["x-tract-key"] === launch) {
          const v = JSON.parse(body) as { name: string; public: string };
          return Response.json({ token: little.addKey(v.name, "person", { publicKey: v.public }) });
        }
        return little.handle(new Request(`http://${req.headers.host ?? "localhost"}${req.url ?? "/"}`, { method: req.method, headers: req.headers as Record<string, string>, ...(body ? { body } : {}) }));
      })().catch(() => new Response("{}", { status: 400 })).then(async (r) => res.writeHead(r.status, Object.fromEntries(r.headers)).end(await r.text()));
    });
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  const at = server.address();
  return { url: `http://127.0.0.1:${typeof at === "object" && at ? at.port : port}/tract/v0`, close: () => new Promise<void>((r) => { server.close(() => r()); server.closeAllConnections(); }) };
};

if (import.meta.main) {
  const little = createLittle();
  const launch = randomBytes(18).toString("base64url");
  const [mine, theirs, outside] = [little.addKey("My client", "agent"), little.addKey("Another client", "agent"), little.addKey("A stranger", "agent", { spaces: [] })];
  const { url } = await serve(little, Number(process.env.PORT ?? 4399), launch);
  console.log(`Listening on ${url}, with one product: acme.\n\nA key that can read and speak: ${mine}\n\nCheck it:\n  node scripts/conform.ts ${url} --key ${mine} --other ${theirs} --outsider ${outside} --launch-key ${launch} --space acme`);
}
