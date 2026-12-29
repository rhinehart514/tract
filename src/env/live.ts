// What's out where anyone can open it (docs/adr/0046): a page made in a workspace, put on the person's own
// hosting after their yes, opened from outside to see that it's really there, and counted by its name.

import { createHash } from "node:crypto";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { localDay, shortDay } from "../core/dates.ts";
import { foundSays, GONE, HOST_IDS, HOSTS, linksIn, needsTract, othersIn, readyPage, type Found } from "../core/live.ts";
import { totalsLine, totalsOf } from "../core/outcomes.ts";
import type { Surface } from "../core/workspace.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { State } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import { awaitLive, offline, openLive, putLive } from "../signal/live.ts";
import type { Act, Doing } from "./acts.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import type { Live, LiveState, Turn } from "./livestore.ts";
import { addSurface, readWorkspace, surfaceOf } from "./workspaces.ts";

const hash = (s: string): string => createHash("sha256").update(s).digest("hex").slice(0, 16);
// Which version of a surface's page: a yes is over this one and no later one.
export const pageMark = (html: string): string => hash(html);
export const mayGoLive = (s: Surface): boolean => (s.shows === "made" || s.shows === "preview") && Boolean(s.html) && !s.reads?.length && !needsTract(s.html ?? "");
export const liveNameOf = (space: string, name: string): string => `${space}-${name}`.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 40).replace(/-+$/, "");

// The name it's already out by, or one made from what it's called.
export const nameFor = async (gtm: Gtm, space: string, surface: string, name: string): Promise<string> => (await gtm.live.list(space)).find((l) => l.surface === surface && l.state !== "away")?.name ?? liveNameOf(space, name);
// The hosts whose program is on this computer.
export const hostsHere = (gtm: Gtm): string[] => HOST_IDS.filter((h) => gtm.live.hosting.has(HOSTS[h].program));

const Name = z.string().regex(/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/, "3 to 50 letters, numbers and dashes").describe("Part of the address. It also rides on the page's links, so what comes back is counted").meta({ title: "Name in its address" });
const GoLive = z.strictObject({
  name: Name,
  host: z.enum(HOST_IDS).describe("Your own account there: github, cloudflare or vercel").meta({ title: "Where" }),
  page: z.string().regex(/^[0-9a-f]{16}$/).describe("Which version, as the surface's `page` says it now"),
});
const Nothing = z.strictObject({});

const STATES: Record<LiveState, State> = {
  going: { id: "going", label: "Going up", tone: "wait" },
  up: { id: "up", label: "Live", tone: "good" },
  down: { id: "down", label: "Doesn't open", tone: "bad" },
  changed: { id: "changed", label: "Something else is there", tone: "bad" },
  coming: { id: "coming", label: "Coming down", tone: "wait" },
  away: { id: "away", label: "Taken down", tone: "quiet" },
};
// What was found, as what's true of it now. Down is only said once it's been seen to be.
const DOWN = () => `Taken down ${shortDay(localDay())}.`;
const settle = (l: Live, f: Found): { state: LiveState; says: string } => {
  if (l.state === "coming")
    return f.is === "up" || f.is === "gone" ? { state: "away", says: DOWN() } : { state: "coming", says: f.is === "before" ? "It still shows the page. Hosts can take a few minutes; if it stays like this, take it down again." : `Whether it's down can't be seen yet: ${f.is === "missing" ? f.why : "something else is at that address."}` };
  if (f.is === "before") return { state: "going", says: foundSays(f, 0) };
  // One that has never been seen up may not have reached its address yet.
  if (f.is === "changed" && l.state === "going" && !l.before) return { state: "going", says: "It isn't showing at its address yet." };
  return { state: f.is === "up" ? "up" : f.is === "changed" ? "changed" : "down", says: foundSays(f, l.links.length) };
};
const others = (links: string[], name: string): string => ((o) => (o.length ? `Some of its links already carried another name (${o.slice(0, 5).join(", ")}) and keep it, so what comes back through those counts there, not here.` : ""))(othersIn(links, name));
const at = (l: Live): string => addressOf(l.space, "live", l.name);

