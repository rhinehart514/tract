// Workspaces: what's on screen around one thing somebody is trying to do, made and changed the same way
// by a person and by any agent (docs/adr/0043). The kinds and the acts; how one is changed is in
// src/core/workspace.ts, and how it's kept in ./workstore.ts.

import { z } from "zod";
import type { Gtm } from "../app.ts";
import { localDay } from "../core/dates.ts";
import { ModelError, modelWords, MOST_MONTHS, MOST_RUNS, ready, type Model } from "../core/model.ts";
import { offerWords, readOffer } from "../core/offer.ts";
import { firstWorkspace, MOST_SURFACES, newIdIn, SHOWS, type Op, type Shows, type Surface, type Workspace } from "../core/workspace.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { Address, Can } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act, Doing } from "./acts.ts";
import { readFlows } from "./flows.ts";
import { readThinking } from "./ideas.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { handOff, mayPoint, pointed } from "./runs.ts";
import { isRecordKind, recordsIn } from "./records.ts";
import { allows, plainAddress } from "./said.ts";
import type { KeptWorkspace, WorkspaceChange } from "./workstore.ts";

// ---- what a surface may be

const Id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,59}$/, "lowercase-with-dashes");
const Name = z.string().trim().min(1).max(80);
const Line = z.string().trim().max(300);
const Key = z.string().min(1).max(600);
const At = z.string().min(1).max(500);
const Var = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,39}$/, "letters, numbers and _");
const Finite = z.number().refine(Number.isFinite);
const QueryIn = z.strictObject({
  space: z.string().min(1).max(120).optional(),
  kind: z.string().min(1).max(160),
  text: z.string().max(200).optional(),
  where: z.array(z.strictObject({ field: z.string().min(1).max(60), is: z.union([z.string().max(300), z.number()]).optional(), in: z.array(z.union([z.string().max(300), z.number()])).max(100).optional(), not: z.union([z.string().max(300), z.number()]).optional(), over: z.union([z.number(), z.string().max(40)]).optional(), under: z.union([z.number(), z.string().max(40)]).optional() })).max(8).optional(),
  order: z.strictObject({ by: z.string().min(1).max(60), up: z.boolean().optional() }).optional(),
  group: z.string().min(1).max(60).optional(),
  limit: z.number().int().min(1).max(200).optional(),
  count: z.boolean().optional().describe("Only how many, and no rows"),
});
const ModelIn = z.strictObject({
  months: z.number().int().min(1).max(MOST_MONTHS).default(1),
  inputs: z.array(z.strictObject({ id: Var, name: Name, value: Finite, min: Finite.optional(), max: Finite.optional(), step: z.number().positive().optional(), unit: z.string().max(20).optional(), from: Line.optional() })).max(30),
  outputs: z.array(z.strictObject({ id: Var, name: Name, is: z.string().min(1).max(500), unit: z.string().max(20).optional(), start: Finite.optional() })).max(30),
  goal: z.strictObject({ out: Var, at: Finite, under: z.boolean().optional() }).optional(),
  cases: z.array(z.strictObject({ id: Id, name: Name, set: z.record(Var, Finite) })).max(40).optional(),
});
const MOST_HTML = 400_000;
const Blank = z.string().trim().max(20_000);
const OfferIn = z.strictObject({
  yours: z.array(Var).max(30).describe("The model's inputs that are the person's to set. The rest are guesses about who it's for"),
  fits: z.string().min(1).max(500).describe("Whether it pays off for one of them: a formula over inputs, outputs and the record's fields"),
  by: Var.describe("The output that says how well"),
  mine: Var.optional().describe("The output that's the business's own when one of them takes it"),
  shows: z.array(z.string().min(1).max(60)).max(4).optional().describe("Fields worth showing beside a name"),
  words: z.record(Id, z.strictObject({ title: z.string().trim().max(300), body: Blank })).optional().describe("What goes to one of them, by way, or under `all`. Blanks: {name}, {an_input}, {a_field}"),
  page: z.string().max(60_000).optional().describe("The page they'd land on, as HTML with the same blanks"),
  steps: z.array(z.strictObject({ id: Id, name: Name, is: z.string().min(1).max(500) })).max(10).optional().describe("What can happen with one of them, in order, read from the record: the first is being written to"),
  passes: z.strictObject({ step: z.string().min(1).max(60), n: z.number().int().min(1).max(1_000_000), by: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).optional(),
});
export const SurfaceIn = z.strictObject({
  id: Id,
  shows: z.enum(Object.keys(SHOWS) as [Shows, ...Shows[]]),
  name: Name,
  says: Line.optional(),
  w: z.number().int().min(2).max(12).optional(),
  h: z.number().int().min(2).max(24).optional(),
  fold: z.boolean().optional().describe("Down to its one line (true) or open (false). Left out, it folds itself once nothing in it needs anyone"),
  at: z.array(At).max(100).optional(),
  look: QueryIn.optional(),
  text: z.string().max(100_000).optional(),
  notes: z.array(z.strictObject({ id: Id, says: z.string().trim().min(1).max(600) })).max(300).optional(),
  lines: z.array(z.strictObject({ id: Id, a: Key, b: Key, says: Line.optional() })).max(600).optional(),
  place: z.record(Key, z.tuple([Finite, Finite])).optional(),
  options: z.array(z.strictObject({ id: Id, name: Name, at: At.optional(), url: z.url({ protocol: /^https?$/ }).max(600).optional() })).max(30).optional(),
  rows: z.array(z.strictObject({ id: Id, name: Name, good: z.enum(["up", "down"]).optional(), unit: z.string().max(20).optional() })).max(60).optional(),
  cells: z.record(Key, z.strictObject({ value: z.union([z.string().max(300), Finite]), why: Line.optional(), url: z.url({ protocol: /^https?$/ }).max(600).optional() })).optional(),
  pick: z.string().max(600).optional(),
  model: ModelIn.optional(),
  offer: OfferIn.optional(),
  html: z.string().max(MOST_HTML).optional(),
  url: z.url({ protocol: /^https?$/ }).max(600).optional(),
  reads: z.array(QueryIn).max(12).optional(),
  keeps: z.record(z.string().max(80), z.unknown()).optional(),
  steps: z.array(z.string().max(40)).max(30).optional().describe("Only these steps of a system"),
  why: z.record(Key, Line).optional().describe("Why each thing shown is here, by address"),
  selected: z.array(At).max(500).optional().describe("What's pointed at in it"),
  span: z.string().regex(/^@(month|nextmonth|quarter|nextquarter|year|nextyear|q[1-4])$/).optional().describe("The months to lay out when it's shown over time"),
  follows: Id.optional().describe("Another pane's id: what's picked there narrows this one to what the record ties to it"),
  as: z.enum(["rows", "cards", "table", "steps", "chart", "people", "timeline", "bets", "side", "document"]).optional(),
});
const OpIn = z.union([
  z.strictObject({ put: SurfaceIn, after: Id.nullable().optional() }),
  z.strictObject({ set: z.looseObject({ id: Id }), over: z.string().max(100_000).optional().describe("With text: the text as you read it, so what somebody wrote since stays") }),
  z.strictObject({ move: Id, after: Id.nullable() }),
  z.strictObject({ drop: Id }),
  z.strictObject({ call: z.strictObject({ name: Name.optional(), goal: z.string().trim().max(1000).optional(), away: z.boolean().optional() }) }),
]);
const Make = z.strictObject({ id: Id.optional().describe("Left out, it's made from the name"), name: Name, goal: z.string().trim().max(1000).default("").describe("What it's for, in their words"), surfaces: z.array(SurfaceIn).max(20).default([]).describe("What's in it to begin with") });
const Arrange = z.strictObject({ ops: z.array(OpIn).min(1).max(60).describe("One after another. All of them happen, or none do.") });
const Undo = z.strictObject({ n: z.number().int().positive().optional().describe("Which change. Left out, your own last one") });
const Into = At.optional().describe("The workspace it goes in. Left out, the business's own");
const Compare = z.strictObject({ with: z.array(At).max(30).default([]).describe("The others, by address"), name: Name.optional(), into: Into, how: z.string().trim().max(1800).optional().describe("Say what matters, and an agent fills in the table") });
const Fork = z.strictObject({ name: Name.optional(), into: Into, how: z.string().trim().max(1800).optional().describe("Say what should be different, and an agent tries it") });
const Simulate = z.strictObject({
  set: z.record(Var, Finite).optional().describe("Inputs to change for this try"),
  runs: z.number().int().min(1).max(MOST_RUNS).optional().describe("How many versions to try"),
  into: Into,
  how: z.string().trim().max(1800).optional().describe("What to find out. An agent builds the numbers when there are none yet"),
});
const Transform = z.strictObject({ to: z.enum(["canvas", "list", "compare", "model", "document", "proof", "made", "preview"]), into: Into, how: z.string().trim().max(1800).optional().describe("Say what it should do, and an agent builds it") });
const Reuse = z.strictObject({
  from: At.describe("The approach, play, workspace, surface or loop to use here, by address"),
  name: Name.optional(),
  into: Into,
  // For an approach or a play: what has to be different here.
  who: z.string().trim().max(200).optional().describe("Who it's for here, if not the same"),
  says: z.string().trim().max(400).optional().describe("What it is here, if not the same"),
  price: z.string().trim().max(80).optional().describe("The price here, if not the same"),
});

// ---- reading

export const MAIN = "main";
const surfaceAt = (space: string, ws: string, id: string): Address => addressOf(space, "surface", `${ws}.${id}`);
const slug = (name: string): string => name.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 60).replace(/-+$/, "");
const first = async (gtm: Gtm, space: string): Promise<Workspace> => firstWorkspace((await gtm.truth.list()).find((p) => p.id === space)?.name ?? space);
export const readWorkspace = async (gtm: Gtm, space: string, id: string): Promise<(Workspace & Partial<Pick<KeptWorkspace, "by" | "day" | "at">>) | null> => (await gtm.workspaces.read(space, id)) ?? (id === MAIN ? await first(gtm, space) : null);

