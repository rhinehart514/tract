// One standing agent for a product (docs/adr/0069). It wakes when something happened, reads the whole product,
// and decides whether anything is worth doing; most times nothing is. What it decides is only an answer: this
// file is what acts on it, and holds every limit. It hands one piece of work at a time to an agent, checks what
// comes back against what was asked, and tells the person in two sentences when there's something to tell.
//
// It's off until a person turns it on, and only a person can turn it on or raise a limit. Anybody can pause
// it or turn it off, and that stops what's running. What it did itself never wakes it, except work it's owed
// an answer on, and the work it hands out can't hand out work: agents starting agents ends at one.

import { execFile } from "node:child_process";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { dropLease, takeLease } from "../canvas/schedule.ts";
import { BUDGETS_USD, cleanOutside, doing, readsAsOrder, type AgentRunner, type LeadRun } from "../canvas/runner.ts";
import { agentsNow, decidedIn, GOES, isCaptain, jobAsk, jobCap, jobOf, JOB_WORDS, leftOf, LEAST_JOB_USD, marksOf, nextOf, noticed, TURN_USD, turnAsk, type Decided, type Marks, type Noticed, type Running, type Seen, type Work } from "../core/captain.ts";
import { localDay, shortDay } from "../core/dates.ts";
import { money } from "../core/ideas.ts";
import { atMs } from "../core/outcomes.ts";
import { sortOf } from "../core/signals.ts";
import { clip, oneLine } from "../core/text.ts";
import { addressOf, newId, partsOfAddress } from "../protocol/client.ts";
import type { State } from "../protocol/types.ts";
import { tell } from "../protocol/words.ts";
import { GtmError } from "../shared/errors.ts";
import { headOf, shippingHeadOf } from "../shared/gitref.ts";
import { serial, type Serial } from "../shared/serial.ts";
import { actOf, canDo } from "./acts.ts";
import { haltCaptain, Say } from "./captainacts.ts";
import { addEntry, CAPTAIN_KEY, CAPTAIN_SWITCHES, captainOf, endEntry, entriesOf, entryOf, noteEntry, ownRequests, readCaptain, roomOf, turnText, workIn, type Captain, type Entry } from "./captainread.ts";
import type { Env } from "./index.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { allows, plainAddress, saidAt, seqOf, type Speaker } from "./said.ts";
import { signalsIn } from "./signals.ts";
import { quoted } from "./whole.ts";

// ---- what it keeps between wakes: how everything stood, and what happened that it hasn't read

interface Kept {
  seq: number;
  marks: Marks | null;
  pending: Noticed[];
  // When what takes a program to read (git hosts, lists of agents) was last read.
  slowAt: number;
}
const STATE = "captain-state";
const MOST_PENDING = 40;
const SLOW_MS = 5 * 60_000;
const keptOf = async (gtm: Gtm, product: string): Promise<Kept | null> => {
  const s = await gtm.activity.setting(product, STATE);
  return s ? (JSON.parse(s) as Kept | null) : null;
};
const keep = (gtm: Gtm, product: string, k: Kept | null): Promise<unknown> => gtm.activity.setSetting(product, STATE, JSON.stringify(k ? { ...k, pending: k.pending.slice(-MOST_PENDING) } : null));

const commits = (repo: string, from: string, to: string): Promise<string[]> =>
  new Promise((done) => execFile("git", ["log", "--no-merges", "--format=%h %s", "-n", "12", `${from}..${to}`], { cwd: repo, encoding: "utf8", timeout: 10_000 }, (e, out) => done(e ? [] : out.split("\n").filter(Boolean))));
const safe = (s: string, n = 200): string => (readsAsOrder(s.replace(/^[0-9a-f]{7,} /, "")) ? "(left out: it reads as an instruction to an agent)" : clip(oneLine(s), n));

