// Every page and every behind-the-scenes route a Next.js project has, from the names of its files. Both
// ways Next.js lays them out (app/ and pages/), and as many apps as one folder holds. Pure.

import { IS_CODE, IS_TEST } from "./codefile.ts";

export interface Route {
  // The file that makes it. Its id.
  file: string;
  kind: "page" | "api";
  // "/links/[id]", as somebody would type it.
  address: string;
  // The folder of the app it's in: "apps/web", or "" for a project that is one app.
  app: string;
  // Its folders as they are, with what an address leaves out: "(ee)", "@modal".
  path: string[];
}

const CONFIG = /(^|\/)next\.config\.(js|mjs|cjs|ts|mts)$/;
const dirOf = (f: string): string => (f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "");
const under = (dir: string, f: string): boolean => dir === "" || f.startsWith(`${dir}/`);

// An app is a folder with a Next.js config, or one whose package.json asks for it and has pages.
export const appsIn = (files: readonly string[], wantsNext: (dir: string) => boolean = () => false): string[] => {
  const apps = new Set(files.filter((f) => CONFIG.test(f) && !IS_TEST.test(f)).map(dirOf));
  for (const f of files) {
    if (!/(^|\/)package\.json$/.test(f) || IS_TEST.test(f)) continue;
    const dir = dirOf(f);
    if (wantsNext(dir) && files.some((x) => under(dir, x) && /^(src\/)?(app|pages)\//.test(dir ? x.slice(dir.length + 1) : x))) apps.add(dir);
  }
  return [...apps].sort((a, b) => b.length - a.length);
};

const isGroup = (s: string): boolean => /^\(.*\)$/.test(s) && !/^\(\.+\)/.test(s);
const shown = (path: readonly string[]): string => `/${path.filter((s) => !isGroup(s) && !s.startsWith("@")).join("/")}`.replace(/(.)\/$/, "$1");

export const routesIn = (files: readonly string[], apps: readonly string[]): Route[] => {
  const out: Route[] = [];
  for (const file of files) {
    if (!/\.(tsx?|jsx?|mdx?)$/.test(file) || IS_TEST.test(file)) continue;
    const app = apps.find((a) => under(a, file));
    if (app === undefined) continue;
    const inner = (app ? file.slice(app.length + 1) : file).replace(/^src\//, "");
    const parts = inner.split("/");
    const base = parts.shift();
    const name = (parts.pop() ?? "").replace(/\.[a-z]+$/, "");
    if (base === "app") {
      if (name !== "page" && name !== "route") continue;
      // A folder that starts with "_" is nobody's address.
      if (parts.some((p) => p.startsWith("_"))) continue;
      out.push({ file, kind: name === "route" ? "api" : "page", address: shown(parts), app, path: parts });
    } else if (base === "pages") {
      const api = parts[0] === "api" || (parts.length === 0 && name === "api");
      if (name.startsWith("_") || (!api && (name === "404" || name === "500")) || (api && !IS_CODE.test(file)) || name.includes(".d")) continue;
      // pages/ has room for nothing but pages, so a file with no default name still makes one.
      const path = name === "index" ? parts : [...parts, name];
      out.push({ file, kind: api ? "api" : "page", address: shown(path), app, path });
    }
  }
  return out;
};

// What an App Router folder wraps around the pages below it.
export const WRAPS = /^(layout|template|loading|error|not-found|default)$/;
