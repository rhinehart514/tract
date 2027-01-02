// Reading a project's code for the map of its parts (../core/productparts.ts makes sense of it). Every
// code file git knows about is read once, as text, and nothing of the project's is run. After that only
// what changed is read again. Nothing leaves this computer, and no file that could hold a secret is opened.

import { execFile, spawn } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { IS_CODE, readCode, type CodeFacts } from "../core/codefile.ts";
import { finderFor, type Alias, type Finder, type Package } from "../core/codelinks.ts";
import { pickList, type PickPart } from "../core/partlist.ts";
import { mapOf, type ProductMap } from "../core/productparts.ts";

// Where a project's files come from: the folder as it is now, or a commit.
export interface Source {
  list(): Promise<string[]>;
  // Null for a file that isn't there.
  read(paths: readonly string[]): Promise<Map<string, string | null>>;
}

// Longer than this is something a tool wrote, not a person or an agent.
const MOST = 400_000;
const LEFT_OUT = /(^|\/)(node_modules|dist|build|out|\.next|\.turbo|coverage|vendor)\/|\.min\.js$|\.d\.ts$/;
const PACKAGE = /(^|\/)package\.json$/;
const PATHS = /(^|\/)(tsconfig|jsconfig)(\.base)?\.json$/;
const wanted = (f: string): boolean => !LEFT_OUT.test(f) && (IS_CODE.test(f) || PACKAGE.test(f) || PATHS.test(f));

const git = (dir: string, args: string[]): Promise<string> =>
  new Promise((done, fail) => execFile("git", ["-C", dir, ...args], { encoding: "utf8", timeout: 30_000, maxBuffer: 64 * 1024 * 1024 }, (err, out) => (err ? fail(new Error(err.message)) : done(out))));

