// The parts of a product, read from its code: each is the pages, the behind-the-scenes routes and the
// shared code that go by one name ("Billing", "Links"). The names are the builder's own, off their folders
// and addresses. Nothing here guesses what a part is for. Pure.

import { brandOf, type BrandId } from "./brands.ts";
import { serviceOf } from "./services.ts";
import { IS_CODE, IS_TEST } from "./codefile.ts";
import { appsIn, routesIn, type Route } from "./nextroutes.ts";
import { leaningOn, linksIn, type Links, type Package, type Project } from "./codelinks.ts";

export interface ProductPart {
  // "api-key": its name in small letters and the singular. What everything else calls it by.
  key: string;
  name: string;
  // "pages" can be opened, "routes" only answer, "code" has neither, "app" is another app beside this one.
  sort: "pages" | "routes" | "code" | "app";
  pages: Route[];
  routes: Route[];
  // The folder of an app that stands beside this one. `behind` when it answers this one's pages, so its
  // own files are about the same parts.
  dir?: string;
  behind?: true;
}
export interface ProductMap {
  apps: string[];
  routes: Route[];
  parts: ProductPart[];
  // Which part each page and route is in. One that only passes calls on is in none.
  partOf: Map<string, string>;
  links: Links;
  // The outside services the code takes, and the files that take them.
  services: { name: string; brand: BrandId | null; files: string[] }[];
  // Words that stand for a part, longest first.
  words: [string[], string][];
  // Parts that are mostly a way in to others: "/groups/[id]", "/settings", "/dashboard".
  ways: Set<string>;
  // How much a word says: "link" in a product of links says little.
  says: Map<string, number>;
  files: number;
  has: ReadonlySet<string>;
}

// ---- words

const single = (w: string): string => (w.length > 4 && w.endsWith("ies") ? `${w.slice(0, -3)}y` : /(ss|us|is|news|os)$/.test(w) || w.length < 4 ? w : w.endsWith("ches") || w.endsWith("shes") || w.endsWith("xes") || w.endsWith("sses") ? w.slice(0, -2) : w.endsWith("s") ? w.slice(0, -1) : w);
// The same few thousand folder and file names come round on every read.
const split = new Map<string, string[]>();
export const wordsIn = (s: string): string[] => {
  const hit = split.get(s);
  if (hit) return hit;
  if (split.size > 60_000) split.clear();
  const words = splitUp(s);
  split.set(s, words);
  return words;
};
const splitUp = (s: string): string[] =>
  s
    .replace(/[[\]().@]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => single(w.toLowerCase()));

const set = (s: string): Set<string> => new Set(s.split(/\s+/));
// Ways in and ways a call is carried: never a part by themselves when something follows.
const CARRIES = set("api trpc orpc rpc rest graphql cron job queue worker internal public private misc app dashboard callback webhook hook ee edge workflow ext external v home old legacy web site embed client function en lang locale");
// Who it belongs to, before what it is: "/project/[id]/traces".
const HOLDS = set("workspace team project org organization organisation tenant account user company environment env space store");
// Things done to a part, not parts.
const DOES = set("new edit create update delete remove add view list count export search all archive duplicate preview detail info index verify status check bulk upload download process start complete success error send test reset transfer resend invite accept decline cancel sync batch id slug by random exist validate");
const ACCOUNT = set("setting account profile preference general security password appearance user me personal");
const SIGN_IN = ["login", "log in", "signin", "sign in", "signup", "sign up", "register", "forgot password", "forgot", "reset password", "verify email", "auth", "authentication", "saml", "sso", "logout", "sign out", "signout", "2fa", "two factor", "otp", "magic link", "passkey", "nextauth", "next auth", "verify request", "authenticate"];
const PAYS = ["billing", "payment", "subscription", "upgrade", "plan", "select plan", "invoice"];
const SMALL_PRINT = ["privacy", "privacy policy", "term", "term of service", "term of use", "imprint", "cookie", "cookie policy", "legal", "license", "licence", "dpa", "impressum"];
const SAME = new Map<string, string>([...SIGN_IN.map((w): [string, string] => [w, "sign in"]), ...PAYS.map((w): [string, string] => [w, "billing"]), ...SMALL_PRINT.map((w): [string, string] => [w, "legal"]), ...[...ACCOUNT].map((w): [string, string] => [w, "setting"])]);
const NAMES = new Map([["sign-in", "Sign in"], ["billing", "Billing"], ["legal", "Legal pages"], ["setting", "Settings"], ["home", "Home"], ["api", "API"]]);

