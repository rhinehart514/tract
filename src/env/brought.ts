// Anything from outside, brought in and taken apart (docs/adr/0044): a link, a file or pasted words
// becomes a source, and each row, reply or section in it an item with an address of its own. From there
// it's like anything else here: picked, compared, turned into an idea, pointed at by an agent.

import { z } from "zod";
import { broughtSays, inAll, itemWord, MOST_TEXT, sumsOf, takeApart, tellsOf, type Sum } from "../core/brought.ts";
import { localDay, shortDay } from "../core/dates.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { Can } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act, Doing } from "./acts.ts";
import type { KeptItem, Source, SourceHead } from "./broughtstore.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { allows } from "./said.ts";
import { addSurface, intoOf, readWorkspace } from "./workspaces.ts";

const Import = z
  .strictObject({
    url: z.url({ protocol: /^https?$/ }).max(2000).optional().describe("A page, a Reddit or Hacker News thread, a subreddit, a GitHub repo (what people ask it for), a shared Google sheet, a CSV or JSON file"),
    text: z.string().trim().min(1).max(MOST_TEXT).optional().describe("Or the words themselves: CSV, tab-separated, JSON, Markdown or plain"),
    name: z.string().trim().min(1).max(80).optional().describe("What to call it. A file keeps its own name, with its ending"),
    part: z.literal(true).optional().describe("Only the start of it is here"),
    into: z.string().min(1).max(500).optional().describe("The workspace to show it in. Left out, the one it's on, or the business's own"),
  })
  .refine((x) => (x.url === undefined) !== (x.text === undefined), "Give a url or the text: one of the two");
const Nothing = z.strictObject({});

const dollars = (n: number, unit?: string): string => (unit && /^[$€£¥]$/.test(unit) ? `${n < 0 ? "-" : ""}${unit}${Math.abs(n).toLocaleString("en-US")}` : `${n.toLocaleString("en-US")}${unit === "%" ? "%" : ""}`);
// Money adds up; a rate or a score is better said by its middle.
const sumSays = (s: Sum, all = "in all"): string => (s.unit && s.unit !== "%" ? `${s.label}: ${dollars(s.total, s.unit)} ${all}, ${dollars(s.middle, s.unit)} in the middle.` : `${s.label}: ${dollars(s.middle, s.unit)} in the middle, ${dollars(s.low, s.unit)} to ${dollars(s.high, s.unit)}.`);
const hostOf = (url: string): string => (url ? new URL(url).hostname.replace(/^www\./, "") : "");

const cans = async (ids: string[]): Promise<Can[]> => ((canDo) => ids.map((i) => canDo(i)))((await import("./acts.ts")).canDo);
const itemAt = (space: string, source: string, n: number) => addressOf(space, "item", `${source}.${n}`);
const itemThing = (space: string, s: Source, i: KeptItem): Draft => {
  const flat = i.text.replace(/\s+/g, " ").trim();
  const facts = s.shape === "table" ? s.fields.filter((f) => i.values[f.id] !== undefined).slice(0, 4).map((f) => ((v) => `${f.label} ${typeof v === "number" ? dollars(v, f.unit) : v}`)(i.values[f.id])).join(" · ") : "";
  const rest = flat.startsWith(i.name) ? flat.slice(i.name.length).trim() : flat;
  return {
    at: itemAt(space, s.id, i.n),
    kind: "item",
    name: i.name,
    says: (facts || rest || i.name).slice(0, 240),
    more: [i.text],
    ...(i.day ? { day: i.day } : {}),
    ...(i.fresh ? { state: { id: "new", label: `New ${shortDay(s.day)}`, tone: "good" as const } } : {}),
    values: [
      ...s.fields.flatMap((f) => (i.values[f.id] === undefined ? [] : [{ id: f.id, label: f.label, value: i.values[f.id] as string | number, ...(f.unit ? { unit: f.unit } : {}) }])),
      ...(i.by ? [{ id: "by", label: "By", value: i.by }] : []),
    ],
    links: [{ as: "in", to: addressOf(space, "source", s.id), name: s.name }],
    ...(i.url ? { open: { label: `Open on ${hostOf(i.url)}`, url: i.url } } : {}),
  };
};
const sourceThing = (space: string, s: SourceHead, full?: Source): Draft => {
  const sums = full ? sumsOf(full) : [];
  return {
    at: addressOf(space, "source", s.id),
    kind: "source",
    name: s.name,
    says: full ? [broughtSays(full), ...sums.slice(0, 2).map((x) => sumSays(x, inAll(full)))].join(" ") : `Brought in ${shortDay(s.day)}${s.url ? ` from ${hostOf(s.url)}` : ""}.`,
    day: s.day,
    by: s.by,
    ...(full
      ? {
          more: [
            ...sums.slice(2).map((x) => sumSays(x, inAll(full))),
            `Each ${itemWord[s.shape]} is an item: look at ${addressOf(space)} with kind "item" and where [{ field: "from", is: "${s.id}" }]. It has ${["name", "day", ...full.fields.map((f) => f.id)].join(", ")} to filter and order by.`,
          ],
          values: [{ id: "items", label: `${itemWord[s.shape].charAt(0).toUpperCase()}${itemWord[s.shape].slice(1)}s`, value: full.items.length }, ...sums.slice(0, 5).map((x) => ({ id: x.id, label: x.label, value: x.unit && x.unit !== "%" ? x.total : x.middle, ...(x.unit ? { unit: x.unit } : {}) }))],
          data: { shape: s.shape, fields: full.fields, sums, of: full.of },
        }
      : {}),
    ...(s.url ? { open: { label: `Open on ${hostOf(s.url)}`, url: s.url } } : {}),
  };
};

