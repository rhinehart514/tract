// The whole product as one thing to look at: what it's made of (../core/picture.ts), what's known about each
// piece (../core/picturefacts.ts), and the coding agents seen on this computer with the part each says it's
// on. Read for a person's screen and an agent's look alike; nothing here can be written (docs/adr/0067).

import { addDays } from "../core/dates.ts";
import { isCaptain } from "../core/captain.ts";
import { place } from "../core/placing.ts";
import { homeOf, isOurs, pieceOf, type Piece } from "../core/picture.ts";
import { sentenceOf, STATE_WORDS, stateOf, type Counted, type Facts, type Whole } from "../core/picturefacts.ts";
import { shapeOf, type Shape } from "../core/shape.ts";
import { partsNamed, wordsIn } from "../core/productparts.ts";
import { addressOf } from "../protocol/client.ts";
import type { Can, State } from "../protocol/types.ts";
import type { Session } from "../signal/sessions.ts";
import type { Copy } from "../truth/copies.ts";
import type { Read } from "../truth/picture.ts";
import { quiet } from "../canvas/requests.ts";
import { canDo } from "./acts.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { sessionsIn, whoIsOn, type OnIt } from "./onpart.ts";
import { paymentMark, paymentsRead } from "./receiptsread.ts";
import { fixed } from "./runs.ts";
import { shownAs } from "./showas.ts";
import { allows, pathOfPage } from "./said.ts";

// Long enough for git on most projects, and short enough that nobody waits on one where it isn't.
const PATIENCE = 350;
const soon = <T>(p: Promise<T>, other: T): Promise<{ v: T; late: boolean }> =>
  new Promise((done, fail) => {
    const t = setTimeout(() => done({ v: other, late: true }), PATIENCE);
    p.then((v) => done({ v, late: false }), fail).finally(() => clearTimeout(t));
  });

