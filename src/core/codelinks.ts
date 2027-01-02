// Which file leans on which, across a whole project: imports followed through path aliases, workspace
// packages and files that only pass others on, the addresses a page calls, and the typed calls that
// reach a router. What leans on a file is what may be affected when it changes. Pure.

import { IS_CODE, IS_TEST, type CodeFacts } from "./codefile.ts";
import { WRAPS, type Route } from "./nextroutes.ts";

export interface Package {
  dir: string;
  name: string;
  deps: string[];
  // "./client" to "./src/client.ts", as its package.json hands them out.
  exports: [string, string][];
}
export interface Alias {
  // The folder whose tsconfig.json says so.
  dir: string;
  base: string;
  paths: [string, string[]][];
}
export interface Project {
  files: readonly string[];
  code: ReadonlyMap<string, CodeFacts>;
  packages: readonly Package[];
  aliases: readonly Alias[];
  // Where each import goes, kept from the last read while no file has come or gone.
  find?: Finder;
}
// The file an import in another file means, or null for one outside the project.
export type Finder = (from: string, spec: string) => string | null;
export interface Links {
  // What leans on a file, through the names it really takes.
  back: Map<string, Set<string>>;
  // What takes anything from a file that only passes others on.
  through: Map<string, Set<string>>;
  // Outside packages each file takes: "stripe", "@aws-sdk/client-s3".
  outside: Map<string, Set<string>>;
  // Files that only join routers up. Everything reaches them, so they say nothing about where.
  joints: Set<string>;
}

const ENDS = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".mts", ".cjs", "/index.ts", "/index.tsx", "/index.js", "/index.jsx"];

const tidy = (path: string): string => {
  const out: string[] = [];
  for (const p of path.split("/")) {
    if (p === "..") out.pop();
    else if (p && p !== ".") out.push(p);
  }
  return out.join("/");
};
const dirOf = (f: string): string => (f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "");
const fill = (pattern: string, spec: string, to: string): string | null => {
  const star = pattern.indexOf("*");
  if (star < 0) return pattern === spec ? to : null;
  const [head, tail] = [pattern.slice(0, star), pattern.slice(star + 1)];
  return spec.length >= head.length + tail.length && spec.startsWith(head) && spec.endsWith(tail) ? to.replace("*", spec.slice(head.length, spec.length - tail.length)) : null;
};

export const finderFor = ({ files, packages, aliases }: Pick<Project, "files" | "packages" | "aliases">): Finder => {
  const have = new Set(files);
  const at = (path: string): string | null => {
    const p = tidy(path);
    for (const e of ENDS) if (have.has(p + e) && IS_CODE.test(p + e)) return p + e;
    // "./thing.js" in a project whose files are .ts.
    const bare = p.replace(/\.(m|c)?jsx?$/, "");
    if (bare !== p) for (const e of ENDS) if (e && have.has(bare + e)) return bare + e;
    return null;
  };
  const named = new Map(packages.filter((p) => p.name).map((p) => [p.name, p]));
  const near = [...aliases].sort((a, b) => b.dir.length - a.dir.length);
  const fromPackage = (spec: string): string | null => {
    const bits = spec.split("/");
    const name = bits.slice(0, spec.startsWith("@") ? 2 : 1).join("/");
    const pkg = named.get(name);
    if (!pkg) return null;
    const rest = spec.slice(name.length + 1);
    const want = rest ? `./${rest}` : ".";
    for (const [from, to] of pkg.exports) {
      const hit = fill(from, want, to);
      const file = hit && at(`${pkg.dir}/${hit}`);
      if (file) return file;
    }
    for (const base of rest ? [rest, `src/${rest}`, `lib/${rest}`, `dist/${rest}`] : ["src/index", "index", "src/main", "src"]) {
      const file = at(`${pkg.dir}/${base}`);
      if (file) return file;
    }
    return null;
  };
  const seen = new Map<string, string | null>();
  return (from: string, spec: string): string | null => {
    const dir = dirOf(from);
    const k = spec.startsWith(".") ? `${dir}\n${spec}` : `${near.find((a) => a.dir === "" || from.startsWith(`${a.dir}/`))?.dir ?? "-"}\n${spec}`;
    const hit = seen.get(k);
    if (hit !== undefined) return hit;
    const find = (): string | null => {
      if (spec.startsWith(".")) return at(`${dir}/${spec}`);
      for (const a of near) {
        if (a.dir !== "" && !from.startsWith(`${a.dir}/`)) continue;
        for (const [pattern, tos] of a.paths) {
          for (const to of tos) {
            const path = fill(pattern, spec, to);
            const file = path !== null && at(`${a.dir}/${a.base}/${path}`);
            if (file) return file;
          }
        }
        const file = a.base && at(`${a.dir}/${a.base}/${spec}`);
        if (file) return file;
      }
      return fromPackage(spec);
    };
    const found = find();
    seen.set(k, found);
    return found;
  };
};