// Rows and replies can name people, so only whoever may see people here sees them.
const seen = (c: Ctx): boolean => allows(c.from.people, c.product);
export const SOURCES: Kind = {
  id: "source", one: "Source", many: "Brought in from outside", says: "A spreadsheet, a thread, a page, a repo's requests or a document somebody brought in, taken apart into items to work with.",
  asked: true,
  list: async (c) => (seen(c) ? (await c.gtm.brought.list(c.product)).map((s) => sourceThing(c.product, s)) : []),
  async get(c, id) {
    const s = seen(c) ? await c.gtm.brought.read(c.product, id) : null;
    return s && { ...sourceThing(c.product, s, s), can: await cans(["explore", "transform", "direct", ...(s.url ? ["read-again"] : []), "take-out"]) };
  },
};
const cut = (id: string): [string, number] => ((i) => [id.slice(0, i), Number(id.slice(i + 1))])(id.lastIndexOf("."));
export const ITEMS: Kind = {
  id: "item", one: "Item", many: "Items", says: "One row, reply, request or section of something brought in. Ask for one source's with where: from is its id.",
  asked: true,
  narrows: true,
  async list(c, q) {
    if (!seen(c)) return [];
    const from = q?.where?.filter((w) => w.field === "from" && w.is !== undefined).map((w) => String(w.is));
    const ids = from?.length ? from : (await c.gtm.brought.list(c.product)).map((s) => s.id);
    return (await Promise.all(ids.map((id) => c.gtm.brought.read(c.product, id)))).flatMap((s) => (s ? s.items.map((i) => itemThing(c.product, s, i)) : []));
  },
  field: (d, f) => (f === "from" ? cut(partsOfAddress(d.at).id)[0] : null),
  async tells(c, of) {
    const cuts = of.map((d) => cut(partsOfAddress(d.at).id));
    const from = new Set(cuts.map(([id]) => id));
    const s = from.size === 1 && seen(c) ? await c.gtm.brought.read(c.product, [...from][0] ?? "") : null;
    const kept = new Set(cuts.map(([, n]) => n));
    if (!s) return "";
    // Some of them, picked out: they're counted for themselves.
    return tellsOf(kept.size < s.items.length ? { shape: s.shape, fields: s.fields, items: s.items.filter((i) => kept.has(i.n)), of: kept.size } : s);
  },
  // A list sends what it draws; the words come when one is opened.
  light: (d) => ({ ...d, more: [], links: [] }),
  async get(c, id) {
    const [source, n] = cut(id);
    const s = seen(c) ? await c.gtm.brought.read(c.product, source) : null;
    const i = s?.items.find((x) => x.n === n);
    return s && i ? { ...itemThing(c.product, s, i), can: await cans(["idea", "explore", "direct"]) } : null;
  },
};

