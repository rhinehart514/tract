// Keeps each product's picture (../core/picture.ts) up to date with its code. The first look reads the
// whole project once; after that git is asked what moved and only those files are read again. Nothing of
// the project's runs, nothing is written in it, and no file that could hold a secret is opened.

import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { wordsOn, type PageWords } from "../core/pagewords.ts";
import { pickList, type PickPart } from "../core/partlist.ts";
import { codeFolders, foldInto, IS_SCHEMA, pictureOf, tablesAsked, tablesIn, type Picture } from "../core/picture.ts";
import type { ProductMap } from "../core/productparts.ts";
import { pickOf, withReading, type Reading } from "../core/reading.ts";
import { CAN_HOLD_STEPS, stepsOf, type StepFound } from "../core/aisteps.ts";
import { headOf } from "../shared/gitref.ts";
import { folder, openProduct, type OpenProduct, type Source } from "./productmap.ts";

export const git = (dir: string, args: string[], ms = 15_000): Promise<string> =>
  new Promise((done, fail) => execFile("git", ["--no-optional-locks", "-C", dir, ...args], { encoding: "utf8", timeout: ms, maxBuffer: 32 * 1024 * 1024 }, (e, out) => (e ? fail(new Error(e.message)) : done(out))));

// What's different in a folder from its last commit, as git lists it: a moved file is both its names.
export const unsaved = async (dir: string): Promise<string[]> => {
  const out = (await git(dir, ["status", "--porcelain=v1", "-z", "--untracked-files=all"])).split("\0");
  const files: string[] = [];
  for (let i = 0; i < out.length; i++) {
    const row = out[i] ?? "";
    if (row.length < 4) continue;
    files.push(row.slice(3));
    if (/[RC]/.test(row.slice(0, 2)) && out[i + 1]) files.push(out[++i] ?? "");
  }
  return files;
};

const SETTINGS = /(^|\/)vercel\.json$/;
// Read besides the map, which is only JavaScript: how its data is laid out, what runs on a timer, and the
// Python a product's AI work is often in.
const BESIDES = (f: string): boolean => IS_SCHEMA.test(f) || SETTINGS.test(f) || (f.endsWith(".py") && CAN_HOLD_STEPS(f));
const jobsIn = (file: string, text: string): { at: string; when: string; file: string }[] => {
  try {
    const crons = (JSON.parse(text) as { crons?: { path?: unknown; schedule?: unknown }[] }).crons ?? [];
    return crons.flatMap((c) => (typeof c.path === "string" && typeof c.schedule === "string" ? [{ at: c.path.split("?")[0] ?? c.path, when: c.schedule, file }] : []));
  } catch {
    return []; // halfway through being written
  }
};

export interface Read {
  map: ProductMap;
  picture: Picture;
  list: PickPart[];
  // When the code was last looked at.
  at: number;
}
interface Held {
  open: OpenProduct;
  extra: { words: Map<string, PageWords>; tables: Map<string, string[]>; asks: Map<string, string[]>; jobs: Map<string, { at: string; when: string; file: string }[]>; steps: Map<string, StepFound[]> };
  source: Source;
  head: string | null;
  dirty: Map<string, string>;
  read: Read;
}

const marks = async (dir: string, files: readonly string[]): Promise<Map<string, string>> =>
  new Map(await Promise.all(files.slice(0, 3000).map(async (f): Promise<[string, string]> => [f, await stat(join(dir, f)).then((s) => `${s.mtimeMs} ${s.size}`, () => "gone")])));

const begin = async (dir: string): Promise<Held> => {
  const extra: Held["extra"] = { words: new Map(), tables: new Map(), asks: new Map(), jobs: new Map(), steps: new Map() };
  const note = (path: string, text: string | null) => {
    for (const m of [extra.words, extra.tables, extra.asks, extra.jobs, extra.steps]) m.delete(path);
    if (!text) return;
    if (/\.(tsx|jsx|mdx?)$/.test(path)) extra.words.set(path, wordsOn(text));
    const does = stepsOf(path, text);
    if (does.length) extra.steps.set(path, does);
    if (SETTINGS.test(path)) extra.jobs.set(path, jobsIn(path, text));
    const made = tablesIn(path, text);
    if (made.length) extra.tables.set(path, made);
    const asked = IS_SCHEMA.test(path) ? [] : tablesAsked(text);
    if (asked.length) extra.asks.set(path, asked);
  };
  const base = folder(dir);
  // The map reads each file once; what the picture needs besides is taken from the same reading.
  const source: Source = {
    list: () => base.list(),
    async read(paths) {
      const got = await base.read(paths);
      for (const [p, text] of got) note(p, text);
      return got;
    },
  };
  const [head, files] = [headOf(dir), await unsaved(dir).catch(() => [])];
  const dirty = await marks(dir, files);
  const open = await openProduct(source);
  const has = [...open.map.has].filter(BESIDES);
  const besides = [...has.filter((f) => !f.endsWith(".py")).slice(0, 400), ...has.filter((f) => f.endsWith(".py")).slice(0, 2000)];
  for (const [p, text] of await base.read(besides)) note(p, text);
  return { open, extra, source, head, dirty, read: drawn(open, extra) };
};
const drawn = (open: OpenProduct, x: Held["extra"]): Read => {
  const jobs = [...x.jobs.values()].flat().map((j) => ({ ...j, file: open.map.routes.find((r) => r.address === j.at)?.file ?? j.file }));
  const picture = pictureOf(open.map, { words: x.words, tables: x.tables, asks: x.asks, jobs, steps: x.steps });
  // With no pages to draw, the folders its code is in come first.
  if (picture.sort !== "next") {
    const had = new Set(picture.pieces.flatMap((p) => p.code));
    const folders = codeFolders([...open.map.has]).filter((f) => !had.has(f.code[0] ?? ""));
    picture.pieces = [...picture.pieces.filter((p) => p.is === "code" && !p.key.startsWith("code:")), ...folders, ...picture.pieces.filter((p) => p.is !== "code")];
    if (picture.sort === "none" && folders.length) {
      picture.sort = "code";
      picture.note = "Cofork can only read pages from Next.js code, so this shows the folders its code is in. Its pages aren't drawn.";
    }
  }
  return { map: open.map, picture, list: pickList(open.map), at: Date.now() };
};