const packageOf = (spec: string): string | null => (/^(\.|\/|~\/|@\/|#|node:)/.test(spec) ? null : spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/"));

export const linksIn = (project: Project, routes: readonly Route[]): Links => {
  const { code, files } = project;
  const find = project.find ?? finderFor(project);
  const [back, through, outside] = [new Map<string, Set<string>>(), new Map<string, Set<string>>(), new Map<string, Set<string>>()];
  const put = (map: Map<string, Set<string>>, k: string, v: string) => {
    if (k === v) return;
    const s = map.get(k);
    if (s) s.add(v);
    else map.set(k, new Set([v]));
  };
  // The file a name really comes from, past any that only pass it on.
  const from = new Map<string, string>();
  const source = (file: string, name: string, depth = 0): string => {
    if (depth) return follow(file, name, depth);
    const k = `${file}\n${name}`;
    const hit = from.get(k) ?? follow(file, name, 0);
    from.set(k, hit);
    return hit;
  };
  const follow = (file: string, name: string, depth: number): string => {
    const facts = code.get(file);
    if (!facts || depth > 6 || facts.gives.has(name)) return file;
    for (const p of facts.passes) {
      const was = p.names === null ? name : p.names.get(name);
      if (was === undefined) continue;
      const next = find(file, p.from);
      if (!next) continue;
      const from = source(next, was, depth + 1);
      if (p.names !== null || code.get(from)?.gives.has(was)) return from;
    }
    return file;
  };
  const joints = new Set<string>();
  const routers = new Map<string, Set<string>>();
  for (const [file, facts] of code) {
    if (IS_TEST.test(file)) continue;
    const came = new Map<string, string>();
    for (const t of facts.takes) {
      const to = find(file, t.from);
      if (!to) {
        const pkg = packageOf(t.from);
        if (pkg) put(outside, file, pkg);
        continue;
      }
      if (t.names === null) put(back, to, file);
      else {
        for (const n of t.names) {
          const from = source(to, n);
          came.set(n, from);
          put(back, from, file);
          if (from !== to) put(through, to, file);
        }
      }
    }
    for (const p of facts.passes) {
      const to = find(file, p.from);
      if (to) put(facts.onlyPasses ? through : back, to, file);
    }
    const answers = facts.answers.flatMap(([key, name]): [string, string][] => {
      const from = came.get(name);
      return from && from !== file && code.get(from)?.router ? [[key, from]] : [];
    });
    if (answers.length >= 2) joints.add(file);
    for (const [key, from] of answers) put(routers, key, from);
  }
  // Typed calls: "links.list" leans on whatever answers "links".
  if (routers.size)
    for (const [file, facts] of code) {
      if (IS_TEST.test(file)) continue;
      for (const ask of facts.asks) for (const key of ask.split(".")) for (const to of routers.get(key) ?? []) put(back, to, file);
    }
  // Addresses: "/api/links/*" leans on the route that answers it.
  const byFirst = Map.groupBy(
    routes.filter((r) => r.kind === "api").map((r) => ({ r, bits: r.address.split("/").slice(1) })),
    (x) => x.bits[1] ?? "",
  );
  const loose = [...byFirst].filter(([k]) => k.startsWith("[")).flatMap(([, v]) => v);
  const answersTo = (address: string): string | null => {
    const bits = address.split("/").slice(1);
    const fits = [...(byFirst.get(bits[1] ?? "") ?? []), ...loose].filter(({ bits: b }) => {
      const open = b.findIndex((s) => s.startsWith("[...") || s.startsWith("[[..."));
      if (open >= 0 ? bits.length < open : bits.length !== b.length) return false;
      return b.slice(0, open >= 0 ? open : undefined).every((s, i) => s === bits[i] || s.startsWith("[") || bits[i] === "*");
    });
    const exact = (b: string[]) => b.filter((s, i) => s === bits[i]).length;
    return fits.sort((a, b) => exact(b.bits) - exact(a.bits))[0]?.r.file ?? null;
  };
  for (const [file, facts] of code) {
    if (IS_TEST.test(file)) continue;
    for (const c of facts.calls) {
      const to = answersTo(c);
      if (to) put(back, to, file);
    }
  }
  // What wraps a page is part of it: its layouts, and pages/_app.
  const wraps = Map.groupBy(
    files.filter((f) => IS_CODE.test(f) && WRAPS.test((f.split("/").pop() ?? "").replace(/\.[a-z]+$/, ""))),
    dirOf,
  );
  for (const r of routes) {
    if (r.kind !== "page") continue;
    for (let d = dirOf(r.file); ; d = dirOf(d)) {
      for (const w of wraps.get(d) ?? []) put(back, w, r.file);
      if (!d || d === r.app || d === `${r.app}/src`) break;
    }
    for (const src of ["pages", "src/pages"]) {
      const at = `${r.app ? `${r.app}/` : ""}${src}/`;
      if (r.file.startsWith(at)) for (const e of ["tsx", "ts", "jsx", "js"]) if (code.has(`${at}_app.${e}`)) put(back, `${at}_app.${e}`, r.file);
    }
  }
  return { back, through, outside, joints };
};

// Everything that leans on a file, nearest first, with how many steps away it is.
export const leaningOn = (links: Links, file: string): Map<string, number> => {
  const far = new Map<string, number>([[file, 0]]);
  // A change to a file that only passes others on is felt by all who go through it.
  let edge = [file, ...(links.through.get(file) ?? [])];
  for (const f of edge) if (!far.has(f)) far.set(f, 1);
  for (let n = 1; edge.length; n++) {
    const next: string[] = [];
    for (const f of edge) {
      if (links.joints.has(f) && f !== file) continue;
      for (const b of links.back.get(f) ?? []) {
        if (far.has(b)) continue;
        far.set(b, n);
        next.push(b);
      }
    }
    edge = next;
  }
  return far;
};