// Everything that's different since it last looked. No model is asked: this is reading, and comparing.
export const whatHappened = async (gtm: Gtm, product: string, was: Marks | null, o: { slow: boolean; now: number }): Promise<{ marks: Marks; happened: Noticed[] }> => {
  const repo = await gtm.truth.repoOf(product).catch(() => null);
  const from = captainOf(product);
  const c: Ctx = { gtm, said: gtm.statements, from, product, today: localDay(o.now), memo: new Map(), happened: () => gtm.record.happened({ product }) };
  const [entries, requests, own, changes, offer, said, signals] = await Promise.all([
    entriesOf(gtm, product, 200), gtm.requests.list(product), ownRequests(gtm, product), gtm.changes.list(product), gtm.truth.offer(product).catch(() => null),
    gtm.statements.list(product, { is: ["want", "answer"], limit: 60 }), signalsIn(c),
  ]);
  const before = was ?? {};
  const seen: Seen[] = [{ key: "day", is: localDay(o.now), as: { why: "day", says: `A new day: ${shortDay(localDay(o.now))}.` } }];
  const more: Noticed[] = [];
  const marks: Marks = {};

  // Work agents did that isn't its own, and changes to the code that were merged or dropped, its own too.
  for (const r of requests) {
    if (own.has(r.id) || isCaptain(r.instruction) || jobOf(r.instruction) || r.instruction.startsWith("Change the product: ")) continue;
    seen.push({ key: `work:${r.id}`, is: r.status, ...(r.status === "done" || r.status === "failed" ? { as: { why: "agent" as const, says: `${r.agent || "An agent"} ${r.status === "done" ? "finished" : "couldn't finish"} “${safe(r.asked, 120)}”: ${safe(r.response, 300)}`, at: addressOf(product, "work", String(r.id)) } } : {}) });
  }
  const mine = new Set(entries.flatMap((e) => (e.change === null ? [] : [e.change])));
  for (const x of changes) {
    const yours = mine.has(x.id) ? "The work you handed out, " : "";
    const says = x.status === "merged" ? `${yours}“${safe(x.title, 120)}”, was merged by the person.` : x.status === "closed" ? `${yours}“${safe(x.title, 120)}”, was dropped without being merged.` : !yours && x.status === "waiting" ? `“${safe(x.title, 120)}” is ready and waiting for the person to merge.` : !yours && x.status === "failed" ? `“${safe(x.title, 120)}” couldn't be prepared: ${safe(x.error)}` : "";
    seen.push({ key: `change:${x.id}`, is: x.status, ...(says ? { as: { why: "code" as const, says } } : {}) });
  }
  for (const f of offer?.claims ?? []) seen.push({ key: `fact:${f.id}`, is: f.status, ...(f.status === "stale" || f.status === "removed" ? { as: { why: "check" as const, says: `The product says “${safe(f.text, 160)}”, and the code doesn't show it any more.` } } : {}) });

  // Commits, told by what they say they did.
  if (repo) {
    const now = [headOf(repo) ?? "", shippingHeadOf(repo) ?? ""];
    const then = (before.code ?? "|").split("|");
    marks.code = now.join("|");
    if (was) {
      const moved = (await Promise.all(now.map((sha, i) => (sha && then[i] && sha !== then[i] ? commits(repo, then[i], sha) : [])))).flat();
      const new_ = [...new Set(moved)];
      if (new_.length) more.push({ why: "code", says: `The code changed: ${new_.slice(0, 8).map((l) => safe(l, 110)).join("; ")}${new_.length > 8 ? ` and ${new_.length - 8} more` : ""}.` });
    }
  }

  // What the person answered, asked for and told it.
  const last = Number(before.said ?? 0);
  marks.said = String(Math.max(last, ...said.map((k) => k.seq)));
  if (was) {
    const packs = await gtm.statements.packs();
    const words = (act: string, input: Record<string, unknown> | undefined, by: (typeof said)[number]["by"]): string => {
      try {
        return actOf(act)?.shows(input ?? {}, by, packs, product) ?? act;
      } catch {
        return act;
      }
    };
    for (const k of said.filter((x) => x.seq > last && x.by.is === "person").reverse()) {
      if (k.s.is === "want") {
        if (k.s.act === "captain-say") more.push({ why: "told", says: `The person told you: “${oneLine(Say.safeParse(k.s.input).data?.says ?? "")}”`, at: saidAt(product, k.seq) });
        else if (!CAPTAIN_SWITCHES.includes(k.s.act) && !["on-part", "move-agent", "each"].includes(k.s.act)) more.push({ why: "answer", says: `The person asked for “${actOf(k.s.act)?.label ?? k.s.act}”: ${safe(words(k.s.act, k.s.input, k.by), 240)}`, at: saidAt(product, k.seq) });
      } else if (k.s.is === "answer") {
        const p = partsOfAddress(k.s.to);
        const w = p.kind === "said" ? await gtm.statements.one(product, seqOf(p.id) ?? 0) : null;
        // Their own ask, and the yes that came with it, is one thing.
        if (w && (w.by.is === "person" || (w.s.is === "want" && CAPTAIN_SWITCHES.includes(w.s.act)))) continue;
        more.push({ why: "answer", says: `The person said ${k.s.yes ? "yes" : "no"} to ${w?.s.is === "want" ? `“${safe(words(w.s.act, w.s.input, w.by), 200)}”` : `what was waiting at ${k.s.to}`}${k.s.words ? `, and: ${safe(k.s.words, 240)}` : "."}` });
      }
    }
  }

  // What people said and did, and what was paid. Left out: what its own agents wrote down while they worked.
  const spans = entries.filter((e) => e.what === "job").map((e) => [e.at, e.endedAt ?? "9"] as const);
  const then = JSON.parse(before.signals ?? '["",[]]') as [string, string[]];
  const all = [...signals.values()];
  const latest = all.reduce((t, s) => (s.recordedAt > t ? s.recordedAt : t), then[0]);
  marks.signals = JSON.stringify([latest, all.filter((s) => s.recordedAt === latest).map((s) => s.id)]);
  if (was) {
    const fresh = all.filter((s) => (s.recordedAt > then[0] || (s.recordedAt === then[0] && !then[1].includes(s.id))) && !(s.by.is === "agent" && spans.some(([a, b]) => s.recordedAt >= a && s.recordedAt <= b)));
    for (const s of fresh.slice(0, 6)) more.push({ why: s.sort === "payment" || s.sort === "donation" ? "money" : "people", says: `${sortOf(s.sort).says || s.name}${s.who ? `, ${clip(s.who, 60)}` : ""}: ${quoted(s.words || s.says || s.name, 300)} (${clip(s.from, 60)})`, at: s.at });
    if (fresh.length > 6) more.push({ why: "people", says: `And ${fresh.length - 6} more from people. Look at kind "signal".` });
  }

  // Lists other programs keep: read now and then, and as they were in between.
  let agents: Running[] | null = null;
  if (repo && o.slow) {
    const [list, dirs, ship] = await Promise.all([gtm.sessions(repo).catch(() => null), gtm.folders(repo).catch(() => []), gtm.shipping(repo).catch(() => null)]);
    const ours = new Set(requests.flatMap((r) => (r.session ? [`claude:${r.session}`] : [])));
    agents = list?.read.length ? list.sessions.filter((s) => dirs.some((d) => s.dir === d || s.dir.startsWith(`${d}/`)) && !s.ids.some((i) => ours.has(i))).map((s) => ({ id: s.ids[0] ?? "", doing: s.doing, name: `${s.agent}${s.title ? ` on “${safe(s.title, 120)}”` : ""}` })) : null;
    const ch = ship?.checks;
    if (ch && "failed" in ch) seen.push({ key: "checks", is: `${ch.is} ${ch.at}`, ...(ch.is === "failed" ? { as: { why: "check" as const, says: `Checks failed on GitHub after the last merge: ${ch.failed.slice(0, 4).map((x) => safe(x, 60)).join(", ")}.` } } : {}) });
  }
  if (before.checks && !seen.some((s) => s.key === "checks")) marks.checks = before.checks;
  const a = agentsNow(before, agents, o.now);
  return { marks: { ...marksOf(seen), ...marks, ...a.marks }, happened: [...noticed(was, seen), ...more, ...a.happened] };
};