const liveThing = async (c: Ctx, l: Live, results: string | null): Promise<Draft> => {
  const { canDo } = await import("./acts.ts");
  return {
    at: at(l), kind: "live", name: l.title, says: results ? `${results}. ${l.says}` : l.says, day: l.day, by: l.by, state: STATES[l.state],
    more: [l.url, `On your ${HOSTS[l.host].label} account. ${l.checked ? `Last opened ${l.checked.slice(0, 16).replace("T", " ")} UTC.` : ""}`.trim(), `Its links carry ref=${l.name}, so replies, signups and payments that come back with it count here.${results ? "" : " None yet."}`, ...[others(l.links, l.name)].filter(Boolean)],
    ...(l.surface ? { links: [{ as: "made in", to: l.surface, name: l.title }] } : {}),
    ...(l.url && l.state !== "away" ? { open: { label: "Open it", url: l.url } } : {}),
    can: l.state === "away" ? [] : !l.url ? [canDo("take-down")] : [canDo("check-live"), canDo("take-down")],
  };
};
const resultsBy = async (gtm: Gtm, space: string): Promise<(l: Live) => string | null> => {
  const all = await gtm.outcomes.list(space);
  return (l) => totalsLine(totalsOf(all.filter((o) => o.ref === l.name)), l.day);
};
export const LIVES: Kind = {
  id: "live", one: "Live page", many: "Live", says: "A page put where anyone can open it, whether it still opens, and what came back from it.",
  async list(c) {
    const [all, by] = await Promise.all([c.gtm.live.list(c.product), resultsBy(c.gtm, c.product)]);
    return Promise.all(all.map((l) => liveThing(c, l, by(l))));
  },
};

const surfaceFor = async (d: Doing): Promise<{ at: string; s: Surface & { html: string } }> => {
  const p = partsOfAddress(d.on ?? "");
  const x = p.kind === "surface" && p.space === d.space ? await surfaceOf(d.gtm, d.space, p.id) : null;
  if (!x) throw new GtmError(`Say which page, in \`on\`: a preview or a made surface, ${addressOf(d.space, "surface", "main.…")}.`, 404, "not_found");
  const { html } = x.s;
  if (!html) throw new GtmError("There's no page in that one. Make a preview with `html`: one page that needs nothing else.", 400, "invalid");
  if (!mayGoLive(x.s)) throw new GtmError("That page asks Cofork for things while it's open here, and nobody out there can answer it. Make a preview that stands on its own.", 400, "invalid");
  return { at: d.on ?? "", s: { ...x.s, html } };
};
const samePage = (html: string, page: string): void => {
  if (pageMark(html) !== page) throw new GtmError(`The page has changed since. The one there now is ${pageMark(html)}.`, 409, "stale");
};
const free = async (d: Doing, name: string, host: string): Promise<Live | null> => {
  const was = await d.gtm.live.read(name);
  if (was && (was.space !== d.space || was.host !== host)) throw new GtmError(`${name} is already the name of another page. Use another.`, 409, "taken");
  return was;
};
const the = async (d: Doing): Promise<Live> => {
  const p = partsOfAddress(d.on ?? "");
  const l = p.kind === "live" ? await d.gtm.live.read(p.id) : null;
  if (!l || l.space !== d.space || l.state === "away") throw new GtmError(`Say which live page, in \`on\`: ${addressOf(d.space, "live", "…")}.`, 404, "not_found");
  return l;
};
const PARTWAY = "Cofork stopped before it went up. Put it live again.";
// Opened again, and what was found kept.
const lookAgain = async (gtm: Gtm, l: Live): Promise<string> => {
  if (!l.url) return (await gtm.live.found(l, "down", PARTWAY)) ? PARTWAY : l.says;
  const f = await openLive(l.url, l, gtm.live.hosting);
  if (f.is === "missing" && f.silent && (await offline(l.host, gtm.live.hosting))) return "This computer isn't online, so it couldn't be opened.";
  const { state, says } = settle(l, f);
  await gtm.live.found(l, state, says);
  return says;
};
// The name is this one's alone until it's done, so two yeses, or a yes and a take-down, can't cross.
const turnOf = async (gtm: Gtm, l: Live): Promise<Turn> => {
  const t = await gtm.live.turn(l);
  if (t === "taken") throw new GtmError(`${l.name} is already the name of another page. Use another.`, 409, "taken");
  if (t === "busy") throw new GtmError("It's being put up or taken down just now. Try again in a few minutes.", 409, "stale");
  return t;
};