export const checkSurface = (s: Surface): void => {
  const fail = (e: string): never => {
    throw new GtmError(`${s.name}: ${e}`, 400, "invalid");
  };
  const r = SurfaceIn.safeParse(s);
  if (!r.success) fail(r.error.issues.map((i) => `${i.path.join(".") || "it"}: ${i.message}`).slice(0, 4).join("; "));
  for (const a of s.at ?? []) plainAddress(a);
  if (s.shows === "model") {
    if (!s.model) fail("a model needs `model`.");
    else
      try {
        ready(s.model);
      } catch (e) {
        if (e instanceof ModelError) fail(e.message);
        throw e;
      }
  }
  if (s.shows === "offer") {
    if (!s.offer || !s.model || !s.look) fail("an offer needs `offer`, its numbers in `model`, and who it's for in `look`.");
    else
      try {
        readOffer(s.offer, s.model);
      } catch (e) {
        if (e instanceof ModelError) fail(e.message);
        throw e;
      }
  }
  if (s.shows === "made" && !s.html) fail("a made surface needs `html`.");
  if (s.shows === "loop" && partsOfAddress(s.at?.[0] ?? "").kind !== "flow") fail("say which flow, in `at`.");
};
// What can be looked at, said once the kinds are made (./index.ts).
export const knownKinds = new Set<string>();
// Only what's newly asked is held to these: a pane that followed one since taken away is left as it is.
const stands = (w: { surfaces: Surface[] }, before?: { surfaces: Surface[] }): void => {
  const all = new Map(w.surfaces.map((s) => [s.id, s]));
  for (const s of w.surfaces) {
    checkSurface(s);
    const had = before?.surfaces.find((x) => x.id === s.id);
    if (s.look && s.look.kind !== had?.look?.kind && knownKinds.size && !isRecordKind(s.look.kind) && !knownKinds.has(s.look.kind)) throw new GtmError(`${s.name}: there's nothing called “${s.look.kind}” to look at.`, 400, "invalid");
    if (!s.follows || s.follows === had?.follows) continue;
    if (!all.has(s.follows)) throw new GtmError(`${s.name} can't follow “${s.follows}”: no pane here is called that.`, 400, "invalid");
    const seen = new Set([s.id]);
    for (let at: string | undefined = s.follows; at; at = all.get(at)?.follows) {
      if (seen.has(at)) throw new GtmError(`${s.name} can't follow “${s.follows}”: that would have a pane following itself.`, 400, "invalid");
      seen.add(at);
    }
  }
};
// A made surface runs its own page in front of a person, who may read more than whoever wrote it, and
// keeps things where that writer can read them. So whoever writes the page or says what it reads has to be
// able to read all of it themselves. `same`: one it's a copy of, or was: nothing new is being asked of it.
const UNPEOPLED = new Set(["idea", "goal", "evidence", "workspace", "surface", "page", "version", "fact", "lesson", "approach", "offer"]);
const pageOf = (s: Surface): string => JSON.stringify([s.shows, s.html, s.reads, s.look, s.at]);
const mayRead = (d: Doing, s: Surface, same?: Surface): void => {
  if (s.shows !== "made" || d.person || (same && pageOf(s) === pageOf(same))) return;
  const reads = [...(s.reads ?? []), ...(s.look ? [s.look] : [])].map((q) => ({ space: q.space ?? d.space, kind: q.kind }));
  for (const { space, kind } of [...reads, ...(s.at ?? []).map((a) => partsOfAddress(a))]) {
    if (!allows(d.reads, space)) throw new GtmError(`${s.name}: it reads ${space}, and you can't.`, 403, "not_allowed");
    if (!UNPEOPLED.has(kind) && !allows(d.sees, space)) throw new GtmError(`${s.name}: a ${kind || "business"} in ${space} can say who people are, and you can't see that.`, 403, "not_allowed");
  }
};
const fits = (d: Doing, copied?: Surface) => (after: { surfaces: Surface[] }, before?: { surfaces: Surface[] }): void => {
  stands(after, before);
  for (const s of after.surfaces) mayRead(d, s, before?.surfaces.find((x) => x.id === s.id) ?? copied);
};
// Words too long to send with everything else: whoever draws it asks for that surface alone.
const LONG = 4000;
const without = <T extends object>(x: T, ...keys: string[]): T => Object.fromEntries(Object.entries(x).filter(([k]) => !keys.includes(k))) as T;
const light = (s: Surface): Surface & { long?: true } => (s.html && s.html.length > LONG ? { ...without(s, "html"), long: true } : s);