// Folders that say what kind of code it is, not what it's for.
const KINDS = set("ui util utility utils helper hook component lib library common core shared type typing config configuration constant icon layout modal dialog form table input button chart graph style provider context store state server client action service repository repo schema model db database prisma drizzle query mutation api route router page view test script asset locale i18n middleware sidebar nav navigation header footer error data misc base primitive dto public private zod swr job src app package feature module section block element widget generated dist build doc storybook tooling tsconfig eslint typescript tailwind prettier logger logging log cache redis queue worker cron env text font image img video web site www main index screen container wrapper menu dropdown select card list item row panel drawer sheet popover tooltip tab toast ee enterprise internal external trpc http fetch function content handler controller processor class interface enum mock fixture seed migration sdk next react node global default new old legacy template_ i18 lang language translation theme color date time number string array object validation validator parser format formatter storage file");

// Answers a machine asks for, and ways a page says no: there, and nobody's part.
const MACHINE = set("health healthz ping ready well-known og og-image opengraph robot-txt sitemap-xml schema-json manifest notfound not-found banned disabled expired restricted unauthorized error locale edit");
// Words code is full of: a page can be called one, and code without a page can't.
const PLUMBING = set("health healthz ping ready lambda well-known llm-txt llms-full-txt llm-full-txt og og-image opengraph robot-txt sitemap-xml schema-json manifest notfound not-found banned disabled expired restricted unauthorized error locale component value edit resolve item watch debug fns unstable shared limit limits loop policy adapter timeline v2 v3 v4 lib core config test e2e playground-internal feature-flag feature-enablement-request query-ast normalized-io fn type schema handler queue run step token event-type-internal storage house-keeping update script send process retry cleanup stream usage singular plain");

