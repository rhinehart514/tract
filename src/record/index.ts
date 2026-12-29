// The record context: owns record_readings and record_changes, and answers one question: what
// happened? Everything it says is worked out from the rows on each read (src/core/record.ts).

import { addDays, daysFrom, localDay } from "../core/dates.ts";
import { overheard, siteOf, type Heard } from "../core/overhear.ts";
import { firstDays, effectOf, pagesOf, best, changesTo, daysOf, partsOf, sameDaysAt, saysOf, shiftsIn, together, toldLate, touches, weeksOf, whereIn, type Answer, type Change, type Coverage, type Effect, type Happened, type Judged, type OnDay, type Pages, type Reading, type ShiftSeen } from "../core/record.ts";
import { GtmError } from "../shared/errors.ts";
import { json, num, str, type Sql } from "../shared/sql.ts";
import { changesIn, shippedAt } from "./git.ts";

// A read this old no longer says how a product is doing.
const STALE_DAYS = 4;
const LOOK_BACK = 60;

export interface NewChange {
  day: string;
  says: string;
  about?: string[] | undefined;
  source: string;
}

export interface RecordStore {
  // Keeps what's new: a number already held with the same value is not written again. How many were.
  read(readings: readonly Reading[]): Promise<number>;
  // What an agent's own tool just told it. How many numbers were new.
  hear(h: Heard): Promise<number>;
  // Something done that git doesn't know: a price, a post, an email.
  did(product: string, c: NewChange): Promise<void>;
  happened(o: { product: string; days?: number; pages?: string[] }): Promise<Happened>;
  // When the numbers that showed a break first arrived (UTC); null when they weren't read here.
  learned(product: string, of: { source: string; metric: string; day: string; days: number }): Promise<string | null>;
}

export interface RecordPorts {
  // Where a product's code is, and the sites it says are its own.
  repoOf(product: string): Promise<string>;
  sitesOf(product: string): Promise<string[]>;
  // What was said through the protocol (src/env): changes, and the numbers a person trusted. `mark`
  // moves whenever either does.
  said(product: string): Promise<{ mark: string; read: string; changes: Change[]; readings: Reading[] }>;
  today?: () => string;
}
export const NOTHING_SAID = { mark: "", read: "", changes: [], readings: [] };