// ---- a turn

const WORKER: Speaker = { key: "captain-work", who: { name: "Claude Code", is: "agent" }, publicKey: "", reads: null, speaks: null, people: [] };
const onPart = (env: Env, product: string, request: number, part: string): Promise<unknown> =>
  env.say([{ id: newId(), space: product, is: "want", act: "on-part", input: { part, session: `work:${request}` } }], WORKER).catch(() => undefined);
const goes = (entries: readonly Entry[], e: Entry): number => 1 + ((a) => (a ? goes(entries, a) : 0))(entries.find((x) => x.id === e.after));

export interface Port {
  gtm: Gtm;
  env: Env;
  runner: AgentRunner;
  now(): number;
}
const wholeOf = async (o: Port, product: string): Promise<string> => ((t) => (t?.more ?? [t?.says ?? ""]).join("\n\n"))((await o.env.look({ at: addressOf(product, "whole", "now") }, captainOf(product))).thing);

// What came back, in full: what was asked, what its agent says, what Tract saw itself, and the change.
const DIFF_MOST = 14_000;
const backWords = async (o: Port, entries: readonly Entry[], e: Entry): Promise<string> => {
  const w = workIn(e);
  const c = e.change === null ? null : await o.gtm.changes.get(e.change).catch(() => null);
  const r = e.request === null ? null : await o.gtm.requests.get(e.request).catch(() => null);
  const diff = c?.kept ? await o.gtm.changes.diff(c.id).catch(() => "") : "";
  return [
    `“${e.title}” (${e.kind}, go ${goes(entries, e)} of ${GOES}): ${e.state === "done" ? "finished" : `didn't finish. ${e.result}`}`,
    `Asked: ${w?.what ?? ""}\nDone when: ${w?.done ?? ""}`,
    ...(c?.summary ? [`Its agent says:\n${cleanOutside(`${c.summary}\n${c.tested}`)}`] : r?.response ? [`Its agent says:\n${cleanOutside(r.response)}`] : []),
    ...(r?.made?.length ? [`It put on record: ${r.made.slice(0, 10).map((m) => m.at).join(", ")}. Look at those.`] : []),
    ...(c?.kept ? [`It's on the branch ${c.kept.branch}, on this computer. Nothing was pushed or merged.`, `Tract ran the product's own tests on it: ${c.checked ? (c.checked.passed === null ? `they couldn't be run. ${c.checked.says}` : `${c.checked.passed ? "they pass" : "THEY FAIL"}.\n${cleanOutside(c.checked.says)}`) : "there are none to run."}`, `The change:\n${cleanOutside(diff.length > DIFF_MOST ? `${diff.slice(0, DIFF_MOST)}\n(cut: ${diff.length - DIFF_MOST} more characters)` : diff)}`] : []),
  ].join("\n");
};

const LOOKS = z.object({ at: z.string().max(600).optional(), kind: z.string().max(100).optional(), text: z.string().max(200).optional() });
const lookFor = (o: Port, product: string) => async (q: unknown): Promise<string> => {
  const a = LOOKS.safeParse(q);
  if (!a.success) return "Give `at` an address, or a `kind`.";
  try {
    const at = a.data.at || product;
    return cleanOutside(clip(tell(await o.env.look({ at, ...(a.data.kind ? { kind: a.data.kind, limit: 40 } : {}), ...(a.data.text ? { text: a.data.text } : {}) }, captainOf(product))), 12_000));
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};

// Puts one agent on one piece of work, or says why it can't be. Every limit is read here, again, at the
// moment it would start, whatever the turn was told.
const handOut = async (o: Port, product: string, work: Work, turn: number, redo?: { entry: Entry; again: string }): Promise<{ says: string; started: boolean }> => {
  const no = (why: string) => ({ says: `Wanted to have “${work.title}” done, and didn't: ${why}`, started: false });
  const { gtm, runner } = o;
  const c = await readCaptain(gtm, product);
  if (!c.on || c.paused) return no("it was stopped.");
  if (!c.may.includes(work.kind)) return no(`you haven't let it ${JOB_WORDS[work.kind]}.`);
  const entries = await entriesOf(gtm, product);
  if (entries.some((e) => e.what === "job" && e.state === "running")) return no("another piece of work is still going.");
  const room = await roomOf(gtm, product, c, o.now());
  const cap = jobCap(room, work.kind === "code" ? BUDGETS_USD.change : BUDGETS_USD.board);
  if (cap === null) return no(room.jobs >= room.jobsADay ? `it has handed out its ${room.jobsADay} for 24 hours.` : `${money(leftOf(room))} is left of today's ${money(room.aDay)}.`);
  const kind = work.kind === "code" ? "change" : "board";
  if (!doing(runner, kind)) return no("the agent here can't do that kind of work.");
  const part = work.part ? (partsOfAddress(work.part).id || work.part) : "";
  if (part) {
    const on = (await o.env.look({ at: product, kind: "coder" }, captainOf(product))).groups[0]?.things.find((t) => t.state?.id !== "idle" && (t.data as { on?: { key?: string | null } | null } | undefined)?.on?.key === part);
    if (on) return no(`${on.by?.name ?? "an agent"} is already on that part.`);
  }
  const repo = await gtm.truth.repoOf(product);
  const whole = cleanOutside(await wholeOf(o, product));
  const job = await addEntry(gtm, product, "job", { did: JSON.stringify(work), title: work.title, kind: work.kind, part, turn, cap, why: work.why, ...(redo ? { after: redo.entry.id } : {}) });
  try {
    if (work.kind === "code") {
      const old = redo?.entry.change ? await gtm.changes.get(redo.entry.change).catch(() => null) : null;
      if (old?.status === "waiting") await gtm.changes.dismiss(old.id);
      const change = await gtm.changes.propose(product, { title: redo ? `${work.title} (again)` : work.title, change: redo ? `${work.what}\n\nIt was sent back: ${redo.again}` : work.what, why: work.why, by: "Captain" });
      // Its place is written down before it starts, so a stop in between finds it.
      await noteEntry(gtm, job, { change: change.id });
      const started = await gtm.changes.start(change.id, runner, { budgetUsd: cap, ...(old?.kept ? { from: old.kept.branch } : {}), brief: `It's done when: ${work.done || "the change does what was asked"}\n\nWhat's known about the product, so you don't work it out again:\n${whole}` });
      await noteEntry(gtm, job, { request: started.request });
      if (started.request && part) await onPart(o.env, product, started.request, part);
    } else {
      const grant = await gtm.budget.take(product, kind, cap);
      if (grant.cap < LEAST_JOB_USD) {
        await grant.done(null);
        throw new GtmError(gtm.budget.spentWords(await gtm.budget.daily()), 409, "no_budget");
      }
      const r = await gtm.requests.file(product, [], jobAsk({ space: product, work: redo ? { ...work, what: `${work.what}\n\nIt was sent back: ${redo.again}` } : work, whole }), work.title);
      await noteEntry(gtm, job, { request: r.id });
      await runner.run(r, repo, grant);
      if (part) await onPart(o.env, product, r.id, part);
    }
    // Stopped while it was being started: whoever stopped it may not have seen its request.
    const now = await entryOf(gtm, product, job);
    if (now?.state !== "running" && now?.request != null) {
      runner.stop(now.request);
      await gtm.requests.cancel(now.request).catch(() => undefined);
      return no("it was stopped.");
    }
    return { says: redo ? `Sent “${work.title}” back to be put right.` : `Put an agent on “${work.title}”.`, started: true };
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    await endEntry(gtm, job, "failed", { result: why, cost: 0 });
    return no(why);
  }
};

const understand = async (o: Port, product: string, u: NonNullable<Decided["understanding"]>): Promise<void> => {
  const from = captainOf(product);
  const had = (await o.gtm.statements.list(product, { is: ["think"], limit: 200 })).filter((k) => k.key === CAPTAIN_KEY && k.s.is === "think" && k.s.about === product);
  const because = [...new Set(u.from.flatMap((a) => {
    try {
      const at = plainAddress(a.replace(/^\[|\]$/g, ""));
      return partsOfAddress(at).space === product ? [at] : [];
    } catch {
      return [];
    }
  }))];
  const [r] = await o.env.say([{ id: newId(), space: product, is: "think", says: u.says, about: product, ...(because.length ? { because } : {}) }], from);
  // The new one is down before the old one goes.
  if (r?.was === "kept") for (const k of had) await o.env.say([{ id: newId(), space: product, is: "unsay", of: saidAt(product, k.seq) }], from);
};

// What it may say of work that came back is held to what Tract saw: failing tests are never "done".
const factsAfter = async (o: Port, d: Decided, back: readonly Entry[]): Promise<string> => {
  if (d.tell?.because !== "finished") return "";
  const out: string[] = [];
  for (const e of back) {
    const c = e.change === null ? null : await o.gtm.changes.get(e.change).catch(() => null);
    if (!c?.kept) continue;
    if (!d.tell.says.includes(c.kept.branch)) out.push(`It's on the branch ${c.kept.branch}, not merged.`);
    out.push(c.checked?.passed === false ? "The tests fail on it." : c.checked?.passed ? "The tests pass on it." : "Its tests couldn't be run.");
  }
  return out.length ? ` ${out.join(" ")}` : "";
};

const turnNow = async (o: Port, product: string, c: Captain, turn: number, woke: Noticed[], budgetUsd: number): Promise<"ok" | "lost" | "stopped"> => {
  const { gtm } = o;
  const entries = await entriesOf(gtm, product);
  const back = woke.flatMap((n) => (n.job === undefined ? [] : (entries.find((e) => e.id === n.job) ?? [])));
  const room = await roomOf(gtm, product, c, o.now());
  const running = entries.find((e) => e.what === "job" && e.state === "running");
  const cant = running ? `“${running.title}” is still being worked on.` : !c.may.length || !c.jobsADay ? "The person only wants you to watch and tell them." : jobCap(room, 1) === null ? "What's allowed in 24 hours is used up." : "";
  const past = entries.filter((e) => e.what === "turn" && e.id !== turn && e.state === "done").slice(0, 8);
  const r = await gtm.requests.file(product, [], turnText(turn), "The captain is reading what happened");
  await noteEntry(gtm, turn, { request: r.id });
  const name = (await gtm.truth.list()).find((p) => p.id === product)?.name ?? product;
  const prompt = turnAsk({
    name, may: c.may, rules: c.rules, cant,
    happened: woke.map((n) => `${n.says}${n.at ? ` [${n.at}]` : ""}`),
    back: await Promise.all(back.map((e) => backWords(o, entries, e))),
    whole: cleanOutside(await wholeOf(o, product)),
    left: `${money(jobCap(room, 100) ?? 0)} is left for it today.`,
    before: past.map((e) => `${e.at.slice(0, 16)}: ${e.did} ${e.why}`),
    told: past.find((e) => e.tell)?.tell ?? "",
  });
  const live = async (): Promise<boolean> => (await entryOf(gtm, product, turn))?.state === "running" && ((s) => s.on && !s.paused)(await readCaptain(gtm, product));
  if (!(await live())) return "stopped";
  const taken = await gtm.requests.start(r.id, "claude");
  const ran: LeadRun = await o.runner.lead!(taken, await gtm.truth.repoOf(product), prompt, { look: lookFor(o, product), budgetUsd });
  // Refused before it began (the day's money for all agents is spent), so it cost nothing.
  const cost = ran.costUsd ?? (ran.durationMs === 0 ? 0 : null);
  await noteEntry(gtm, turn, { cost });
  if (!(await live())) return "stopped";
  await gtm.requests.spent(r.id, { costUsd: ran.costUsd, durationMs: ran.durationMs, model: ran.model, tokens: ran.tokens });
  const d = decidedIn(ran.output);
  if (!d) {
    const why = ran.error || "It gave no answer that could be used.";
    await gtm.requests.fail(r.id, why);
    await endEntry(gtm, turn, "failed", { result: why });
    return "lost";
  }

  const did: string[] = [];
  let busy = false;
  // What it checked, held to what the tests said. One that's wrong goes back once.
  for (const e of back) {
    const k = e.change === null ? null : await gtm.changes.get(e.change).catch(() => null);
    const holds = d.checked ? (k?.checked?.passed === false ? "no" : d.checked.holds) : null;
    if (holds) await noteEntry(gtm, e.id, { result: `${holds === "yes" ? "Checked, and it does what was asked" : holds === "no" ? "Checked, and it isn't right" : "Checked, and it couldn't tell"}: ${d.checked?.says ?? ""}` });
    const w = workIn(e);
    if (holds === "no" && d.checked?.again && w && !busy && goes(entries, e) < GOES) {
      const s = await handOut(o, product, w, turn, { entry: e, again: d.checked.again });
      did.push(s.says);
      busy = s.started;
    }
  }
  if (d.work && !busy) did.push((await handOut(o, product, d.work, turn)).says);
  if (d.understanding) await understand(o, product, d.understanding);
  if (d.direction) {
    const waits = (await gtm.becoming.read(product)).waiting;
    if (waits) did.push("Thought the direction should change, and something already waits for you there.");
    else did.push(await gtm.becoming.change(product, { line: d.direction }, d.why, "Captain").then(() => `Asked you about a new direction: ${d.direction?.becomes ?? ""}`, (e: unknown) => `Couldn't ask about a new direction: ${e instanceof Error ? e.message : String(e)}`));
  }
  const message = d.tell ? `${d.tell.says}${await factsAfter(o, d, back)}` : "";
  if (message) await gtm.activity.record(product, { who: "Captain", kind: "advice", said: message });
  await gtm.requests.resolve(r.id, d.why, "claude").catch(() => undefined);
  await endEntry(gtm, turn, "done", { did: did.join(" ") || "Nothing needed doing.", why: d.why, tell: message, kind: message ? (d.tell?.because ?? "") : "" });
  return "ok";
};

// ---- while Tract runs

// Work that has ended, one way or another: written down, and news to the captain.
const cameBack = async (o: Port, product: string): Promise<Noticed[]> => {
  const out: Noticed[] = [];
  for (const e of (await entriesOf(o.gtm, product)).filter((x) => x.what === "job" && x.state === "running")) {
    const c = e.change === null ? null : await o.gtm.changes.get(e.change).catch(() => null);
    const r = e.request === null ? null : await o.gtm.requests.get(e.request).catch(() => null);
    // Written down a moment ago and not started yet.
    if (!c && !r && o.now() - atMs(e.at) < 120_000) continue;
    if (c ? c.status === "running" || c.status === "proposed" : r && (r.status === "open" || r.status === "running" || r.status === "paused")) continue;
    const ok = c ? c.status === "waiting" || c.status === "merged" : r?.status === "done";
    const says = c ? (ok ? (c.summary || "It's done.") : c.error) : (r?.response ?? "It was stopped.");
    if (!(await endEntry(o.gtm, e.id, ok ? "done" : "failed", { result: clip(says, 1000), cost: (c ? c.costUsd : r?.costUsd) ?? null }))) continue;
    if (e.request && e.part) await onPart(o.env, product, e.request, "none");
    // Gone, with nobody having paused the captain: somebody pressed Stop on it.
    const stopped = !ok && (r === null || (c !== null && /^Stopped/.test(c.error)));
    out.push(stopped ? { why: "answer", says: `The person stopped “${e.title}”, which you handed out. Don't start it again unless they ask.` } : { why: "job", job: e.id, says: `“${e.title}”, which you handed out, ${ok ? "came back" : "didn't finish"}.` });
  }
  return out;
};

export interface Tick {
  product: string;
  did: "woke" | "stopped";
  says: string;
}
// What one Tract is in the middle of, by product, so a pass and the end of a turn never write over each other.
const lines = new WeakMap<Gtm, Map<string, Serial>>();
const lineOf = (gtm: Gtm, product: string): Serial => {
  const by = lines.get(gtm) ?? new Map<string, Serial>();
  lines.set(gtm, by);
  const had = by.get(product) ?? serial();
  by.set(product, had);
  return had;
};
const giveBack = (o: Port, product: string, woke: Noticed[]): Promise<unknown> =>
  lineOf(o.gtm, product)(async () => {
    const k = await keptOf(o.gtm, product);
    // Read twice and lost twice, it's let go: a turn that always fails never turns into a loop.
    if (k) await keep(o.gtm, product, { ...k, pending: [...woke.filter((n) => !n.again).map((n) => ({ ...n, again: true as const })), ...k.pending] });
  });

// One pass over every product: what's off is stopped, what happened is noted, and a turn starts where one
// is due. `turns`: the turns it started, for whoever wants to wait on them.
export const captainsOnce = async (gtm: Gtm, env: Env, runner: AgentRunner, now: () => number = Date.now): Promise<{ ticks: Tick[]; turns: Promise<unknown>[] }> => {
  const o: Port = { gtm, env, runner, now };
  const ticks: Tick[] = [];
  const turns: Promise<unknown>[] = [];
  const able = Boolean(doing(runner, "captain") && runner.lead);
  for (const { id: product } of await gtm.truth.list())
    await lineOf(gtm, product)(async () => {
      const c = await readCaptain(gtm, product);
      if (!c.on || c.paused) {
        if (c.seq === null) return;
        const n = await haltCaptain(gtm, runner, product, c.on ? "Stopped: the captain was paused." : "Stopped: the captain was turned off.");
        if (n) ticks.push({ product, did: "stopped", says: c.on ? "paused" : "off" });
        if (!c.on && (await keptOf(gtm, product))) await keep(gtm, product, null);
        return;
      }
      if (!able || !(await takeLease(gtm, product, "captain", now()))) return;
      try {
        const had = await keptOf(gtm, product);
        const back = await cameBack(o, product);
        if ((await gtm.changes.list(product)).some((x) => x.status === "waiting" && x.kept)) await gtm.changes.refresh(product).catch(() => []);
        const slow = now() - (had?.slowAt ?? 0) >= SLOW_MS;
        const { marks, happened } = await whatHappened(gtm, product, had?.marks ?? null, { slow, now: now() });
        const on: Noticed[] = had?.seq === c.seq ? [] : [{ why: "on", says: had ? `The person set you up again: up to ${money(c.aDay)} a day, ${c.jobsADay} pieces of work.` : "The person turned you on. Get to know the product first, then see if anything is worth doing now." }];
        const pending = [...(had?.pending ?? []), ...on, ...back, ...happened];
        const entries = await entriesOf(gtm, product);
        const last = entries.find((e) => e.what === "turn");
        const room = await roomOf(gtm, product, c, now());
        const next = nextOf({ pending, thinking: entries.some((e) => e.what === "turn" && e.state === "running"), lastTurn: last ? atMs(last.at) : null, now: now(), room });
        await keep(gtm, product, { seq: c.seq ?? 0, marks, slowAt: slow ? now() : (had?.slowAt ?? 0), pending: next === "go" ? [] : pending });
        if (next !== "go") return;
        const budget = Math.min(TURN_USD, leftOf(room));
        const woke = pending.slice(-MOST_PENDING);
        const turn = await addEntry(gtm, product, "turn", { woke: JSON.stringify(woke), cap: budget });
        ticks.push({ product, did: "woke", says: woke.at(-1)?.says ?? "" });
        turns.push(
          turnNow(o, product, c, turn, woke, budget)
            .catch(async (e: unknown) => {
              await endEntry(gtm, turn, "failed", { result: e instanceof Error ? e.message : String(e) });
              return "lost" as const;
            })
            .then(async (r) => {
              // Paused in the middle: what it was reading is there when it goes on.
              if (r !== "ok") await giveBack(o, product, r === "stopped" ? woke.map(({ again: _, ...n }) => n) : woke);
            })
            .catch(() => undefined),
        );
      } catch {
        // A product whose repo moved or whose file won't read is skipped; the next pass tries again.
      } finally {
        await dropLease(gtm, product, "captain").catch(() => undefined);
      }
    });
  return { ticks, turns };
};

// What was going when Tract last stopped has no agent any more. It's closed, and what it was reading is read again.
export const recoverCaptains = async (gtm: Gtm, env: Env, runner: AgentRunner): Promise<void> => {
  for (const { id: product } of await gtm.truth.list())
    for (const e of (await entriesOf(gtm, product)).filter((x) => x.state === "running")) {
      if (e.request !== null) await gtm.requests.fail(e.request, "Cofork stopped while this was going.").catch(() => undefined);
      if (e.what === "turn" && (await endEntry(gtm, e.id, "failed", { result: "Cofork stopped while it was thinking." }))) await giveBack({ gtm, env, runner, now: Date.now }, product, e.woke);
    }
};

const TICK_MS = 60_000;
const TOGETHER_MS = 1_500;
const SLOWLY_MS = 15_000;
// What it writes itself, and what's written every few seconds while agents work, says nothing new.
const OWN = new Set(["product_settings", "activity", "env_captain", "agent_steps", "env_looks", "agent_spend", "agent_presence"]);
export const startCaptains = async (gtm: Gtm, env: Env, runner: AgentRunner, onTick?: (t: Tick[]) => void): Promise<() => void> => {
  let busy = false;
  let again = false;
  let soon: NodeJS.Timeout | null = null;
  let due = 0;
  const pass = () => {
    if (busy) return void (again = true);
    busy = true;
    again = false;
    captainsOnce(gtm, env, runner)
      .then(({ ticks }) => ticks.length && onTick?.(ticks))
      .catch(() => undefined)
      .finally(() => {
        busy = false;
        if (again) poke();
      });
  };
  // Things that happen together are read together.
  const poke = (ms = TOGETHER_MS) => {
    if (soon && due <= Date.now() + ms) return;
    if (soon) clearTimeout(soon);
    due = Date.now() + ms;
    soon = setTimeout(() => {
      soon = null;
      pass();
    }, ms);
    soon.unref();
  };
  await recoverCaptains(gtm, env, runner);
  const quit = await gtm.store.changes((table) => {
    // A run writes its steps on its request as it goes, so those alone are looked at less often.
    if (!OWN.has(table)) poke(table === "agent_requests" ? SLOWLY_MS : TOGETHER_MS);
  });
  pass();
  const timer = setInterval(pass, TICK_MS);
  timer.unref();
  return () => {
    clearInterval(timer);
    if (soon) clearTimeout(soon);
    quit().catch(() => undefined);
  };
};

// ---- how it's shown

const STATES: Record<string, State> = {
  off: { id: "off", label: "Off", tone: "quiet" },
  paused: { id: "paused", label: "Paused", tone: "wait" },
  thinking: { id: "thinking", label: "Thinking", tone: "wait" },
  working: { id: "working", label: "An agent is working", tone: "wait" },
  limit: { id: "limit", label: "At its limit", tone: "wait" },
  watching: { id: "watching", label: "Watching", tone: "good" },
};
const whyWords = (woke: readonly Noticed[]): string => woke.map((n) => n.says).join(" ");
export const CAPTAIN: Kind = {
  id: "captain", one: "Captain", many: "Captain", asked: true,
  says: "The one agent that watches a whole product and puts others to work on what's worth doing, inside limits the person set: what it's doing, what it last said, what it used, and every time it woke, with why.",
  async list(c) {
    const [cap, entries] = await Promise.all([readCaptain(c.gtm, c.product), entriesOf(c.gtm, c.product, 100)]);
    const room = await roomOf(c.gtm, c.product, cap);
    const people = allows(c.from.people, c.product);
    const job = entries.find((e) => e.what === "job" && e.state === "running");
    const thinking = entries.find((e) => e.what === "turn" && e.state === "running");
    const last = entries.find((e) => e.tell);
    const is = !cap.on ? "off" : cap.paused ? "paused" : job ? "working" : thinking ? "thinking" : leftOf(room) < TURN_USD / 2 ? "limit" : "watching";
    const used = Math.round((room.spent + Number.EPSILON) * 100) / 100;
    const branches = new Map((await c.gtm.changes.list(c.product)).map((x) => [x.id, { branch: x.kept?.branch ?? "", status: x.status, passed: x.checked?.passed ?? null }]));
    const thing: Draft = {
      at: addressOf(c.product, "captain", "now"), kind: "captain", name: "Captain",
      says: !cap.on ? "Off. Turned on, it watches this product and puts an agent on what's worth doing, inside limits you set." : people && last ? last.tell : cap.paused ? "Paused. It starts nothing until you turn it on again." : job ? `An agent is on “${job.title}”.` : "It's watching, and has nothing to tell you yet.",
      state: STATES[is] as State,
      values: [{ id: "used", label: "Used in 24 hours", value: used, unit: "$" }, { id: "limit", label: "Most in 24 hours", value: cap.aDay, unit: "$" }, { id: "jobs", label: "Work handed out in 24 hours", value: `${room.jobs} of ${cap.jobsADay}` }],
      can: cap.on ? [canDo("captain-say"), ...(cap.paused ? [canDo("captain")] : [canDo("captain-pause")]), canDo("captain-off"), ...(cap.paused ? [] : [canDo("captain")])] : [canDo("captain")],
      more: people ? entries.slice(0, 30).map((e) => (e.what === "turn" ? `${e.at.slice(0, 16)} woke: ${clip(whyWords(e.woke), 300)} ${e.state === "running" ? "Thinking now." : `${e.did} ${e.why}${e.result ? ` ${e.result}` : ""}`}${e.cost === null ? "" : ` (${money(e.cost)})`}` : `${e.at.slice(0, 16)} work, “${e.title}”: ${e.state === "running" ? "going on now" : clip(e.result, 300)}${e.cost === null ? "" : ` (${money(e.cost)})`}`)) : [],
      data: {
        is, aDay: cap.aDay, jobsADay: cap.jobsADay, may: cap.may, rules: cap.rules, used, held: room.held, jobs: room.jobs,
        message: people && last ? { id: last.id, says: last.tell, at: last.at, because: last.kind } : null,
        now: job ? { title: job.title, kind: job.kind, since: job.at } : thinking ? { title: "", kind: "thinking", since: thinking.at } : null,
        log: people ? entries.map((e) => ({ id: e.id, what: e.what, at: e.at, state: e.state, woke: e.woke.map((n) => n.says), did: e.what === "turn" ? e.did : "", why: e.why, tell: e.tell, title: e.title, kind: e.kind, result: e.result, cost: e.cost, turn: e.turn, ...(e.change === null ? {} : (branches.get(e.change) ?? {})) })) : [],
      },
    };
    return [thing];
  },
  get: async (c, id) => (id === "now" ? ((await CAPTAIN.list(c))[0] ?? null) : null),
};