export const folder = (dir: string): Source => ({
  // What's in git and what isn't yet, without what it's told to ignore.
  list: async () => [...new Set((await git(dir, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"])).split("\0").filter(Boolean))],
  read: async (paths) => {
    const out = new Map<string, string | null>();
    let next = 0;
    const one = async () => {
      for (let p = paths[next++]; p !== undefined; p = paths[next++]) {
        const at = join(dir, p);
        try {
          out.set(p, (await stat(at)).size > MOST ? "" : await readFile(at, "utf8"));
        } catch {
          out.set(p, null); // gone since it was listed
        }
      }
    };
    await Promise.all(Array.from({ length: 32 }, one));
    return out;
  },
});

export const commit = (dir: string, ref: string): Source => ({
  list: async () => (await git(dir, ["ls-tree", "-r", "-z", "--name-only", ref])).split("\0").filter(Boolean),
  read: (paths) =>
    new Promise((done, fail) => {
      const ps = paths.filter((p) => !p.includes("\n"));
      const child = spawn("git", ["-C", dir, "cat-file", "--batch"], { stdio: ["pipe", "pipe", "ignore"] });
      const got: Buffer[] = [];
      child.stdout.on("data", (b: Buffer) => got.push(b));
      child.stdin.on("error", fail);
      child.on("error", fail);
      child.on("close", () => {
        const all = Buffer.concat(got);
        const out = new Map<string, string | null>();
        let at = 0;
        for (const p of ps) {
          const end = all.indexOf(10, at);
          const head = all.subarray(at, end).toString("utf8");
          const size = / blob (\d+)$/.exec(head)?.[1];
          at = end + 1;
          if (size === undefined) {
            out.set(p, null);
            continue;
          }
          const n = Number(size);
          out.set(p, n > MOST ? "" : all.subarray(at, at + n).toString("utf8"));
          at += n + 1;
        }
        done(out);
      });
      child.stdin.end(ps.map((p) => `${ref}:${p}\n`).join(""));
    }),
});

const strings = (v: unknown): [string, string][] => {
  if (typeof v === "string") return [[".", v]];
  if (typeof v !== "object" || v === null) return [];
  const pick = (x: unknown): string | null => {
    if (typeof x === "string") return x;
    if (typeof x !== "object" || x === null) return null;
    const o = x as Record<string, unknown>;
    // The source before what's built from it: that's the one that gets changed.
    for (const k of ["source", "development", "types", "import", "default", "require", ...Object.keys(o)]) {
      const hit = k in o ? pick(o[k]) : null;
      if (hit && !/(^|\/)dist\//.test(hit)) return hit;
    }
    return null;
  };
  const keys = Object.keys(v);
  if (keys.length && !keys.some((k) => k.startsWith("."))) {
    const all = pick(v);
    return all ? [[".", all]] : [];
  }
  return Object.entries(v).flatMap(([k, x]): [string, string][] => {
    const to = pick(x);
    return to ? [[k, to]] : [];
  });
};
// tsconfig.json with its comments and last commas taken out.
const loose = (text: string): unknown => {
  const plain = text.replace(/("(?:[^"\\]|\\.)*")|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (_, s: string | undefined) => s ?? "").replace(/("(?:[^"\\]|\\.)*")|,(\s*[}\]])/g, (_, s: string | undefined, e: string | undefined) => s ?? e ?? "");
  try {
    return JSON.parse(plain) as unknown;
  } catch {
    return null; // halfway through being written
  }
};
const dirOf = (f: string): string => (f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "");
const packageIn = (file: string, text: string): Package | null => {
  const p = loose(text) as { name?: unknown; main?: unknown; exports?: unknown; dependencies?: object; devDependencies?: object; peerDependencies?: object } | null;
  if (!p) return null;
  const main = typeof p.main === "string" ? p.main : null;
  return { dir: dirOf(file), name: typeof p.name === "string" ? p.name : "", deps: Object.keys({ ...p.dependencies, ...p.devDependencies, ...p.peerDependencies }), exports: [...strings(p.exports), ...(main ? [[".", main] as [string, string]] : [])] };
};
const aliasIn = (file: string, text: string): Alias | null => {
  const c = (loose(text) as { compilerOptions?: { baseUrl?: unknown; paths?: Record<string, unknown> } } | null)?.compilerOptions;
  if (!c || (!c.paths && !c.baseUrl)) return null;
  const paths = Object.entries(c.paths ?? {}).map(([k, v]): [string, string[]] => [k, Array.isArray(v) ? v.filter((x) => typeof x === "string") : []]);
  return { dir: dirOf(file), base: typeof c.baseUrl === "string" ? c.baseUrl : "", paths };
};

export interface OpenProduct {
  map: ProductMap;
  // Reads again what changed, and nothing else: paths from the top of the project.
  changed(paths: readonly string[], from?: Source): Promise<ProductMap>;
}

export const openProduct = async (source: Source): Promise<OpenProduct> => {
  const files = new Set(await source.list());
  const code = new Map<string, CodeFacts>();
  const packages = new Map<string, Package>();
  const aliases = new Map<string, Alias>();
  let find: Finder | null = null;
  const take = (read: Map<string, string | null>) => {
    for (const [path, text] of read) {
      // A file come or gone, or the settings that say where imports go, can move any of them.
      if (files.has(path) !== (text !== null) || PACKAGE.test(path) || PATHS.test(path)) find = null;
      for (const m of [code, packages, aliases]) m.delete(path);
      if (text === null) {
        files.delete(path);
        continue;
      }
      files.add(path);
      if (!wanted(path)) continue;
      if (IS_CODE.test(path)) code.set(path, readCode(text));
      else if (PACKAGE.test(path)) {
        const p = packageIn(path, text);
        if (p) packages.set(path, p);
      } else {
        const a = aliasIn(path, text);
        if (a) aliases.set(path, a);
      }
    }
  };
  const draw = () => {
    const project = { files: [...files].filter((f) => !LEFT_OUT.test(f)), code, packages: [...packages.values()], aliases: [...aliases.values()] };
    find ??= finderFor(project);
    return mapOf({ ...project, find });
  };
  take(await source.read([...files].filter(wanted)));
  const open: OpenProduct = {
    map: draw(),
    changed: async (paths, from = source) => {
      take(await from.read(paths));
      open.map = draw();
      return open.map;
    },
  };
  return open;
};

// A product's parts to pick from, read again once what was read is a minute old. Agents ask in bursts,
// and a big product takes a second or two to read.
const FRESH = 60_000;
export const createParts = (repoOf: (product: string) => Promise<string>, now: () => number = Date.now) => {
  const held = new Map<string, { at: number; list: Promise<PickPart[]> }>();
  return async (product: string): Promise<PickPart[]> => {
    const dir = await repoOf(product).catch(() => null);
    if (dir === null) return [];
    const had = held.get(dir);
    if (had && now() - had.at < FRESH) return had.list;
    // A folder that isn't in git has no list to read: no parts, not a failure.
    const list = openProduct(folder(dir)).then((o) => pickList(o.map), () => []);
    held.set(dir, { at: now(), list });
    return list;
  };
};