export const LIVE_ACTS: Record<string, Act> = {
  "go-live": {
    label: "Put it live",
    input: GoLive,
    where: "a preview or a made surface that stands on its own",
    ahead: false,
    reaches: true,
    then: "It goes on your own hosting, where anyone can open it. Then Cofork opens it from outside to check it's there and its links work, and keeps checking.",
    undo: "Take it down: the page is replaced with one that says it's gone.",
    shows: (i, _by, _packs, _space, on) => ((x) => `Put this page where anyone can open it, on your ${HOSTS[x.host].label} account, as “${x.name}”.\n\n${HOSTS[x.host].says}\n\nThe page: ${on ?? ""}, version ${x.page}. If it changes before you say yes, this stops.`)(GoLive.parse(i)),
    async check(i, d) {
      const x = GoLive.parse(i);
      samePage((await surfaceFor(d)).s.html, x.page);
      await free(d, x.name, x.host);
      const { program, label, get } = HOSTS[x.host];
      if (!d.gtm.live.hosting.has(program)) throw new GtmError(`${label}'s program isn't on this computer. ${get}`, 422, "not_found");
    },
    async run(i, d) {
      const x = GoLive.parse(i);
      const { at: surface, s } = await surfaceFor(d);
      samePage(s.html, x.page);
      await free(d, x.name, x.host);
      const { label } = HOSTS[x.host];
      const mark = hash(`${x.name}\0${s.html}`);
      const html = readyPage(s.html, { ref: x.name, mark, title: s.name });
      let live: Live = { space: d.space, name: x.name, host: x.host, title: s.name, url: "", surface, page: x.page, mark, before: "", whose: "", links: linksIn(html), state: "going", says: "It's on its way up.", by: d.by, day: localDay(), checked: "" };
      const turn = await turnOf(d.gtm, live);
      const { was } = turn;
      live = { ...live, url: was?.url ?? "", whose: was?.whose ?? "", before: was && was.mark !== mark ? was.mark : (was?.before ?? "") };
      let made = false;
      let up: { url: string; found: Found };
      try {
        const urls = await putLive({ host: x.host, name: x.name, html, whose: live.whose, url: live.url, made: (whose, url) => ((made = true), (live = { ...live, whose, url }), turn.keep(live)) }, d.gtm.live.hosting);
        up = await awaitLive(urls, live, d.gtm.live.hosting);
        // Not there yet isn't broken: hosts can take minutes, and it's looked at again until it is.
        await turn.keep({ ...live, url: up.url, state: up.found.is === "up" ? "up" : "going", says: up.found.is === "up" ? foundSays(up.found, live.links.length) : `${label} took it, but it isn't showing yet. Cofork looks again every few minutes.`, checked: new Date().toISOString() });
      } catch (e) {
        // Whether the page got there isn't known, so the next look says which version is up.
        if (made) await turn.keep({ ...live, state: was ? "going" : "down", says: was ? `${label} didn't finish taking the new version. Cofork is checking which one is up.` : `${label} didn't take it. Put it live again.`, ...(was ? {} : { checked: new Date().toISOString() }) });
        throw e;
      } finally {
        await turn.end(!made);
      }
      const { url, found } = up;
      const says = found.is === "up" ? foundSays(found, live.links.length) : `${label} took it, but it isn't showing yet. Cofork looks again every few minutes.`;
      const ws = await readWorkspace(d.gtm, d.space, partsOfAddress(surface).id.split(".")[0] ?? "main");
      if (!ws?.surfaces.some((y) => y.look?.kind === "live")) await addSurface(d, addressOf(d.space, "workspace", partsOfAddress(surface).id.split(".")[0] ?? "main"), { shows: "list", name: "Live", look: { kind: "live", limit: 30 } }, partsOfAddress(surface).id.split(".")[1]).catch(() => undefined);
      return `${found.is === "up" ? `It's live at ${url}.` : `It's going up at ${url}.`} ${[says, others(live.links, live.name)].filter(Boolean).join(" ")} [${at(live)}]`;
    },
  },
  "check-live": {
    label: "Open it and check",
    input: Nothing,
    where: "a live page",
    needs: "nothing",
    reaches: true,
    then: "Cofork opens it from outside, as anyone would, and says whether it's the page you said yes to and whether its links open.",
    undo: null,
    shows: () => "Open it and check it",
    check: async (_, d) => { await the(d); },
    run: async (_, d) => lookAgain(d.gtm, await the(d)),
  },
  "take-down": {
    label: "Take it down",
    input: Nothing,
    where: "a live page",
    ahead: false,
    reaches: true,
    then: "Anyone who opens it sees that it's been taken down. What came back from it is kept.",
    undo: "Put it live again.",
    shows: (_i, _by, _packs, _space, on) => `Take down ${on ?? "this page"}. Whoever opens it sees that it's gone.`,
    check: async (_, d) => { await the(d); },
    async run(_, d) {
      const turn = await turnOf(d.gtm, await the(d));
      const l = turn.was;
      const { label } = HOSTS[(l ?? (await the(d))).host];
      try {
        // Nothing of it ever reached the host.
        if (!l?.whose) {
          if (l) await turn.keep({ ...l, state: "away", says: "It never went up." });
          return "It never went up, so there's nothing to take down.";
        }
        const mark = hash(`${l.name}\0gone`);
        // Tried again, what it showed before is still the page and not the word that it's gone.
        const down: Live = { ...l, mark, before: l.mark === mark ? l.before : l.mark, links: [], state: "coming", says: "It's coming down.", checked: "" };
        const urls = await putLive({ host: l.host, name: l.name, html: readyPage(GONE, { ref: l.name, mark, title: "Taken down" }), whose: l.whose, url: l.url, down: true, made: () => turn.keep(down) }, d.gtm.live.hosting);
        if (!urls.length) {
          await turn.keep({ ...down, state: "away", says: DOWN(), checked: new Date().toISOString() });
          return `It's down: there was nothing left by that name on your ${label} account, and its address doesn't show the page.`;
        }
        const { found } = await awaitLive([l.url, ...urls], down, d.gtm.live.hosting);
        const now = settle(down, found);
        await turn.keep({ ...down, ...now, checked: new Date().toISOString() });
        return now.state === "away" ? "It's down: nobody who opens it sees the page." : `${label} took the change, but the page may still show. Cofork looks every few minutes, and says it's down once it's seen to be.`;
      } finally {
        await turn.end(true);
      }
    },
  },
};

// While Cofork is on: whatever is due is opened again, so a page that breaks is known before a customer says.
export const watchLive = (gtm: Gtm, onFound: (l: Live, says: string) => void, every = 5 * 60_000): { pass: () => Promise<void>; stop: () => void } => {
  let busy = false;
  const pass = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    try {
      for (const l of await gtm.live.due()) {
        const was = l.state;
        const says = await lookAgain(gtm, l).catch(() => null);
        const now = await gtm.live.read(l.name);
        if (says && now && now.state !== was) onFound(now, says);
      }
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => { pass().catch(() => undefined); }, every);
  timer.unref();
  return { pass, stop: () => clearInterval(timer) };
};