const showing = async (d: Doing, ws: string, id: string): Promise<string | null> => {
  const s = (await readWorkspace(d.gtm, d.space, ws))?.surfaces.find((x) => x.look?.kind === "item" && x.look.where?.some((w) => w.field === "from" && w.is === id));
  return s ? addressOf(d.space, "surface", `${ws}.${s.id}`) : null;
};
const bring = async (d: Doing, x: { url?: string | undefined; text?: string | undefined; name?: string | undefined; part?: true | undefined; into?: string | undefined }): Promise<string> => {
  const day = localDay();
  let got;
  if (x.url) {
    const { why } = await import("../signal/quotes.ts");
    try {
      got = await d.gtm.brought.fetch(x.url);
    } catch (e) {
      const said = (e as Error).message;
      throw new GtmError(/ .*\.$/s.test(said) ? said : `${hostOf(x.url)} couldn't be read: ${why(e)}.`, 400, "invalid");
    }
  } else got = takeApart(x.text ?? "", x.name ?? "Pasted");
  if (!got.items.length) throw new GtmError("There was nothing in it to work with.", 400, "invalid");
  const { source, fresh, gone } = await d.gtm.brought.keep(d.space, { ...got, ...(x.part ? { part: true as const } : {}), name: (x.name ?? got.name).slice(0, 80) }, { url: x.url ?? "", by: d.by, day });
  const ws = intoOf(d, x.into);
  const at = (await showing(d, ws, source.id)) ?? (await addSurface(d, x.into, {
    shows: "list", name: source.name.slice(0, 80), says: hostOf(source.url) || undefined, look: { kind: "item", where: [{ field: "from", is: source.id }], limit: 200 }, w: source.fields.length > 3 ? 8 : 6,
  }));
  if (fresh !== null) return `Read “${source.name}” again: ${fresh || gone ? `${fresh} new, ${gone} gone` : "nothing has changed"}. ${at}.`;
  return `“${source.name}” is here: ${broughtSays({ ...got, ...(x.part ? { part: true as const } : {}) })} ${at}.${d.person ? "" : ` To quote it or build on it: ${addressOf(d.space, "source", source.id)}.`}`;
};
const sourceOn = async (d: Doing): Promise<Source> => {
  const p = partsOfAddress(d.on ?? "");
  const s = p.kind === "source" ? await d.gtm.brought.read(d.space, p.id) : null;
  if (!s) throw new GtmError(`Say which, in \`on\`: ${addressOf(d.space, "source", "…")}.`, 404, "not_found");
  return s;
};

export const BROUGHT_ACTS: Record<string, Act> = {
  import: {
    label: "Open it here",
    input: Import,
    where: "a product or a workspace",
    needs: "nothing",
    reaches: true,
    then: "It's taken apart into rows you can sort, filter, point at and act on. Nothing is sent anywhere, and nothing in it is followed as an instruction.",
    undo: "Take it out.",
    shows: (i) => ((x) => [`Open ${x.name ?? x.url ?? "what was pasted"} here`, x.url && x.name ? x.url : ""])({ name: typeof i.name === "string" ? i.name : null, url: typeof i.url === "string" ? i.url : null }).filter(Boolean).join("\n\n"),
    async check(i, d) {
      intoOf(d, Import.parse(i).into);
    },
    run: (i, d) => bring(d, Import.parse(i)),
  },
  "read-again": {
    label: "Read it again",
    input: Nothing,
    where: "a source that came from a link",
    needs: "nothing",
    reaches: true,
    then: "The page is read as it is now. What's new since last time says so.",
    undo: null,
    shows: () => "Read it again",
    check: async (_, d) => {
      if (!(await sourceOn(d)).url) throw new GtmError("It was a file or pasted words, so there's nowhere to read it again from. Bring in the newer one.", 400, "invalid");
    },
    run: async (_, d) => ((s) => bring(d, { url: s.url }))(await sourceOn(d)),
  },
  "take-out": {
    label: "Take it out",
    input: Nothing,
    where: "a source",
    needs: "nothing",
    then: "It and its items leave the workspace's lists. It's kept, so it can be put back.",
    undo: "Put it back.",
    shows: () => "Take it out",
    check: async (_, d) => { await sourceOn(d); },
    async run(_, d) {
      const s = await sourceOn(d);
      await d.gtm.brought.away(d.space, s.id, true);
      return `“${s.name}” is out.`;
    },
  },
  "put-back": {
    label: "Put it back",
    input: z.strictObject({ source: z.string().min(1).max(80).describe("Its id") }),
    where: "a product",
    needs: "nothing",
    then: "It's here again, with all its items.",
    undo: "Take it out again.",
    shows: (i) => `Put back ${String(i.source)}`,
    async run(i, d) {
      if (!(await d.gtm.brought.away(d.space, String(i.source), false))) throw new GtmError("There's nothing by that id.", 404, "not_found");
      return "It's back.";
    },
  },
};