const again = async (dir: string, h: Held): Promise<Read> => {
  const head = headOf(dir);
  const dirty = await marks(dir, await unsaved(dir));
  const moved = new Set<string>();
  for (const [f, m] of dirty) if (h.dirty.get(f) !== m) moved.add(f);
  // Put back, or committed: what it says now may differ from what was read.
  for (const f of h.dirty.keys()) if (!dirty.has(f)) moved.add(f);
  if (head !== h.head && head && h.head) for (const f of (await git(dir, ["diff", "--name-only", "-z", h.head, head])).split("\0")) if (f) moved.add(f);
  h.head = head;
  h.dirty = dirty;
  if (moved.size) {
    const files = [...moved];
    const besides = files.filter(BESIDES);
    if (besides.length) await h.source.read(besides);
    await h.open.changed(files);
    h.read = drawn(h.open, h.extra);
  } else h.read = { ...h.read, at: Date.now() };
  return h.read;
};

// How long a reading stands before git is asked again.
const FRESH = 2_500;
const MOST = 12;
export interface Pictures {
  // What's known now, at once when it's been read before; what moved since is read behind it.
  read(product: string): Promise<Read | null>;
  // Read with everything that has changed up to now.
  now(product: string): Promise<Read | null>;
}
// `readingOf`: what an agent that read the whole product said it's made of, when one has.
export const createPictures = (repoOf: (product: string) => Promise<string>, now: () => number = Date.now, readingOf: (product: string) => Promise<Reading | null> = async () => null): Pictures => {
  const joined = new WeakMap<Picture, { at: string; picture: Picture; list: PickPart[] }>();
  const joinedTo = async (product: string, r: Read | null): Promise<Read | null> => {
    const said = r && (await readingOf(product).catch(() => null));
    if (!r || !said) return r;
    let had = joined.get(r.picture);
    if (had?.at !== said.at) {
      const picture = withReading(r.picture, said);
      const list = picture.sort === "read" ? [...r.list.filter((p) => picture.pieces.some((q) => q.key === p.key)), ...pickOf(said)] : r.list;
      foldInto(picture.pieces, r.list);
      had = { at: said.at, picture, list };
      joined.set(r.picture, had);
    }
    return { ...r, picture: had.picture, list: had.list };
  };
  const held = new Map<string, { h: Promise<Held | null>; at: number; busy: Promise<unknown> | null }>();
  const open = (dir: string) => {
    const had = held.get(dir);
    if (had) {
      // The one looked at last is the last to go.
      held.delete(dir);
      held.set(dir, had);
      return had;
    }
    // A folder that isn't in git has no list to read: nothing to draw, not a failure.
    const e = { h: begin(dir).catch(() => null), at: now(), busy: null as Promise<unknown> | null };
    held.set(dir, e);
    for (const k of held.keys()) if (held.size > MOST) held.delete(k);
    e.h.then((h) => {
      if (!h && held.get(dir) === e) setTimeout(() => held.get(dir) === e && held.delete(dir), 10_000).unref();
    }, () => undefined);
    return e;
  };
  const refresh = (dir: string, e: ReturnType<typeof open>): Promise<unknown> => {
    e.busy ??= e.h.then((h) => (h ? again(dir, h) : null)).catch(() => null).finally(() => {
      e.at = now();
      e.busy = null;
    });
    return e.busy;
  };
  const dirOf = (product: string) => repoOf(product).catch(() => null);
  return {
    async read(product) {
      const dir = await dirOf(product);
      if (dir === null) return null;
      const e = open(dir);
      const h = await e.h;
      if (h && now() - e.at > FRESH) refresh(dir, e).catch(() => undefined);
      return joinedTo(product, h?.read ?? null);
    },
    async now(product) {
      const dir = await dirOf(product);
      if (dir === null) return null;
      const e = open(dir);
      const h = await e.h;
      if (h && now() - e.at > 300) await refresh(dir, e);
      return joinedTo(product, h?.read ?? null);
    },
  };
};