const coverOf = (rs: readonly Reading[], read: string): Coverage[] => {
  const by = new Map<string, Coverage & { on: Set<string> }>();
  for (const r of rs) {
    const c = by.get(keyOf(r)) ?? { site: r.site, source: r.source, metric: r.metric, from: r.day, through: r.day, read, pages: 0, on: new Set<string>() };
    if (r.day < c.from) c.from = r.day;
    if (r.day > c.through) c.through = r.day;
    if (r.about) c.on.add(r.about);
    by.set(keyOf(r), c);
  }
  return [...by.values()].map(({ on, ...c }) => ({ ...c, pages: on.size }));
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const keyOf = (r: Pick<Reading, "site" | "source" | "metric">) => `${r.site}\x1f${r.source}\x1f${r.metric}`;

export const createRecord = (db: Sql, ports: RecordPorts): RecordStore => {
  const today = ports.today ?? (() => localDay());

  const read = async (readings: readonly Reading[]): Promise<number> => {
    const last = new Map<string, Reading>();
    for (const r of readings) {
      if (!DAY.test(r.day) || !Number.isFinite(r.value) || !r.source.trim() || !r.metric.trim() || !siteOf(r.site)) throw new GtmError("A reading needs a site, a source, a metric, a day (YYYY-MM-DD) and a number.");
      last.set([r.site, r.source, r.metric, r.about, r.day].join("\x1f"), r);
    }
    const all = [...last.values()];
    let kept = 0;
    for (let i = 0; i < all.length; i += 5000) {
      const part = JSON.stringify(all.slice(i, i + 5000));
      const rows = await db.all(
        `insert into record_readings (site, source, metric, about, day, value)
         select n.site, n.source, n.metric, n.about, n.day, n.value
         from json_to_recordset(?::json) as n(site text, source text, metric text, about text, day text, value double precision)
         left join lateral (select value from record_readings r where r.site = n.site and r.source = n.source and r.metric = n.metric and r.about = n.about and r.day = n.day order by r.id desc limit 1) h on true
         where h.value is distinct from n.value returning 1 as one`,
        part,
      );
      kept += rows.length;
    }
    return kept;
  };

  const latest = async (from: string, sites?: readonly string[]): Promise<Reading[]> =>
    (
      await db.all(
        `select distinct on (site, source, metric, about, day) site, source, metric, about, day, value from record_readings
         where day >= ? ${sites ? "and site in (select json_array_elements_text(?::json))" : "and about = ''"}
         order by site, source, metric, about, day, id desc`,
        ...(sites ? [from, JSON.stringify(sites)] : [from]),
      )
    ).map((r) => ({ site: str(r.site), source: str(r.source), metric: str(r.metric), about: str(r.about), day: str(r.day), value: num(r.value) }));

  // Every day from the first read to the last, the ones nobody read as null.
  const everyDay = (rs: readonly Reading[], since: string): OnDay[] => {
    const on = new Map(rs.filter((r) => r.day >= since).map((r) => [r.day, r.value]));
    const last = rs.at(-1)?.day ?? "";
    const out: OnDay[] = [];
    for (let d = [...on.keys()].sort()[0] ?? "9999"; d <= last; d = addDays(d, 1)) out.push({ day: d, value: on.get(d) ?? null });
    return out;
  };

  // The whole site by day. Where only pages were read, their sum stands in for it.
  const wholeOf = (rs: readonly Reading[]): Reading[] => {
    const whole = rs.filter((r) => !r.about);
    const have = new Set(whole.map((r) => r.day));
    const sums = new Map<string, Reading>();
    for (const r of rs) {
      if (!r.about || have.has(r.day)) continue;
      const s = sums.get(r.day);
      if (s) s.value += r.value;
      else sums.set(r.day, { ...r, about: "" });
    }
    return [...whole, ...sums.values()];
  };

  // The same question with nothing new since is the same answer: said again at once.
  const kept = new Map<string, { of: string; h: Happened }>();
  const happened = async (o: { product: string; days?: number; pages?: string[] }): Promise<Happened> => {
    const key = JSON.stringify([o.product, o.days ?? null, o.pages ?? null]);
    const [n, head, sites, said] = await Promise.all([
      db.one("select (select coalesce(max(id), 0) from record_readings) as r, (select coalesce(max(id), 0) from record_changes) as c"),
      ports.repoOf(o.product).then(shippedAt),
      ports.sitesOf(o.product),
      ports.said(o.product),
    ]);
    const of = JSON.stringify([n, head, sites, said.mark, today()]);
    const had = kept.get(key);
    if (had?.of === of) return had.h;
    const h = await work(o, of);
    kept.delete(key);
    kept.set(key, { of, h });
    for (const old of kept.keys()) if (kept.size > 40) kept.delete(old);
    return h;
  };

  // The rows a product's answers are worked out from: read once, then every part of it is quick.
  const loaded = new Map<string, { of: string; rows: ReturnType<typeof load> }>();
  const load = (product: string, sites: string[], since: string, from: string) =>
    Promise.all([
      sites.length ? latest(from, sites) : [],
      latest(from),
      sites.length ? db.all("select site, source, metric, min(day) as first, max(day) as last, max(seen_at) as seen, count(distinct about) filter (where about <> '') as pages from record_readings where site in (select json_array_elements_text(?::json)) group by site, source, metric", JSON.stringify(sites)) : [],
      ports.repoOf(product).then((r) => changesIn(r, since)),
      db.all("select id, day, says, about, source, substr(seen_at, 1, 10) as told from record_changes where product = ? and day >= ?", product, since),
      ports.said(product),
    ]);

  const work = async (o: { product: string; days?: number; pages?: string[] }, of: string): Promise<Happened> => {
    const now = today();
    const back = Math.min(Math.max(o.days ?? LOOK_BACK, 7), 365);
    const since = addDays(now, -back);
    const from = addDays(since, -80);
    const sites = await ports.sitesOf(o.product);
    const key = `${o.product} ${back}`;
    let had = loaded.get(key);
    if (had?.of !== of) loaded.set(key, (had = { of, rows: load(o.product, sites, since, from) }));
    // A read that failed is asked for again, not remembered.
    had.rows.catch(() => loaded.delete(key));
    const [stored, others, readSites, commits, told, said] = await had.rows;
    // Numbers a person trusted a pack to file count like any other, for the site they're about.
    const mine = said.readings.length ? [...stored, ...said.readings.filter((r) => r.day >= from)] : stored;
    const changes: Change[] = [...(commits ?? []), ...told.map((r) => ({ id: `r${str(r.id)}`, day: str(r.day), says: str(r.says), about: json<string[]>(r.about, []), source: str(r.source), told: str(r.told) })), ...said.changes.filter((c) => c.day >= since)]
      .filter((c) => !o.pages?.length || c.about.some((a) => touches(o.pages ?? [], a) || o.pages?.some((p) => touches([a], p))))
      .sort((a, b) => (a.day < b.day ? 1 : -1));

    const groups = new Map<string, Reading[]>();
    for (const r of mine) {
      const g = groups.get(keyOf(r));
      if (g) g.push(r);
      else groups.set(keyOf(r), [r]);
    }
    const elsewhere = new Map<string, Reading[]>();
    for (const r of others) {
      if (sites.includes(r.site)) continue;
      const k = keyOf(r);
      const has = elsewhere.get(k);
      if (has) has.push(r);
      else elsewhere.set(k, [r]);
    }

    const shifts: ShiftSeen[] = [];
    const lines: Happened["lines"] = [];
    const parts: Happened["parts"] = [];
    const pages: { source: string; metric: string; pages: Pages; breaks: string[] }[] = [];
    // Clicks can be too few to show the break that views do: a break in either is a break in both.
    const breaks = (source: string) => pages.filter((p) => p.source === source).flatMap((p) => p.breaks);
    for (const rs of groups.values()) {
      const first = rs[0];
      if (!first) continue;
      const p = pagesOf(rs);
      // Asked about some pages, their own line is the one that breaks or holds.
      const asked = o.pages?.length ? o.pages : null;
      const whole = asked ? daysOf(p, asked, from).flatMap((d) => (d.value === null ? [] : [{ ...first, about: "", day: d.day, value: d.value }])) : wholeOf(rs).sort((a, b) => (a.day < b.day ? -1 : 1));
      const broke = shiftsIn(whole);
      // A change is judged against days the whole site broke. These pages moving on their own is the answer, not a break.
      const site = asked ? shiftsIn(wholeOf(rs).sort((a, b) => (a.day < b.day ? -1 : 1))) : broke;
      lines.push({ source: first.source, metric: first.metric, days: everyDay(whole, since) });
      if (p.first) {
        // "Now" starts at a recent break, so what it did shows; else two weeks against the two before.
        const recent = broke.find((s) => daysFrom(s.day, p.last) < 14)?.day ?? addDays(p.last, -13);
        parts.push({ source: first.source, metric: first.metric, since: recent, parts: partsOf(p, recent, asked ?? [], since).slice(0, 60) });
      }
      if (p.first) pages.push({ source: first.source, breaks: site.map((s) => s.day), metric: first.source === "Google search" ? first.metric : `${first.metric} (${first.source})`, pages: p });
      for (const s of broke.filter((x) => x.day >= since)) {
        const beside = [...elsewhere.values()].filter((x) => x[0]?.source === s.source && x[0].metric === s.metric);
        const where = whereIn(s, p);
        const touching = where.length ? changesTo(where, changes) : changes.filter((c) => c.about.length);
        const pick = ({ id, day, says }: Change) => ({ id, day, says });
        shifts.push({
          ...s,
          elsewhere: beside.flatMap((x) => {
            const times = sameDaysAt(s, x);
            return times === null || !x[0] ? [] : [{ site: x[0].site, times }];
          }),
          where,
          near: touching.filter((c) => c.day <= s.day && daysFrom(c.day, s.day) <= 7).slice(0, 8).map(pick),
          since: touching.filter((c) => c.day > s.day).slice(0, 8).map(pick),
        });
      }
    }
    // The same break seen in clicks and in views is one break: the bigger number says it.
    const main = shifts.sort((a, b) => (a.day === b.day ? b.before + b.after - a.before - a.after : a.day < b.day ? 1 : -1)).filter((s, i, all) => !all.slice(0, i).some((x) => x.source === s.source && x.site === s.site && Math.abs(daysFrom(x.day, s.day)) <= 3));

    // Someone said it was done, on no page: listed with that for its answer. Code that touches no page isn't.
    const judged: Judged[] = changes.filter((c) => c.about.length || c.told).map((c) => ({ ...c, effects: pages.map((p): Effect => effectOf(c, p.pages, p.metric, breaks(p.source))), with: [] }));
    const has = (j: Judged, ...v: Effect["verdict"][]) => j.effects.some((e) => v.includes(e.verdict));
    const size = (j: Judged) => Math.max(...j.effects.filter((e) => e.verdict !== "too-few").map((e) => Math.abs((e.after ?? 0) - (e.before ?? 0))));
    const big = (a: Judged, b: Judged) => size(b) - size(a);
    const up = judged.filter((j) => has(j, "up", "new-pages") && !has(j, "down")).sort(big);
    // Being shown more isn't the point; someone coming is. A number other than Google's counts as itself.
    const came = (j: Judged) => j.effects.some((e) => (e.verdict === "up" || e.verdict === "new-pages") && !e.metric.startsWith("views"));
    const worked = together(up.filter(came));
    const seenMore = together(up.filter((j) => !came(j)));
    const down = judged.filter((j) => has(j, "down")).sort(big);
    const hurt = together(down);
    const waiting = together(judged.filter((j) => has(j, "too-early")).sort((a, b) => (a.day < b.day ? -1 : 1)));

    const answers = new Map<string, { answer: Answer; under?: string }>();
    for (const [answer, js] of [["waiting", waiting], ["hurt", hurt], ["seen", seenMore], ["worked", worked]] as const) for (const j of js) {
      answers.set(j.id, { answer });
      for (const w of j.with) answers.set(w.id, { answer, under: j.id });
    }
    const history = judged.map((j) => ({ id: j.id, day: j.day, says: j.says.slice(0, 160), about: j.about.slice(0, 6), because: saysOf(j).slice(0, 400), judged: has(j, "up", "down", "new-pages", "no-clear-change"), late: toldLate(j), got: best(j)?.got ?? "", ask: best(j)?.ask ?? null, moved: j.effects.flatMap((e) => (e.before === null || e.after === null || !(e.before || e.after) ? [] : [{ metric: e.metric, before: e.before, after: e.after, ...(e.over ? { over: e.over } : {}) }])), size: Math.max(0, size(j)), ...(answers.get(j.id) ?? { answer: "none" as const }) }));

    const coverage: Coverage[] = readSites.map((r) => ({ site: str(r.site), source: str(r.source), metric: str(r.metric), from: str(r.first), through: str(r.last), read: str(r.seen).slice(0, 10), pages: num(r.pages) }));
    coverage.push(...coverOf(said.readings, said.read));
    const blind: string[] = [];
    if (commits === null) blind.push("Changes aren't listed: there's no git history to read.");
    if (!sites.length) blind.push("Cofork doesn't know its website yet, so it has no numbers for it.");
    else if (!coverage.length) blind.push(`Nobody has read any numbers for ${sites.join(" or ")}. Reading Search Console by date and page is enough to start.`);
    if (coverage.length && !pages.length) blind.push(`${sites.join(" and ")} was only read as a whole, never page by page, so no single change can be judged. One Search Console read by date and page fixes that.`);
    for (const source of new Set(coverage.map((c) => c.source))) {
      const last = coverage.filter((c) => c.source === source).map((c) => c.through).sort().pop() ?? "";
      if (last && daysFrom(last, now) > STALE_DAYS) blind.push(`${source} was last read through ${last}: anything since then is unseen.`);
    }
    const answered = judged.filter((j) => has(j, "up", "down", "new-pages", "no-clear-change")).length;
    return { product: o.product, today: now, sites, shifts: main, worked, seen: seenMore, hurt, waiting, unclear: answered - up.length - down.length,
      cantTell: judged.filter((j) => has(j, "cant-tell") && !has(j, "up", "down", "new-pages", "no-clear-change")).length, changes: changes.length, judged: answered, coverage, blind, lines, parts, history, weeks: o.pages?.length ? pages.map((p) => ({ metric: p.metric, weeks: weeksOf(p.pages, o.pages ?? [], since) })) : [] };
  };

  return {
    read,
    hear: async (h) => read(overheard(h)),
    did: async (product, c) => {
      if (!DAY.test(c.day)) throw new GtmError("Say the day it happened as YYYY-MM-DD.");
      if (!c.says.trim()) throw new GtmError("Say what was done.");
      await db.run("insert into record_changes (product, day, says, about, source) values (?, ?, ?, ?, ?) on conflict (product, day, says) do nothing", product, c.day, c.says.trim(), JSON.stringify(c.about ?? []), c.source);
    },
    happened,
    learned: async (product, of) => {
      const sites = await ports.sitesOf(product);
      const r = await db.one("select min(seen_at) as at from record_readings where site in (select json_array_elements_text(?::json)) and source = ? and metric = ? and day >= ?", JSON.stringify(sites), of.source, of.metric, addDays(of.day, firstDays(of) - 1));
      return r?.at ? str(r.at) : null;
    },
  };
};