const surfaceLine = (space: string, ws: string, s: Surface): string => `${s.name}, ${s.shows}${s.says ? `: ${s.says}` : ""} [${surfaceAt(space, ws, s.id)}]`;
const canOn = async (ids: string[]): Promise<Can[]> => ((canDo) => ids.map((i) => canDo(i)))((await import("./acts.ts")).canDo);
const workspaceThing = async (c: Ctx, w: Workspace & Partial<Pick<KeptWorkspace, "by" | "day">>, history: WorkspaceChange[] = []): Promise<Draft> => ({
  at: addressOf(c.product, "workspace", w.id), kind: "workspace", name: w.name,
  says: w.goal || (w.surfaces.length ? w.surfaces.map((s) => s.name).slice(0, 4).join(", ") : "Nothing in it yet."),
  ...(w.day ? { day: w.day } : {}), ...(w.by ? { by: w.by } : {}),
  ...(w.away ? { state: { id: "away", label: "Put away", tone: "quiet" as const } } : {}),
  more: w.surfaces.map((s) => surfaceLine(c.product, w.id, s)),
  values: [{ id: "surfaces", label: "Surfaces", value: w.surfaces.length }],
  ...(w.from ? { links: [{ as: "came from", to: w.from, name: partsOfAddress(w.from).id }] } : {}),
  data: { id: w.id, name: w.name, goal: w.goal, n: w.n, away: w.away, from: w.from, surfaces: w.surfaces.map(light), ...(history.length ? { history: history.map((h) => ({ n: h.n, by: h.by, says: h.says, at: h.at, undone: h.undone })) } : {}) },
  can: await canOn(["direct", "arrange", "undo-change", "fork", "explore", "execute"]),
});
const surfaceThing = async (c: Ctx, w: Workspace, s: Surface): Promise<Draft> => {
  const more: string[] = [];
  if (s.shows === "model" && s.model)
    try {
      more.push(...modelWords(ready(s.model)));
    } catch (e) {
      more.push((e as Error).message);
    }
  // What it comes to for everyone on record, so an agent reads the answer the person sees.
  if (s.shows === "offer" && s.offer && s.model && s.look && isRecordKind(s.look.kind) && (s.look.space ?? c.product) === c.product)
    try {
      const { rows, fields, many } = await recordsIn(c, s.look.kind);
      more.push(...offerWords(readOffer(s.offer, s.model, fields), rows, s.pick, many.toLowerCase()));
    } catch (e) {
      more.push((e as Error).message);
    }
  const goes = await import("./live.ts");
  const page = goes.mayGoLive(s) ? goes.pageMark(s.html ?? "") : null;
  const live = { prefill: (await import("./coveracts.ts")).prefill, name: page ? await goes.nameFor(c.gtm, c.product, surfaceAt(c.product, w.id, s.id), s.name) : "", hosts: goes.hostsHere(c.gtm) };
  return {
    at: surfaceAt(c.product, w.id, s.id), kind: "surface", name: s.name, says: s.says ?? SHOWS[s.shows], more,
    links: [{ as: "in", to: addressOf(c.product, "workspace", w.id), name: w.name }, ...(s.at ?? []).slice(0, 20).map((a) => ({ as: "shows", to: a, name: partsOfAddress(a).id || a }))],
    data: { ...s, ...(page ? { page } : {}) },
    can: [...(page ? [live.prefill("go-live", { page }, { name: live.name, ...(live.hosts[0] ? { host: live.hosts[0] } : {}) }, live.hosts.length ? { host: live.hosts } : {})] : []), ...await canOn(["direct", ...(s.shows === "model" ? ["simulate"] : []), "fork", "transform", "verify", "compare"])],
  };
};
export const WORKSPACES: Kind = {
  id: "workspace", one: "Workspace", many: "Workspaces", says: "What's on screen around one thing somebody is trying to do. Any agent can make one and change it.",
  async list(c) {
    const kept = (await c.gtm.workspaces.list(c.product)).filter((w) => !w.away);
    const all = kept.some((w) => w.id === MAIN) ? kept : [...kept, await first(c.gtm, c.product)];
    return Promise.all([...all].sort((a, b) => Number(b.id === MAIN) - Number(a.id === MAIN)).map((w) => workspaceThing(c, w)));
  },
  async get(c, id) {
    const w = await readWorkspace(c.gtm, c.product, id);
    return w && workspaceThing(c, w, await c.gtm.workspaces.changes(c.product, id, 30));
  },
};
export const SURFACES: Kind = {
  id: "surface", one: "Surface", many: "Surfaces", says: "One thing in a workspace: ideas laid out, a comparison, a model, a preview, agents at work, what backs something.",
  asked: true,
  async list(c) {
    const all = (await c.gtm.workspaces.list(c.product)).filter((w) => !w.away);
    return (await Promise.all(all.map((w) => Promise.all(w.surfaces.map((s) => surfaceThing(c, w, s)))))).flat();
  },
  async get(c, id) {
    const at = await surfaceOf(c.gtm, c.product, id);
    return at && surfaceThing(c, at.w, at.s);
  },
};
export const surfaceOf = async (gtm: Gtm, space: string, id: string): Promise<{ w: Workspace; s: Surface } | null> => {
  const cut = id.indexOf(".");
  const w = cut < 0 ? null : await readWorkspace(gtm, space, id.slice(0, cut));
  const s = w?.surfaces.find((x) => x.id === id.slice(cut + 1));
  return w && s ? { w, s } : null;
};