// "/events/*" and "/events/spring-sale" are both the page "/events/[slug]".
const SAFE = /[.*+?^${}()|\\]/g;
const routesOf = (read: Read): { is: RegExp; key: string; length: number }[] =>
  read.map.routes.flatMap((r) => {
    const key = r.kind === "page" ? read.map.partOf.get(r.file) : undefined;
    const at = key ? pieceOf(read.picture.pieces, key)?.key : undefined;
    if (!at) return [];
    const is = r.address.split("/").map((s) => (/^\[\[?\.\.\./.test(s) ? ".*" : s.startsWith("[") ? "[^/]+" : s.replace(SAFE, "\\$&"))).join("/");
    return [{ is: new RegExp(`^${is}/?$`), key: at, length: r.address.replace(/\[.*?\]/g, "").length }];
  }).sort((a, b) => b.length - a.length);
const pageFor = (routes: ReturnType<typeof routesOf>, about: string): string | null => {
  const path = about.split("?")[0]?.replace(/^https?:\/\/[^/]+/, "") || "/";
  const tries = path.endsWith("/*") ? [path.replace("*", "x"), path.slice(0, -2) || "/"] : [path];
  for (const t of tries) for (const r of routes) if (r.is.test(t)) return r.key;
  return null;
};

const VISITS = /\b(visits?|visitors?|page\s?views?|sessions?)\b/i;
const ERRORS = /\b(errors?|exceptions?|crashes)\b/i;
// A job by its name, and how it ended. How many are open now isn't a number to add up over days.
const JOBS = /\b(jobs?|runs?)\b.*\b(finished|done|completed|failed|handed|checked|approved)\b|\b(finished|completed|failed|approved)\b.*\b(jobs?|runs?)\b/i;
const DAYS = 7;
type Numbers = { jobs: Counted[]; visits: Map<string, Counted>; errors: Map<string, Counted>; counts: Map<string, Counted[]>; read: { visits: boolean; errors: boolean } };
const numbersOf = async (c: Ctx, read: Read): Promise<Numbers> => {
  const routes = routesOf(read);
  const out: Numbers = { jobs: [], visits: new Map(), errors: new Map(), counts: new Map(), read: { visits: false, errors: false } };
  const h = await c.happened().catch(() => null);
  const today = h?.today ?? c.today ?? "";
  const put = (key: string, n: Counted, search: boolean) => {
    // How often Google showed a page isn't how often anybody was on it.
    const into = !search && ERRORS.test(n.what) ? out.errors : !search && VISITS.test(n.what) ? out.visits : null;
    if (into) {
      const had = into.get(key);
      if (!had || (had.from === n.from && had.what === n.what)) into.set(key, { ...n, value: (had?.value ?? 0) + n.value });
      return;
    }
    const all = out.counts.get(key) ?? [];
    const same = all.find((x) => x.what === n.what && x.from === n.from);
    if (same) same.value += n.value;
    else all.push({ ...n });
    out.counts.set(key, all);
  };
  for (const g of h?.parts ?? []) {
    const search = g.source === "Google search";
    if (!search && VISITS.test(g.metric)) out.read.visits = true;
    if (!search && ERRORS.test(g.metric)) out.read.errors = true;
    const through = h?.coverage.find((x) => x.source === g.source && x.metric === g.metric)?.through ?? today;
    for (const p of g.parts) {
      const key = pageFor(routes, p.about);
      if (key) put(key, { value: Math.round(p.now * DAYS), what: search && g.metric === "views" ? "times shown in Google" : search ? `${g.metric} from Google` : g.metric, from: g.source, through, days: DAYS }, search);
    }
  }
  // Numbers somebody filed, said with whose they are.
  {
    const since = addDays(today, -DAYS * 2);
    const jobs = new Map<string, { what: string; from: string; days: Map<string, number> }>();
    const rows = new Map<string, { key: string; what: string; from: string; days: Map<string, number> }>();
    for (const k of [...(await c.said.list(c.product, { is: ["saw"], numbers: true }))].reverse()) {
      if (k.s.is !== "saw") continue;
      for (const n of k.s.numbers ?? []) {
        const what = n.metric.split("/").at(-1)?.replace(/[-_]/g, " ") ?? n.metric;
        if (JOBS.test(what) && !n.about && n.day >= since) {
          const from = k.s.from === k.by.name ? k.by.name : `${k.s.from}, filed by ${k.by.name}`;
          const row = jobs.get(`${what}\n${from}`) ?? { what, from, days: new Map() };
          row.days.set(n.day, n.value);
          jobs.set(`${what}\n${from}`, row);
          continue;
        }
        const kind = ERRORS.test(what) ? "errors" : VISITS.test(what) ? "visits" : null;
        if (!kind || n.day < since || (h?.parts ?? []).some((g) => g.source !== "Google search" && (kind === "errors" ? ERRORS : VISITS).test(g.metric))) continue;
        out.read[kind] = true;
        const key = n.about ? pageFor(routes, pathOfPage(n.about) ?? "") : null;
        if (!key) continue;
        const id = `${key}\n${what}\n${n.about ?? ""}`;
        const row = rows.get(id) ?? { key, what, from: k.s.from === k.by.name ? k.by.name : `${k.s.from}, filed by ${k.by.name}`, days: new Map() };
        row.days.set(n.day, n.value);
        rows.set(id, row);
      }
    }
    const lately = (d: Map<string, number>) => [...d].sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, DAYS);
    for (const r of jobs.values()) out.jobs.push(((days) => ({ value: days.reduce((n, [, v]) => n + v, 0), what: r.what, from: r.from, through: days[0]?.[0] ?? "", days: days.length }))(lately(r.days)));
    for (const r of rows.values()) {
      const days = lately(r.days);
      put(r.key, { value: days.reduce((n, [, v]) => n + v, 0), what: r.what, from: r.from, through: days[0]?.[0] ?? "", days: days.length }, false);
    }
  }
  return out;
};

const factsOf = async (c: Ctx, read: Read, repo: string): Promise<{ facts: Record<string, Facts>; whole: Whole }> => {
  const [copies, ship, numbers, came] = await Promise.all([
    soon<Copy[] | null>(c.gtm.copies(repo).catch(() => []), null),
    soon(c.gtm.shipping(repo), { merges: [], checks: { is: "unknown" }, live: null, after: null, github: "asking" }),
    numbersOf(c, read),
    allows(c.from.people, c.product) ? c.gtm.outcomes.list(c.product) : Promise.resolve([]),
  ]);
  const { pieces } = read.picture;
  const homes = new Map<string, string | null>();
  const home = (f: string): string | null => {
    const had = homes.get(f);
    if (had !== undefined) return had;
    const k = homeOf(read.map, pieces, f);
    homes.set(f, k);
    return k;
  };
  const facts: Record<string, Facts> = Object.fromEntries(pieces.map((p) => [p.key, { live: null }]));
  const shared = new Set<string>();
  for (const copy of copies.v ?? []) {
    const by = Map.groupBy(copy.files.filter((f) => !f.endsWith(".tract")), home);
    for (const f of by.get(null) ?? []) if (/\.(tsx?|jsx?|mjs|css|prisma|sql|vue|svelte|py|rb|go|rs|php)$/.test(f)) shared.add(f);
    for (const [key, files] of by) {
      const f = key ? facts[key] : undefined;
      if (!f) continue;
      const here = (f.here ??= { files: [], on: [], at: 0 });
      here.files = [...new Set([...here.files, ...files])].slice(0, 20);
      here.on.push({ branch: copy.branch, main: copy.main, files: files.length, at: copy.at });
      here.at = Math.max(here.at, copy.at);
    }
  }
  const after = ship.v.after ? new Set(ship.v.after) : null;
  for (const m of ship.v.merges) for (const f of m.files) {
    const key = home(f);
    const at = key ? facts[key] : undefined;
    if (!at || at.merged) continue;
    at.merged = { at: m.at, says: m.says, sha: m.sha };
    at.live = after ? !after.has(m.sha) : null;
  }
  for (const p of pieces) {
    const f = facts[p.key];
    if (!f) continue;
    // Merged longer ago than was read, so before whatever is live now.
    if (!f.merged && ship.v.live && ship.v.merges.length && !f.here) f.live = true;
    const [v, e, n] = [numbers.visits.get(p.key), numbers.errors.get(p.key), numbers.counts.get(p.key)];
    if (v) f.visits = v;
    if (e) f.errors = e;
    if (n) f.counts = n;
  }
  const since = addDays(c.today ?? new Date().toISOString().slice(0, 10), -29);
  const money = came.filter((o) => o.currency && o.observedAt.slice(0, 10) >= since);
  const totals = new Map<string, number>();
  for (const o of money) totals.set(o.currency ?? "", (totals.get(o.currency ?? "") ?? 0) + o.value);
  const read30 = allows(c.from.people, c.product) ? (await paymentsRead(c, new Set(came.flatMap((o) => (o.sourceRef ? [paymentMark(o.sourceRef, o.source)] : []))))).open.filter((p) => p.state === "paid" && (p.day ?? p.read) >= since) : [];
  const toldSums = new Map<string, number>();
  for (const p of read30) toldSums.set(p.currency.toUpperCase(), (toldSums.get(p.currency.toUpperCase()) ?? 0) + p.amount);
  const ch = ship.v.checks;
  return {
    facts,
    whole: {
      checks: "failed" in ch ? { is: ch.is, failed: ch.failed, url: ch.url, at: ch.at } : { is: ch.is, failed: [], url: "", at: "" },
      live: ship.v.live ? { at: ship.v.live.at, url: ship.v.live.url } : null,
      github: ship.v.github, shared: [...shared].slice(0, 50),
      visits: numbers.read.visits, errors: numbers.read.errors, jobs: numbers.jobs,
      paid: money.length ? { count: money.length, totals: [...totals], last: money.map((o) => o.observedAt).sort().at(-1) ?? "" } : null,
      told: read30.length ? { count: read30.length, totals: [...toldSums], from: [...new Set(read30.map((p) => p.from))].slice(0, 2).join(" and ") } : null,
      reading: copies.late,
    },
  };
};

const nameOf = async (c: Ctx) => (await c.gtm.truth.list()).find((p) => p.id === c.product)?.name ?? c.product;

// One part of it, at an address of its own.
const pieceThing = (c: Ctx, read: Read, p: Piece, f: Facts | undefined): Draft => {
  const s = stateOf(f);
  const named = (keys: readonly string[]) => keys.flatMap((k) => pieceOf(read.picture.pieces, k)?.name ?? []).join(", ");
  const up = read.picture.pieces.filter((x) => x.on.includes(p.key));
  return {
    at: addressOf(c.product, "picture", p.key), kind: "picture", name: p.name,
    says: `${STATE_WORDS[s].one}.${p.on.length ? ` It leans on ${named(p.on)}.` : ""}${up.length ? ` ${named(up.map((x) => x.key))} ${up.length === 1 ? "leans" : "lean"} on it.` : ""}`,
    state: { id: s, label: STATE_WORDS[s].one, tone: s === "failing" ? "bad" : s === "live" ? "good" : s === "unknown" ? "quiet" : "wait" },
    links: [...p.on, ...up.map((x) => x.key)].map((k) => ({ as: p.on.includes(k) ? "leans on" : "holds up", to: addressOf(c.product, "picture", k), name: pieceOf(read.picture.pieces, k)?.name ?? k })),
    more: p.code, data: { piece: p, facts: f ?? null },
  };
};

export const PICTURE: Kind = {
  id: "picture", one: "The whole product", many: "The whole product", asked: true,
  says: "Everything a product is made of, read from its code: its pages, what makes them work, what it keeps, and the services outside it, with what's changed, merged, live and counted on each. What nobody could read says so.",
  async list(c) {
    const repo = await c.gtm.truth.repoOf(c.product).catch(() => null);
    const read = repo ? await c.gtm.pictures.read(c.product) : null;
    const name = await nameOf(c);
    const at = addressOf(c.product, "picture", "whole");
    if (!repo || !read) return [{ at, kind: "picture", name, says: `There’s no code for ${name} here to read.`, data: { sort: "none", note: repo ? "Its folder isn’t kept in git, so Cofork can’t read what it’s made of." : "Its folder isn’t where it was.", pieces: [], facts: {}, whole: null, files: 0 } }];
    // Nothing could be read, so nothing is said about what's live or waiting to be.
    if (!read.picture.pieces.length) return [{ at, kind: "picture", name, says: `There’s no code for ${name} here to read.`, data: { sort: "none", note: "", pieces: [], facts: {}, whole: null, files: read.picture.files } }];
    const [{ facts, whole }, chose] = await Promise.all([factsOf(c, read, repo), shownAs(c.gtm, c.product)]);
    const pick = shapeOf(read.picture.pieces, { visits: whole.visits, jobs: whole.jobs.length > 0 });
    const shape: Shape = { is: chose ?? pick.is, pick: pick.is, why: pick.why, yours: chose !== null };
    return [{ at, kind: "picture", name, says: sentenceOf(name, read.picture.pieces, facts, whole), data: { sort: read.picture.sort, note: read.picture.note, files: read.picture.files, pieces: read.picture.pieces, facts, whole, shape } }];
  },
  async get(c, id) {
    if (id === "whole") return (await PICTURE.list(c))[0] ?? null;
    const repo = await c.gtm.truth.repoOf(c.product).catch(() => null);
    const read = repo ? await c.gtm.pictures.read(c.product) : null;
    const p = read?.picture.pieces.find((x) => x.key === id);
    if (!repo || !read || !p) return null;
    return pieceThing(c, read, p, (await factsOf(c, read, repo)).facts[p.key]);
  },
};

// ---- coding agents

const DOING: Record<Session["doing"] | "unseen", State> = {
  running: { id: "running", label: "Running", tone: "good" },
  waiting: { id: "waiting", label: "Waiting for you", tone: "wait" },
  idle: { id: "idle", label: "Idle", tone: "quiet" },
  unseen: { id: "unseen", label: "Can’t see if it’s running", tone: "quiet" },
};
// Cofork's best guesses at where an agent is, for a person to pick from. Never shown as where it is.
const guessesFor = (read: Read, title: string, files: readonly string[]): { key: string; name: string }[] => {
  const keys = [
    ...partsNamed(wordsIn(title), read.map.words).map((p) => p.key),
    ...(files.length ? place(read.map, files.slice(0, 200).map((path) => ({ path }))).likely.map((l) => l.key) : []),
  ];
  const out = new Map<string, Piece>();
  for (const k of keys) {
    const p = pieceOf(read.picture.pieces, k);
    if (p && isOurs(p)) out.set(p.key, p);
  }
  return [...out.values()].slice(0, 3).map((p) => ({ key: p.key, name: p.name }));
};
const guessed = new WeakMap<Read["picture"], Map<string, ReturnType<typeof guessesFor>>>();
const guesses = (read: Read, title: string, files: readonly string[]) => {
  const by = guessed.get(read.picture) ?? new Map<string, ReturnType<typeof guessesFor>>();
  guessed.set(read.picture, by);
  const id = `${title}\n${files.join("\n")}`;
  const had = by.get(id) ?? guessesFor(read, title, files);
  by.set(id, had);
  return had;
};
const under = (dir: string, at: string): boolean => at === dir || at.startsWith(`${dir}/`);

interface Coder {
  ids: string[];
  agent: string;
  app: string;
  title: string;
  doing: Session["doing"] | "unseen";
  branch: string;
  folder: string;
  since: string;
  open: string;
  work: string | null;
  can: Can[];
  dir: string;
}
const coderThing = (c: Ctx, k: Coder, on: OnIt | undefined, read: Read | null, files: string[]): Draft => {
  const where = on && (on.part !== null || on.isNew) ? on : null;
  const who = k.agent;
  return {
    at: addressOf(c.product, "coder", k.ids[0] ?? ""),
    kind: "coder",
    name: k.title || who,
    says: where ? (where.moved ? `You said ${who} is on ${where.name}.` : `${who} says it’s on ${where.name}.`) : on?.moved ? `You said ${who} is on no one part.` : on ? `${who} says it’s on no one part.` : `${who} hasn’t said which part it’s on.`,
    state: DOING[k.doing],
    by: { name: who, is: "agent" },
    can: k.can,
    data: {
      session: [...new Set([...k.ids, ...(on ? sessionsIn(on.session) : [])])].join(" ").slice(0, 600), agent: who, app: k.app, title: k.title, doing: k.doing, branch: k.branch, folder: k.folder, since: k.since, open: k.open, work: k.work,
      on: on ? { key: on.part, name: on.name, isNew: on.isNew, at: on.at, yours: on.moved !== null, said: on.moved ? (on.moved.from?.name ?? null) : on.name } : null,
      guesses: read ? guesses(read, k.title, files) : [], files: files.length,
    },
  };
};
export const CODER: Kind = {
  id: "coder", one: "Coding agent", many: "Coding agents", asked: true,
  says: "A coding agent on this computer that's on this product: whether it's running, idle or waiting, as its own tool says, and the part it says it's on. That part is its word, or the person's. Codex shows only when T3 Code runs it or it's connected here.",
  async list(c) {
    if (!allows(c.from.people, c.product)) return [];
    const repo = await c.gtm.truth.repoOf(c.product).catch(() => null);
    if (!repo) return [];
    const [seen, copies, dirs, read, requests] = await Promise.all([
      soon(c.gtm.sessions(repo), { sessions: [], read: [], silent: [] }), soon<Copy[]>(c.gtm.copies(repo).catch(() => []), []), c.gtm.folders(repo), c.gtm.pictures.read(c.product), c.gtm.requests.list(c.product),
    ]);
    // What Cofork started itself: the only ones it can stop.
    const ours = requests.filter((r) => (r.status === "running" || r.status === "paused") && !isCaptain(r.instruction)).map((r): Coder => ({
      ids: [`work:${r.id}`, ...(r.session ? [`claude:${r.session}`] : [])], agent: r.agent || "An agent", app: "Cofork", title: r.asked, doing: r.status === "paused" ? "idle" : quiet(r) ? "unseen" : "running", branch: "", folder: "", since: r.createdAt, open: "",
      work: addressOf(c.product, "work", String(r.id)), can: [...(fixed(r) ? [] : [canDo(r.status === "paused" ? "resume-run" : "pause")]), canDo("stop")], dir: "",
    }));
    // The captain's own reading has a place of its own, and is nobody at work on a part.
    const mine = new Set([...ours.flatMap((o) => o.ids), ...requests.flatMap((r) => (isCaptain(r.instruction) && r.session ? [`claude:${r.session}`] : []))]);
    const others = seen.v.sessions.filter((s) => dirs.some((d) => under(d, s.dir)) && !s.ids.some((i) => mine.has(i))).map((s): Coder => ({ ...s, folder: s.dir.split("/").pop() ?? "", work: null, can: [] }));
    const all = [...ours, ...others];
    const on = await whoIsOn(c.gtm, c.product, Date.now(), all.map((k) => k.ids.join(" ")));
    const taken = new Set<OnIt>();
    const things = all.map((k) => {
      const its = on.find((o) => !taken.has(o) && sessionsIn(o.session).some((s) => k.ids.includes(s)));
      if (its) taken.add(its);
      const files = k.dir ? (copies.v.find((x) => x.dir === k.dir)?.files ?? []) : [];
      return coderThing(c, k, its, read, files);
    });
    // Its own tool was read and doesn't have it any more, so it's finished. Nothing's said about one whose tool hasn't answered yet.
    const gone = (session: string) => {
      const tools = sessionsIn(session).map((i) => (i.startsWith("t3:") ? "T3 Code" : i.startsWith("claude:") ? "Claude Code" : i.startsWith("work:") ? "Cofork" : ""));
      return tools.length > 0 && tools.every((t) => t && (t === "Cofork" || seen.late || seen.v.read.includes(t)));
    };
    // Said something here and isn't on any list that can be read: shown, without saying it's running.
    const unseen = on.filter((o) => o.by && !taken.has(o) && !gone(o.session)).map((o) => coderThing(c, { ids: [o.session || o.by?.name || "agent"], agent: o.by?.name ?? "An agent", app: "", title: "", doing: "unseen", branch: "", folder: "", since: o.at, open: "", work: null, can: [], dir: "" }, o, read, []));
    const rank = { waiting: 0, running: 1, unseen: 2, idle: 3 } as const;
    return [...things, ...unseen].sort((a, b) => rank[(a.data as { doing: keyof typeof rank }).doing] - rank[(b.data as { doing: keyof typeof rank }).doing]);
  },
};