const keyOf = (words: readonly string[]): string => (SAME.get(words.join(" ")) ?? words.join(" ")).replace(/ /g, "-");
const nameOf = (key: string, as: string): string => NAMES.get(key) ?? as.replace(/[[\]().]+/g, "").replace(/([a-z])([A-Z])/g, "$1 $2").split(/[\s_-]+/).filter(Boolean).map((w, i) => (i ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");

// ---- from an address to a part

interface Step {
  as: string;
  words: string[];
  key: string;
}
// The folders of a route that could name it. "(ee)", "[slug]" and "app.example.com" are about who and where.
const stepsOf = (r: Route): Step[] =>
  r.path
    .filter((s) => !/^[([@]/.test(s) && !/\.(com|co|io|dev|app|ai|sh|so|org|net)$/.test(s) && !/^v\d/.test(s))
    .filter((s) => !/%[0-9A-F]{2}/i.test(s))
    .map((s) => ({ as: s.replace(/\.(xml|txt|json)$/, ""), words: wordsIn(s) }))
    .filter((s) => s.words.length > 0)
    .map((s) => ({ ...s, key: keyOf(s.words) }));
const isOne = (s: Step, of: Set<string>): boolean => s.words.length === 1 && of.has(s.words[0] ?? "");
const isSetting = (s: Step): boolean => s.key === "setting";

// What an address is named by when nothing in it is: "/[workspaceSlug]/[...boardSlug]" is a board.
const fromHole = (r: Route): string[] => {
  const last = r.path.filter((s) => s.startsWith("[")).pop();
  return last ? wordsIn(last).filter((w) => !["id", "slug", "key", "name", "code", "token", "path", "route", "all", "param", "or"].includes(w)) : [];
};

// ---- the map

const MANY = 4;
const BEHIND = /^apps\/[^/]*(api|server|backend|worker|workflow|job)[^/]*$/;

const partsOf = (routes: readonly Route[], files: readonly string[], packages: readonly Package[], apps: readonly string[], inScope: (f: string) => boolean) => {
  // A page with many kinds of page under it is a way in to them: each of those is a part.
  const below = new Map<string, Set<string>>();
  for (const r of routes) {
    if (r.kind !== "page") continue;
    const steps = stepsOf(r);
    for (let i = 0; i + 1 < steps.length; i++) {
      const next = steps[i + 1];
      if (next && !isOne(next, DOES) && !isSetting(next)) {
        const at = `${r.app}|${steps.slice(0, i + 1).map((s) => s.key).join("/")}`;
        below.set(at, (below.get(at) ?? new Set()).add(next.key));
      }
    }
  }
  // So is one that holds most of the app: every page of a bill-splitter is under "/groups/[id]".
  const kept = new Map<string, number>();
  for (const r of routes) if (r.kind === "page") for (const at of stepsOf(r).map((_, i, all) => `${r.app}|${all.slice(0, i + 1).map((s) => s.key).join("/")}`)) kept.set(at, (kept.get(at) ?? 0) + 1);
  const pagesOf = new Map<string, number>();
  for (const r of routes) if (r.kind === "page") pagesOf.set(r.app, (pagesOf.get(r.app) ?? 0) + 1);
  const isWay = (app: string, steps: readonly Step[]): boolean => {
    const at = `${app}|${steps.map((s) => s.key).join("/")}`;
    const kinds = below.get(at)?.size ?? 0;
    return kinds >= MANY || (kinds >= 2 && (kept.get(at) ?? 0) >= (pagesOf.get(app) ?? 0) * 0.4);
  };
  const ways = new Set(["setting", "dashboard"]);
  for (const r of routes) {
    const steps = stepsOf(r);
    if (r.kind === "page") steps.forEach((s, i) => (i + 1 < steps.length && isWay(r.app, steps.slice(0, i + 1)) && (kept.get(`${r.app}|${steps.slice(0, i + 1).map((x) => x.key).join("/")}`) ?? 0) >= (pagesOf.get(r.app) ?? 0) * 0.4 ? ways.add(s.key) : null));
  }
  const named = new Map<string, string>();
  const partOf = new Map<string, string>();
  const give = (r: Route, s: { key: string; as: string }) => {
    partOf.set(r.file, s.key);
    if (!named.has(s.key)) named.set(s.key, nameOf(s.key, s.as));
  };
  const walk = (r: Route, pageKeys: Set<string> | null): { key: string; as: string } | null => {
    const steps = stepsOf(r);
    let i = 0;
    while (i + 1 < steps.length && isOne(steps[i] as Step, CARRIES)) i++;
    for (; i < steps.length; i++) {
      const s = steps[i] as Step;
      const rest = steps.slice(i + 1).filter((x) => !isOne(x, DOES));
      const next = rest[0];
      // An admin area is one place, whatever it has in it.
      if (s.key === "admin" || !next) return s;
      const way = isOne(s, HOLDS) || isOne(s, CARRIES) || isSetting(s) || s.key === "api" || isWay(r.app, steps.slice(0, i + 1));
      if (!way && !(pageKeys?.has(next.key) && (pageKeys.has(s.key) ? [...below].some(([k, v]) => k.endsWith(`/${s.key}`) && v.size >= MANY) : false))) return s;
      if (steps[i + 1] !== next) return isSetting(s) || isOne(s, HOLDS) ? next : s;
    }
    return null;
  };
  const pages = routes.filter((r) => r.kind === "page");
  const late: Route[] = [];
  for (const r of pages) {
    const s = walk(r, null);
    if (s && MACHINE.has(s.key)) continue;
    if (s && !/^(app|home|index|site|web|en)$/.test(s.key)) give(r, s);
    else late.push(r);
  }
  for (const r of late) {
    const hole = fromHole(r);
    const fits = [...named.keys()].find((k) => hole.length > 0 && k === keyOf(hole));
    give(r, fits ? { key: fits, as: fits } : hole.length && r.address.includes("[") ? { key: keyOf(hole), as: hole.join("-") } : { key: "home", as: "Home" });
  }
  const pageKeys = new Set(named.keys());
  for (const r of routes) {
    if (r.kind !== "api") continue;
    const steps = stepsOf(r);
    // "/api/trpc/[trpc]" and "/api/v1/[...route]" carry every call there is: they're nobody's part.
    const carried = steps.every((s) => isOne(s, CARRIES));
    const s = carried ? steps.find((x) => pageKeys.has(x.key)) : walk(r, pageKeys);
    if (s && !PLUMBING.has(s.key)) give(r, s);
  }
  // One route with a name nothing else has ("/api/get-favicon") isn't something anybody would call a
  // part. It goes with the part its name holds, or with none.
  const holding = new Map<string, number>();
  for (const f of files) if (IS_CODE.test(f) && !IS_TEST.test(f)) for (const k of new Set(f.split("/").map((b) => keyOf(wordsIn(b.replace(/\.[a-z]+$/, "")))))) holding.set(k, (holding.get(k) ?? 0) + 1);
  for (const key of [...named.keys()]) {
    if (pageKeys.has(key)) continue;
    const its = [...partOf].filter(([, k]) => k === key).map(([f]) => f);
    if (its.length > 1 || (holding.get(key) ?? 0) > 2) continue;
    named.delete(key);
    const bits = key.split("-");
    const into = [...named.keys()].filter((k) => k.split("-").every((b) => bits.includes(b))).sort((a, b) => b.length - a.length)[0];
    for (const f of its) if (into) partOf.set(f, into); else partOf.delete(f);
  }
  // Shared code with a name of its own and no page: an editor, a design system nobody would call one.
  const folders = new Map<string, { places: Set<string>; files: number; as: string; feature: boolean }>();
  for (const f of files) {
    if (!IS_CODE.test(f) || IS_TEST.test(f) || !inScope(f) || partOf.has(f)) continue;
    const bits = f.split("/").slice(0, -1);
    bits.forEach((b, i) => {
      const words = wordsIn(b).filter((w) => w !== "id" && w !== "slug");
      if (!words.length || /^[([@_]|\./.test(b) || words.every((w) => KINDS.has(w) || CARRIES.has(w) || HOLDS.has(w) || DOES.has(w))) return;
      const key = keyOf(words);
      if (named.has(key) || apps.includes(bits.slice(0, i + 1).join("/"))) return;
      const e = folders.get(key) ?? { places: new Set(), files: 0, as: b, feature: false };
      e.places.add(bits.slice(0, i).join("/"));
      e.files++;
      if (/^(features?|modules?|packages)$/.test(bits[i - 1] ?? "")) e.feature = true;
      folders.set(key, e);
    });
  }
  // "monitor-tag" is part of Monitors, unless it's a package somebody made of it.
  const within = (key: string): boolean => [...named.keys()].some((k) => k.split("-").every((b) => key.split("-").includes(b)));
  const code = [...folders].filter(([key, e]) => !PLUMBING.has(key) && e.files >= 6 && (e.feature || (e.places.size >= 2 && !within(key))));
  for (const [key, e] of code) named.set(key, nameOf(key, e.as));
  // "view" and "viewer", "eval" and "evaluation": one thing said two ways. The one with pages keeps its name.
  const weight = (k: string): number => (pageKeys.has(k) ? 1e6 : 0) + [...partOf.values()].filter((v) => v === k).length * 1e3 + (folders.get(k)?.files ?? 0);
  const into = new Map<string, string>();
  for (const a of [...named.keys()].sort((x, y) => x.length - y.length))
    for (const b of named.keys()) {
      if (a === b || a.length < 4 || a.includes("-") || !b.startsWith(a) || !/^(er|or|ing|ion|ation|ator|uation|uator|ment)$/.test(b.slice(a.length)) || into.has(a) || into.has(b) || (pageKeys.has(a) && pageKeys.has(b))) continue;
      const [keep, drop] = weight(a) >= weight(b) ? [a, b] : [b, a];
      into.set(drop, keep);
    }
  for (const [drop, keep] of into) {
    named.delete(drop);
    for (const [f, k] of partOf) if (k === drop) partOf.set(f, keep);
  }
  // Other apps in the same folder: a phone app, a browser extension.
  const beside = packages.filter((p) => /^apps\/[^/]+$/.test(p.dir) && !apps.includes(p.dir) && !/docs?|storybook|e2e/.test(p.dir)).map((p) => p.dir);
  return { named, partOf, pageKeys, code: new Set(code.map(([k]) => k)), beside, into, ways };
};

// Code with a name and no page is part of whatever page part uses it most: permissions that only links
// ask about are Links. It stays a part of its own when it's used all over, or hardly at all.
const underPages = (named: ReadonlyMap<string, string>, partOf: ReadonlyMap<string, string>, pageKeys: ReadonlySet<string>, code: ReadonlySet<string>, files: readonly string[], links: Links): [string, string][] => {
  const words = [...named.keys()].map((k): [string[], string] => [k.split("-"), k]).sort((a, b) => b[0].length - a[0].length);
  const home = new Map<string, string>();
  const best = new Map<string, string | null>();
  for (const f of files) {
    if (!IS_CODE.test(f) || IS_TEST.test(f)) continue;
    const at = partOf.get(f);
    if (at) home.set(f, at);
    else
      for (const b of f.split("/").reverse()) {
        const hit = best.get(b) ?? partsNamed(wordsIn(b.replace(/\.[a-z]+$/, "")), words).sort((x, y) => y.share - x.share)[0]?.key ?? null;
        best.set(b, hit);
        if (!hit) continue;
        home.set(f, hit);
        break;
      }
  }
  const users = new Map<string, Map<string, number>>();
  for (const [f, key] of home) {
    if (pageKeys.has(key)) continue;
    for (const u of links.back.get(f) ?? []) {
      const by = home.get(u);
      if (!by || by === key) continue;
      const m = users.get(key) ?? new Map<string, number>();
      m.set(by, (m.get(by) ?? 0) + 1);
      users.set(key, m);
    }
  }
  const most = (key: string, seen: string[] = []): string | null => {
    const m = [...(users.get(key) ?? [])].sort((a, b) => b[1] - a[1]);
    const all = m.reduce((n, [, c]) => n + c, 0);
    const [top] = m;
    if (!top || all < 3 || top[1] / all < 0.7 || seen.includes(top[0])) return null;
    return pageKeys.has(top[0]) ? top[0] : most(top[0], [...seen, key]);
  };
  const out: [string, string][] = [];
  for (const key of named.keys()) {
    if (pageKeys.has(key) || !(code.has(key) || partOf.size)) continue;
    const to = most(key) ?? (key === "stripe" && named.has("billing") ? "billing" : null);
    if (to && to !== "setting" && to !== "home") out.push([key, to]);
  }
  return out;
};

export const appKey = (dir: string): string => `app:${dir}`;

export const mapOf = (project: Project): ProductMap => {
  const { files, packages } = project;
  const wants = new Set(packages.filter((p) => p.deps.includes("next")).map((p) => p.dir));
  const apps = appsIn(files, (d) => wants.has(d));
  const routes = routesIn(files, apps);
  const links = linksIn(project, routes);
  // The apps, and every package they're made of.
  const byName = new Map(packages.map((p) => [p.name, p]));
  const scope = new Set(apps);
  for (const d of scope) for (const dep of packages.find((p) => p.dir === d)?.deps ?? []) if (byName.has(dep)) scope.add((byName.get(dep) as Package).dir);
  // What answers the app from beside it is made of the same parts.
  for (const p of packages) if (BEHIND.test(p.dir)) scope.add(p.dir);
  const scopes = [...scope];
  const inScope = (f: string): boolean => scopes.some((s) => s === "" || f.startsWith(`${s}/`));
  const { named, partOf, pageKeys, code, beside, into, ways } = partsOf(routes, files, packages, apps, inScope);
  for (const [drop, keep] of underPages(named, partOf, pageKeys, code, files, links)) {
    into.set(drop, keep);
    for (const [was, to] of into) if (to === drop) into.set(was, keep);
    named.delete(drop);
    for (const [f, k] of partOf) if (k === drop) partOf.set(f, keep);
  }
  const mine = Map.groupBy(routes.filter((r) => partOf.has(r.file)), (r) => partOf.get(r.file) as string);
  const parts: ProductPart[] = [...named].map(([key, name]) => {
    const rs = mine.get(key) ?? [];
    return { key, name, sort: pageKeys.has(key) ? "pages" : code.has(key) ? "code" : "routes", pages: rs.filter((r) => r.kind === "page"), routes: rs.filter((r) => r.kind === "api") };
  });
  for (const d of beside) {
    const behind = BEHIND.test(d) ? { behind: true as const } : {};
    // "apps/api" beside a page about the API is the same thing to whoever builds it.
    const same = parts.find((p) => p.key === keyOf(wordsIn(d.slice(5))));
    if (same) Object.assign(same, { dir: d, ...behind });
    else parts.push({ key: appKey(d), name: `${nameOf("", d.slice(5))} (its own app)`, sort: "app", pages: [], routes: [], dir: d, ...behind });
  }

  const also = new Map<string, string[][]>();
  for (const [w, to] of SAME) if (named.has(to.replace(/ /g, "-"))) also.set(to.replace(/ /g, "-"), [...(also.get(to.replace(/ /g, "-")) ?? []), w.split(" ")]);
  const words = [...named.keys()].flatMap((k): [string[], string][] => [[k.split("-"), k], ...(also.get(k) ?? []).map((w): [string[], string] => [w, k])]).sort((a, b) => b[0].length - a[0].length);
  for (const [drop, keep] of into) words.push([drop.split("-"), keep]);
  // "new" and "edit" are on everything: only the page itself is about them.
  for (let i = words.length - 1; i >= 0; i--) if (words[i]?.[0].length === 1 && DOES.has(words[i]?.[0][0] ?? "") && !/^(search|export|archive)$/.test(words[i]?.[0][0] ?? "")) words.splice(i, 1);
  // "wait-list" is also written waitlist.
  for (const [w, k] of [...words]) if (w.length > 1 && w.length < 4 && w.join("").length < 16) words.push([[w.join("")], k]);
  // "api" is in the middle of half the paths there are. It names a part only from that part's own page.
  for (let i = words.length - 1; i >= 0; i--) if (words[i]?.[0].length === 1 && /^(api|app|web|server|worker|process|public|home)$/.test(words[i]?.[1] ?? "")) words.splice(i, 1);
  const counted = files.filter((f) => IS_CODE.test(f) && inScope(f));
  const seen = new Map<string, number>();
  const holds = new Map<string, string[]>();
  for (const f of counted) {
    const keys = new Set<string>();
    for (const s of f.split("/")) {
      const had = holds.get(s) ?? partsNamed(wordsIn(s.replace(/\.[a-z]+$/, "")), words).map((m) => m.key);
      holds.set(s, had);
      for (const k of had) keys.add(k);
    }
    for (const k of keys) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const says = new Map([...named.keys()].map((k) => [k, Math.log((counted.length + 2) / ((seen.get(k) ?? 0) + 1)) / Math.log(counted.length + 2)]));

  const services = new Map<string, Set<string>>();
  for (const [file, pkgs] of links.outside)
    for (const p of pkgs) {
      const name = serviceOf(p);
      if (name) services.set(name, (services.get(name) ?? new Set()).add(file));
    }
  return { apps, routes, parts, partOf, links, services: [...services].map(([name, its]) => ({ name, brand: brandOf(name), files: [...its] })), words, says, files: files.length, has: new Set(files), ways };
};

// Words by the one they start with, each with its turn: the longest go first.
const starts = new WeakMap<ProductMap["words"], Map<string, number[]>>();
const startsOf = (words: ProductMap["words"]): Map<string, number[]> => {
  const hit = starts.get(words);
  if (hit) return hit;
  const by = new Map<string, number[]>();
  words.forEach(([w], i) => by.set(w[0] ?? "", [...(by.get(w[0] ?? "") ?? []), i]));
  starts.set(words, by);
  return by;
};

// The parts a name holds, and how much of it each takes up: "link-builder" is half "link".
export const partsNamed = (name: readonly string[], words: ProductMap["words"]): { key: string; share: number }[] => {
  const by = startsOf(words);
  const tries = [...new Set(name.flatMap((n) => by.get(n) ?? []))].sort((a, b) => a - b);
  const out: { key: string; share: number }[] = [];
  const taken = new Set<number>();
  for (const t of tries) {
    const [w, key] = words[t] as [string[], string];
    for (let i = 0; i + w.length <= name.length; i++) {
      if (!w.every((x, j) => name[i + j] === x && !taken.has(i + j))) continue;
      w.forEach((_, j) => taken.add(i + j));
      if (!out.some((o) => o.key === key)) out.push({ key, share: w.length / name.length });
    }
  }
  return out;
};

// The parts that may feel a change to a file, nearest first.
export const feels = (map: ProductMap, file: string): { key: string; steps: number }[] => {
  const near = new Map<string, number>();
  for (const [f, n] of leaningOn(map.links, file)) {
    const key = map.partOf.get(f);
    if (key !== undefined && (near.get(key) ?? Infinity) > n) near.set(key, n);
  }
  return [...near].map(([key, steps]) => ({ key, steps })).sort((a, b) => a.steps - b.steps);
};