// ---- acts

const who = (d: Doing) => ({ key: d.key, by: d.by, day: localDay() });
const wsOn = async (d: Doing): Promise<string> => {
  const p = partsOfAddress(d.on ?? "");
  if (p.kind === "surface") return p.id.slice(0, p.id.indexOf("."));
  if (p.kind !== "workspace") throw new GtmError(`Say which workspace, in \`on\`: ${addressOf(d.space, "workspace", MAIN)}.`, 404, "not_found");
  return p.id;
};
// Where something new goes: the workspace that was named, or the one it's on, or the business's own.
export const intoOf = (d: Doing, into: unknown): string => {
  const at = typeof into === "string" ? into : (d.on ?? "");
  const p = partsOfAddress(at);
  if (typeof into === "string" && (p.kind !== "workspace" || p.space !== d.space)) throw new GtmError(`\`into\` is a workspace in ${d.space}: ${addressOf(d.space, "workspace", MAIN)}.`, 400, "invalid");
  return p.kind === "workspace" ? p.id : p.kind === "surface" ? p.id.slice(0, p.id.indexOf(".")) : MAIN;
};
const change = async (d: Doing, id: string, ops: Op[], copied?: Surface) => d.gtm.workspaces.change(d.space, id, ops, who(d), { first: id === MAIN ? await first(d.gtm, d.space) : null, ok: fits(d, copied) });
export const addSurface = async (d: Doing, into: unknown, s: Omit<Surface, "id">, beside?: string, copied?: Surface): Promise<string> => {
  const ws = intoOf(d, into);
  const w = await readWorkspace(d.gtm, d.space, ws);
  if (!w) throw new GtmError(`There's no workspace ${ws} here.`, 404, "not_found");
  const id = newIdIn(w, s.name);
  await change(d, ws, [{ put: { ...s, id }, ...(beside && w.surfaces.some((x) => x.id === beside) ? { after: beside } : {}) }], copied);
  return surfaceAt(d.space, ws, id);
};
// Somewhere to watch from, wherever work was handed over. It's Tract's own doing, so nobody's undo meets it.
export const showWork = async (d: Doing, ws: string): Promise<void> => {
  const w = await readWorkspace(d.gtm, d.space, ws);
  if (!w || w.surfaces.length >= MOST_SURFACES || w.surfaces.some((s) => s.shows === "run" || s.look?.kind === "work")) return;
  await d.gtm.workspaces.change(d.space, ws, [{ put: { id: newIdIn(w, "Agents at work"), shows: "run", name: "Agents at work", look: { kind: "work", limit: 30 } } }], { key: "tract", by: { name: "Tract", is: "agent" }, day: localDay() });
};
const surfaceOn = async (d: Doing): Promise<{ w: Workspace; s: Surface } | null> => ((p) => (p.kind === "surface" ? surfaceOf(d.gtm, d.space, p.id) : null))(partsOfAddress(d.on ?? ""));
const goesInto = (into: string | undefined): string => (into ? `Into: ${into}` : "");
const withWords = (i: Record<string, unknown>): "nothing" | "yes" => (i.how ? "yes" : "nothing");

// The numbers an idea already has, as something to play with.
const modelOfIdea = async (d: Doing): Promise<{ name: string; model: Model } | null> => {
  if (partsOfAddress(d.on ?? "").kind !== "idea") return null;
  const x = (await readThinking(d.gtm, d.space)).ideas.find((i) => i.at === d.on);
  if (!x) return null;
  const from = x.sums?.because || undefined;
  const s = x.sums ?? { people: 1000, buy: 2, price: 20, cost: 200 };
  return {
    name: x.name.slice(0, 80),
    model: {
      months: 12,
      inputs: [
        { id: "people", name: "People reached a month", value: s.people, ...(from ? { from } : {}) },
        { id: "buy", name: "Buy, of every 100", value: s.buy, min: 0, max: Math.min(100, Math.max(s.buy * 3, 5)), unit: "%", ...(from ? { from } : {}) },
        { id: "price", name: "Each pays a month", value: s.price, unit: "$", ...(from ? { from } : {}) },
        { id: "leave", name: "Leave each month", value: 5, min: 0, max: 30, unit: "%" },
        { id: "cost", name: "Costs a month", value: s.cost, unit: "$", ...(from ? { from } : {}) },
      ],
      outputs: [
        { id: "customers", name: "Customers", is: "was.customers * (1 - leave / 100) + people * buy / 100" },
        { id: "revenue", name: "Comes in a month", is: "customers * price", unit: "$" },
        { id: "left", name: "Left a month", is: "revenue - cost", unit: "$" },
      ],
      goal: { out: "revenue", at: 10_000 },
    },
  };
};

export const WORKSPACE_ACTS: Record<string, Act> = {
  workspace: {
    label: "Make a workspace",
    input: Make,
    where: "a product",
    needs: "nothing",
    then: "It's there at once, for you and every agent. Nothing goes out.",
    undo: "Put it away.",
    shows: (i) => ((x) => [x.name, x.goal, ...x.surfaces.map((s) => s.name)].filter(Boolean).join("\n\n"))(Make.parse(i)),
    async check(i, d) {
      const x = Make.parse(i);
      const id = x.id ?? slug(x.name);
      if (!id) throw new GtmError("Give it an id too: lowercase-with-dashes.", 400, "invalid");
      if (id === MAIN || (await d.gtm.workspaces.read(d.space, id))) throw new GtmError(`There's already one at ${addressOf(d.space, "workspace", id)}. Arrange that one, or give this another name.`, 409, "invalid");
      if (new Set(x.surfaces.map((s) => s.id)).size !== x.surfaces.length) throw new GtmError("Two surfaces have the same id.", 400, "invalid");
      fits(d)(x);
    },
    async run(i, d) {
      const x = Make.parse(i);
      const id = x.id ?? slug(x.name);
      await d.gtm.workspaces.make(d.space, { id, name: x.name, goal: x.goal, surfaces: x.surfaces, away: false, from: null, n: 0 }, who(d));
      return `“${x.name}” is ready: ${addressOf(d.space, "workspace", id)}.`;
    },
  },
  arrange: {
    label: "Change what's in it",
    input: Arrange,
    where: "a workspace",
    needs: "nothing",
    then: "It changes for everyone looking at it.",
    undo: "Undo it: only what this changed goes back.",
    shows: (i) => `${Arrange.parse(i).ops.length} changes`,
    async run(i, d) {
      return (await change(d, await wsOn(d), Arrange.parse(i).ops)).says;
    },
  },
  "undo-change": {
    label: "Undo",
    input: Undo,
    where: "a workspace",
    needs: "nothing",
    then: "Your last change there goes back, and nobody else's does.",
    undo: "Undo that one.",
    shows: () => "Undo",
    async run(i, d) {
      return (await d.gtm.workspaces.undo(d.space, await wsOn(d), who(d), Undo.parse(i).n, { any: d.person, ok: fits(d) })).says;
    },
  },
  compare: {
    label: "Compare",
    input: Compare,
    where: "anything, with the others it's compared to",
    needs: withWords,
    then: "They're put side by side. Say what matters, and an agent fills in the rest.",
    undo: "Undo it in the workspace.",
    shows: (i, _by, _packs, _space, on) => ((x) => ["Compare", x.how ?? "", pointed([on, ...x.with]), goesInto(x.into)].filter(Boolean).join("\n\n"))(Compare.parse(i)),
    async check(i, d) {
      const x = Compare.parse(i);
      mayPoint(d, x.with);
      intoOf(d, x.into);
    },
    async run(i, d) {
      const x = Compare.parse(i);
      const at = [...new Set([...(d.on ? [d.on] : []), ...x.with].map(plainAddress))];
      if (x.how) return handOff(d, { verb: "compare", words: x.how, on: at, into: intoOf(d, x.into) });
      if (at.length < 2) throw new GtmError("Comparing takes two. Add the others in `with`.", 400, "invalid");
      return `Side by side: ${await addSurface(d, x.into, { shows: "compare", name: x.name ?? "Side by side", at })}.`;
    },
  },
  fork: {
    label: "Fork",
    input: Fork,
    where: "a workspace, a surface or a loop, or anything else with what should be different",
    needs: withWords,
    then: "A copy goes its own way, and this one stays as it is.",
    undo: "Put the copy away.",
    shows: (i, _by, _packs, _space, on) => ((x) => ["Fork", x.how ?? "", pointed([on]), goesInto(x.into)].filter(Boolean).join("\n\n"))(Fork.parse(i)),
    async run(i, d) {
      const x = Fork.parse(i);
      const p = partsOfAddress(d.on ?? "");
      if (p.kind === "workspace") {
        const w = await readWorkspace(d.gtm, d.space, p.id);
        if (!w) throw new GtmError("That workspace isn't here.", 404, "not_found");
        const name = x.name ?? `${w.name}, another way`.slice(0, 80);
        const id = await freeId(d, slug(name));
        await d.gtm.workspaces.make(d.space, { ...w, id, name, away: false, from: d.on, n: 0 }, who(d));
        const at = addressOf(d.space, "workspace", id);
        return x.how ? `Forked to ${at}. ${await handOff(d, { verb: "fork", words: x.how, on: [d.on ?? ""], into: id })}` : `Forked: ${at}.`;
      }
      if (x.how) return handOff(d, { verb: "fork", words: x.how, on: d.on ? [d.on] : [], into: intoOf(d, x.into) });
      const here = await surfaceOn(d);
      if (here) return `Forked: ${await addSurface(d, x.into, { ...here.s, name: x.name ?? `${here.s.name}, another way`.slice(0, 80) }, here.s.id, here.s)}.`;
      const several = await (await import("./intent.ts")).ways(d);
      if (several) return `Several ways at it: ${await addSurface(d, x.into, several)}.`;
      throw new GtmError("Say what should be different, in `how`, and an agent tries it.", 400, "invalid");
    },
  },
  simulate: {
    label: "Simulate",
    input: Simulate,
    where: "a model, an idea, or anything with what to find out",
    needs: (i) => (i.how ? "yes" : "nothing"),
    then: "Thousands of versions are worked out here at once. Said in words, an agent builds the numbers, inside the day's budget.",
    undo: "Nothing to undo: trying numbers changes nothing.",
    shows: (i, _by, _packs, _space, on) => ((x) => ["Simulate", x.how ?? "", pointed([on]), goesInto(x.into)].filter(Boolean).join("\n\n"))(Simulate.parse(i)),
    async run(i, d) {
      const x = Simulate.parse(i);
      const here = await surfaceOn(d);
      if (here?.s.model && !x.how) {
        const r = ready(here.s.model);
        for (const k of Object.keys(x.set ?? {})) if (!here.s.model.inputs.some((y) => y.id === k)) throw new GtmError(`There's no input ${k}. There's ${here.s.model.inputs.map((y) => y.id).join(", ")}.`, 400, "invalid");
        return modelWords(r, { ...(x.set ? { set: x.set } : {}), ...(x.runs ? { runs: x.runs } : {}) }).join(" ");
      }
      if (x.how) return handOff(d, { verb: "simulate", words: x.how, on: d.on ? [d.on] : [], into: intoOf(d, x.into) });
      const m = await modelOfIdea(d);
      if (!m) throw new GtmError("There are no numbers behind this yet. Say what to find out, in `how`, and an agent builds them.", 400, "invalid");
      return `Ready to play with: ${await addSurface(d, x.into, { shows: "model", name: m.name, says: "Drag a number and see what follows.", at: d.on ? [d.on] : [], model: m.model })}.`;
    },
  },
  transform: {
    label: "Turn into",
    input: Transform,
    where: "a surface, or anything with what it should do",
    needs: withWords,
    then: "A new surface beside it, of the same things. This one stays.",
    undo: "Undo it in the workspace.",
    shows: (i, _by, _packs, _space, on) => ((x) => [`Turn it into ${x.to === "made" ? "something interactive" : `a ${x.to}`}`, x.how ?? "", pointed([on]), goesInto(x.into)].filter(Boolean).join("\n\n"))(Transform.parse(i)),
    async run(i, d) {
      const x = Transform.parse(i);
      if (x.how) return handOff(d, { verb: "transform", words: `Turn it into a ${x.to} surface. ${x.how}`, on: d.on ? [d.on] : [], into: intoOf(d, x.into) });
      const here = await surfaceOn(d);
      if (!here && partsOfAddress(d.on ?? "").kind === "workspace") throw new GtmError("Say which thing in it, in `on`.", 400, "invalid");
      if (here && x.to === "document" && here.s.shows === "compare") return `Here: ${await addSurface(d, x.into, { shows: "document", name: here.s.name, text: tableText(here.s) }, here.s.id)}.`;
      const made = await (await import("./intent.ts")).turned(d, here?.s ?? null, x.to);
      if (made) return `Here: ${await addSurface(d, x.into, made, here?.s.id)}.`;
      throw new GtmError("That one has to be built. Say what it should do, in `how`, and an agent does it.", 400, "invalid");
    },
  },
  reuse: {
    label: "Use here",
    input: Reuse,
    where: "a product, with what to bring from another",
    needs: "nothing",
    then: "A copy of how it's set up comes here, with what was swapped and what it worked under. Nothing about anybody comes with it, no permission comes with it, and nothing starts.",
    undo: "Put it away.",
    shows: (i) => `Use ${Reuse.parse(i).from} here`,
    async run(i, d) {
      const x = Reuse.parse(i);
      const from = plainAddress(x.from);
      const p = partsOfAddress(from);
      if (!allows(d.reads, p.space) || !(await d.gtm.truth.list()).some((q) => q.id === p.space)) throw new GtmError(`There's no ${p.space} here.`, 404, "not_found");
      if (p.kind === "idea" || p.kind === "version" || p.kind === "play") return (await import("./carry.ts")).carryHere(d, from, x);
      if (p.kind === "workspace") {
        const w = await readWorkspace(d.gtm, p.space, p.id);
        if (!w) throw new GtmError("That workspace isn't there.", 404, "not_found");
        const name = x.name ?? w.name;
        const id = await freeId(d, slug(name));
        const surfaces = w.surfaces.map((s) => carried(s, p.space, d.space));
        fits(d)({ surfaces });
        await d.gtm.workspaces.make(d.space, { id, name, goal: w.goal, surfaces, away: false, from, n: 0 }, who(d));
        return `Ready here: ${addressOf(d.space, "workspace", id)}.`;
      }
      if (p.kind === "surface") {
        const at = await surfaceOf(d.gtm, p.space, p.id);
        if (!at) throw new GtmError("That surface isn't there.", 404, "not_found");
        const s = carried(at.s, p.space, d.space);
        return `Ready here: ${await addSurface(d, x.into, { ...s, name: x.name ?? s.name })}.`;
      }
      if (p.kind === "flow") {
        const f = (await readFlows(d.gtm, p.space)).find((y) => y.id === p.id);
        throw new GtmError(f ? "A loop is used here with the act “use-here”, which takes its drawing." : "That loop isn't there.", 400, "invalid");
      }
      throw new GtmError("What can be used elsewhere is an approach, a play, a workspace, a surface or a loop.", 400, "invalid");
    },
  },
};
const freeId = async (d: Doing, base: string): Promise<string> => {
  for (let i = 1; ; i++) {
    const id = i === 1 ? base || "workspace" : `${(base || "workspace").slice(0, 55)}-${i}`;
    if (id !== MAIN && !(await d.gtm.workspaces.read(d.space, id))) return id;
  }
};
// How it's set up, and none of what it was about: addresses, notes, words and answers stay in the
// business they came from. Numbers come along as guesses, because here that's all they are.
const carried = (s: Surface, from: string, to: string): Surface => {
  const query = <Q extends { space?: string }>(q: Q): Q => (!q.space || q.space === from ? without(q, "space") : { ...q, space: to });
  const { look, reads, text, html, model, offer } = s;
  const setUp = without(s, "at", "selected", "why", "notes", "lines", "place", "options", "cells", "pick", "keeps", "url", "look", "reads", "text", "html", "model", "offer");
  return {
    ...setUp,
    ...(look ? { look: query(look) } : s.at?.length ? { look: { kind: partsOfAddress(s.at[0] ?? "").kind || "idea", limit: 30 } } : {}),
    ...(reads ? { reads: reads.map(query) } : {}),
    ...(text ? { text: text.split("\n").filter((l) => /^#{1,3} /.test(l)).join("\n\n") } : {}),
    ...(s.shows === "made" && html ? { html } : {}),
    ...(model ? { model: { ...model, inputs: model.inputs.map((x) => without(x, "from")) } } : {}),
    // The sums travel. What was written to these people, and what was promised about them, stays.
    ...(offer ? { offer: without(offer, "words", "page", "passes") } : {}),
    ...(s.shows === "loop" ? { shows: "list", look: { kind: "flow", limit: 30 } } : {}),
  };
};
const tableText = (s: Surface): string => {
  const os = [...(s.at ?? []).map((a) => ({ id: a, name: `[[${a}]]` })), ...(s.options ?? [])];
  const cell = (o: string, r: string) => String(s.cells?.[`${o}.${r}`]?.value ?? "").replace(/\|/g, "\\|");
  return [`# ${s.name}`, s.says ?? "", `| | ${os.map((o) => o.name).join(" | ")} |\n|${"---|".repeat(os.length + 1)}\n${(s.rows ?? []).map((r) => `| ${r.name} | ${os.map((o) => cell(o.id, r.id)).join(" | ")} |`).join("\n")}`].filter(Boolean).join("\n\n");
};
