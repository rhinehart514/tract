// One standing agent for a product (docs/adr/0069). It has the whole product read, whatever it's built with,
// keeps one ranked list of moves that would get it closer to real users, and starts on the best one without
// asking. What it decides is only an answer: this file is what acts on it, and holds every limit. One agent
// at a time does one piece of work on its own copy; what comes back is checked against what was asked, and
// the person gets it finished, one at a time, with the one yes it needs. What they answer, and why, is what
// it reads before it picks again.
//
// It's off until a person turns it on, and only a person can turn it on or raise a limit. Anybody can pause
// it or turn it off, and that stops what's running. What it did itself never wakes it, except work it's owed
// an answer on, and the work it hands out can't hand out work: agents starting agents ends at one.

import { execFile } from "node:child_process";
import { z } from "zod";
import type { Gtm } from "../app.ts";
import { dropLease, takeLease } from "../canvas/schedule.ts";
import { BUDGETS_USD, cleanOutside, doing, readsAsOrder, type AgentRunner, type LeadRun } from "../canvas/runner.ts";
import { agentsNow, decidedIn, DOWN_MS, GOES, isCaptain, jobAsk, jobCap, jobOf, JOB_WORDS, leadMove, leftOf, LEAST_JOB_USD, marksOf, MOST_WAITING, nextOf, nextWork, noticed, READ_GAP_MS, READ_USD, REREAD_USD, sortMoves, TURN_USD, turnAsk, type Decided, type Marks, type Move, type Noticed, type Offered, type Running, type Seen, type Why, type Work } from "../core/captain.ts";
import type { CaptainData, Coming } from "../core/captainview.ts";
import { freshen, GAPS, readAsk, readingIn, READ_SCHEMA, staleIn, thereIn, type Gap, type Reading, type ReadPart } from "../core/reading.ts";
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
import { addEntry, addMove, betterMove, CAPTAIN_KEY, CAPTAIN_SWITCHES, captainOf, endEntry, entriesOf, entryOf, keepReading, movesOf, noteEntry, ownRequests, readCaptain, readingOf, readText, roomOf, setMove, turnText, workIn, type Captain, type Entry } from "./captainread.ts";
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
  const moves = new Map((await movesOf(gtm, product)).map((m) => [m.id, m]));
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
    const answered = [...moves.values()].some((m) => m.answeredAt && entries.some((e) => e.id === m.job && e.change === x.id));
    const says = answered ? "" : x.status === "merged" ? `${yours}“${safe(x.title, 120)}”, was merged by the person.` : x.status === "closed" ? `${yours}“${safe(x.title, 120)}”, was dropped without being merged.` : !yours && x.status === "waiting" ? `“${safe(x.title, 120)}” is ready and waiting for the person to merge.` : !yours && x.status === "failed" ? `“${safe(x.title, 120)}” couldn't be prepared: ${safe(x.error)}` : "";
    seen.push({ key: `change:${x.id}`, is: x.status, ...(says ? { as: { why: "code" as const, says } } : {}) });
  }
  for (const f of offer?.claims ?? []) seen.push({ key: `fact:${f.id}`, is: f.status, ...(f.status === "stale" || f.status === "removed" ? { as: { why: "check" as const, says: `The product says “${safe(f.text, 160)}”, and the code doesn't show it any more.` } } : {}) });

  // Commits, told by what they say they did.
  if (repo) {
    const now = [headOf(repo) ?? "", shippingHeadOf(repo) ?? ""];
    const then = (before.code ?? "|").split("|");
    marks.code = now.join("|");
    if (was) {
      const moved = (await Promise.all(now.map((sha, i) => (sha && then[i] && sha !== then[i] ? commits(repo, then[i], sha) : Promise.resolve([]))))).flat();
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
        else if (k.s.act.startsWith("move-") && k.s.act !== "move-agent") {
          const m = moves.get(Number(k.s.input?.move));
          const why = typeof k.s.input?.why === "string" ? oneLine(k.s.input.why) : "";
          if (!m) continue;
          // A yes to finished work needs no thinking at once. A no does, and so does a yes to go on with something.
          more.push({ why: k.s.act === "move-yes" && m.job !== null ? "answer" : "move", says: k.s.act === "move-yes" ? `The person said yes to your move “${m.title}”.` : k.s.act === "move-no" ? `The person said no to your move “${m.title}”${why ? `, because: “${why}”` : " and didn't say why"}.` : `The person wants “${m.title}” done differently: “${why}”.${m.work ? " It's being done again that way." : ""}`, at: saidAt(product, k.seq) });
        } else if (!CAPTAIN_SWITCHES.includes(k.s.act) && !["on-part", "move-agent", "each"].includes(k.s.act)) more.push({ why: "answer", says: `The person asked for “${actOf(k.s.act)?.label ?? k.s.act}”: ${safe(words(k.s.act, k.s.input, k.by), 240)}`, at: saidAt(product, k.seq) });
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

const leading = (r: AgentRunner): NonNullable<AgentRunner["lead"]> => {
  if (!r.lead) throw new GtmError("The captain runs on Claude Code, and that isn't on this computer.", 409, "no_runner");
  return (...a) => r.lead?.(...a) as Promise<LeadRun>;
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
// `tried`: it got as far as starting, so trying the same again would only fail the same.
const handOut = async (o: Port, product: string, work: Work, turn: number | null, move: Move | null, redo?: { entry: Entry; again: string }): Promise<{ says: string; started: boolean; tried: boolean }> => {
  const no = (why: string, tried = false) => ({ says: `Wanted to have “${work.title}” done, and didn't: ${why}`, started: false, tried });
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
  // Its move is taken before anything starts: one that was answered or dropped in between is left alone.
  if (move && !(await setMove(gtm, move.id, ["todo", "doing"], "doing", { job }))) {
    await endEntry(gtm, job, "stopped", { result: "It was answered before it started.", cost: 0 });
    return no("it was answered already.");
  }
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
    return { says: redo ? `Sent “${work.title}” back to be put right.` : `Put an agent on “${work.title}”.`, started: true, tried: true };
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    await endEntry(gtm, job, "failed", { result: why, cost: 0 });
    return no(why, true);
  }
};

// The next move on the list that an agent can do, started without asking a model. Where the last go at it is
// there to go on from, it goes on from it, with what the person or the check said to change.
const startNext = async (o: Port, product: string, turn: number | null): Promise<string> => {
  const { gtm } = o;
  const c = await readCaptain(gtm, product);
  if (!c.on || c.paused || !c.jobsADay) return "";
  const moves = await movesOf(gtm, product);
  const m = nextWork(moves, c.may);
  if (!m?.work) return "";
  const entries = await entriesOf(gtm, product);
  const last = m.job === null ? null : (entries.find((e) => e.id === m.job) ?? null);
  const redo = last && last.state !== "stopped" && last.state !== "running" ? { entry: last, again: m.reason || last.result } : undefined;
  if (redo && !m.reason && goes(entries, redo.entry) >= GOES) {
    await setMove(gtm, m.id, ["todo"], "dropped", { brought: `It was tried ${GOES} times and didn't come out right. ${redo.entry.result}` });
    return `Let “${m.title}” go: it didn't come out right.`;
  }
  const r = await handOut(o, product, m.work, turn, m, redo);
  if (!r.started && r.tried) await setMove(gtm, m.id, ["todo", "doing"], "dropped", { brought: r.says });
  return r.started || r.tried ? r.says : "";
};

const listFiles = (repo: string): Promise<string[]> =>
  new Promise((done) => execFile("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: repo, encoding: "utf8", timeout: 20_000, maxBuffer: 64 * 1024 * 1024 }, (e, out) => done(e ? [] : out.split("\0").filter(Boolean))));
const changedSince = (repo: string, from: string, to: string): Promise<string[]> =>
  new Promise((done) => execFile("git", ["diff", "--name-only", "-z", from, to], { cwd: repo, encoding: "utf8", timeout: 20_000, maxBuffer: 16 * 1024 * 1024 }, (e, out) => done(e ? [] : out.split("\0").filter(Boolean))));

// What a move rests on, each one checked: a file that's there, or an address that answers. The whole of a
// product says nothing in particular, so it isn't one.
const EMPTY_WORDS = /\/(whole|picture|captain)\/(now|whole)$/;
const holdsUp = async (o: Port, product: string, sources: readonly string[], there: (p: unknown) => string | null): Promise<string[]> => {
  const out: string[] = [];
  for (const s of sources) {
    const file = there(s.replace(/^\[|\]$/g, ""));
    if (file) {
      out.push(file);
      continue;
    }
    try {
      const at = plainAddress(s.replace(/^\[|\]$/g, ""));
      if (partsOfAddress(at).space === product && !EMPTY_WORDS.test(at) && (await o.env.look({ at }, captainOf(product))).thing) out.push(at);
    } catch {
      // Not an address, and no file: it shows nothing.
    }
  }
  return [...new Set(out)];
};
// Something real, and not only its own doing: what may bring back a move that was turned down.
const REAL = new Set<Why>(["people", "money", "code", "check", "agent", "told"]);
const keepMoves = async (o: Port, product: string, offered: readonly Offered[], woke: readonly Noticed[], entries: readonly Entry[]): Promise<string[]> => {
  if (!offered.length) return [];
  const there = thereIn(await listFiles(await o.gtm.truth.repoOf(product)));
  const held: Offered[] = [];
  for (const m of offered) held.push({ ...m, sources: await holdsUp(o, product, m.sources, there) });
  const real = woke.some((n) => REAL.has(n.why));
  const now = sortMoves(held, await movesOf(o.gtm, product), (at) => real || entries.some((e) => e.what === "turn" && e.at > at && e.woke.some((n) => REAL.has(n.why))));
  const rank = (m: Offered) => held.findIndex((h) => h === m);
  for (const b of now.better) await betterMove(o.gtm, b.id, b.to, b.rank);
  for (const m of now.add) await addMove(o.gtm, product, m, rank(m));
  return [...(now.add.length ? [`Put ${now.add.map((m) => `“${m.title}”`).join(", ")} on its list.`] : []), ...now.left.map((l) => `Left out ${l}`)];
};

// ---- reading the whole product

// What's worth reading now: all of it the first time, and after that only the parts whose files changed.
// Null when the last reading still holds, or one was tried a little while ago.
const neverRan = (e: Entry): boolean => e.state === "failed" && e.cost === 0;
type Due = { all: true } | { all: false; was: Reading; parts: ReadPart[]; files: string[] };
const readDue = async (o: Port, product: string, entries: readonly Entry[]): Promise<Due | null> => {
  const last = entries.find((e) => e.what === "read");
  const ended = last && last.state !== "stopped" && !neverRan(last) ? o.now() - atMs(last.at) < READ_GAP_MS : false;
  const was = await readingOf(o.gtm, product);
  if (!was) return ended ? null : { all: true };
  if (ended) return null;
  const repo = await o.gtm.truth.repoOf(product);
  const head = headOf(repo);
  if (!head || head === was.sha) return null;
  const s = staleIn(was, await changedSince(repo, was.sha, head));
  return s.parts.length || s.files.length > 5 ? { all: false, was, parts: s.parts, files: s.files } : null;
};
const readingWords = (r: Reading): string =>
  [`What it is: ${r.is}`, ...(r.who ? [`For: ${r.who}`] : []), "Its parts:", ...r.parts.map((p) => `- ${p.name} (${p.key}): ${p.does} [${p.files.slice(0, 2).join(", ")}]`), ...(r.missing.length ? ["What's missing:", ...r.missing.map((m) => `- ${m.gap}: ${m.says} [${m.files.slice(0, 2).join(", ")}]`)] : [])].join("\n");
const readNow = async (o: Port, product: string, id: number, due: Due, budgetUsd: number): Promise<"ok" | "lost" | "stopped"> => {
  const { gtm } = o;
  const repo = await gtm.truth.repoOf(product);
  const sha = headOf(repo) ?? "";
  const r = await gtm.requests.file(product, [], readText(id), "Reading the whole product");
  await noteEntry(gtm, id, { request: r.id });
  const live = async (): Promise<boolean> => (await entryOf(gtm, product, id))?.state === "running" && ((s) => s.on && !s.paused)(await readCaptain(gtm, product));
  if (!(await live())) return "stopped";
  const taken = await gtm.requests.start(r.id, "claude");
  const name = (await gtm.truth.list()).find((p) => p.id === product)?.name ?? product;
  const prompt = readAsk({ name, known: due.all ? cleanOutside(clip(await wholeOf(o, product), 4000)) : "", ...(due.all ? {} : { again: { reading: due.was, parts: due.parts, files: due.files } }) });
  const ran: LeadRun = await leading(o.runner)(taken, repo, prompt, { look: lookFor(o, product), budgetUsd, schema: READ_SCHEMA });
  await noteEntry(gtm, id, { cost: ran.costUsd ?? (ran.durationMs === 0 ? 0 : null) });
  if (!(await live())) return "stopped";
  await gtm.requests.spent(r.id, { costUsd: ran.costUsd, durationMs: ran.durationMs, model: ran.model, tokens: ran.tokens });
  const got = readingIn(ran.output, { files: await listFiles(repo), sha, at: new Date(o.now()).toISOString(), ...(due.all ? {} : { known: due.was.parts }) });
  if (!got) {
    const why = ran.error || "It gave no reading that could be used.";
    await gtm.requests.fail(r.id, why);
    await endEntry(gtm, id, "failed", { result: why });
    return "lost";
  }
  // An address its own site says isn't there isn't one of its addresses.
  const gone = new Set(await gtm.missing(product, [...new Set(got.parts.flatMap((p) => p.at))]).catch(() => []));
  const clean: Reading = { ...got, parts: got.parts.map((p) => ({ ...p, at: p.at.filter((a) => !gone.has(a)) })) };
  await keepReading(gtm, product, due.all ? clean : freshen(due.was, clean, due.parts));
  const did = due.all ? `Read the whole product: ${clean.parts.length} parts, and ${clean.missing.length} things missing.` : `Read again what changed: ${clean.parts.map((p) => p.name).slice(0, 5).join(", ") || "nothing new in it"}.`;
  await gtm.requests.resolve(r.id, did, "claude").catch(() => undefined);
  await endEntry(gtm, id, "done", { did, why: [clean.is, clean.dropped ? `${clean.dropped} things it said were left out, because the files it named aren't there.` : ""].filter(Boolean).join(" ") });
  return "ok";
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

// What's true of finished work, read from git and the tests and never from what an agent says: failing tests
// are never "done".
const factsFor = async (gtm: Gtm, e: Entry | undefined): Promise<string> => {
  const c = e?.change == null ? null : await gtm.changes.get(e.change).catch(() => null);
  if (!c?.kept) return "";
  return `On the branch ${c.kept.branch}. ${c.checked?.passed === false ? "The tests fail on it." : c.checked?.passed ? "The tests pass on it." : "Its tests couldn't be run here."}`;
};

const turnNow = async (o: Port, product: string, c: Captain, turn: number, woke: Noticed[], budgetUsd: number): Promise<"ok" | "lost" | "stopped"> => {
  const { gtm } = o;
  const entries = await entriesOf(gtm, product);
  const back = woke.flatMap((n) => (n.job === undefined ? [] : (entries.find((e) => e.id === n.job) ?? [])));
  const room = await roomOf(gtm, product, c, o.now());
  const running = entries.find((e) => e.what === "job" && e.state === "running");
  const waiting = (await movesOf(gtm, product)).filter((m) => m.state === "ready" && m.job !== null).length;
  const cant = running ? `“${running.title}” is still being worked on.` : waiting >= MOST_WAITING ? `${waiting} finished things are waiting for the person, so nothing new starts until they answer one.` : !c.may.length || !c.jobsADay ? "The person only wants you to tell them what's worth doing." : jobCap(room, 1) === null ? "What's allowed in 24 hours is used up." : "";
  const [moves, reading] = await Promise.all([movesOf(gtm, product), readingOf(gtm, product)]);
  const STANDS = { todo: "not started", doing: "being done now", ready: "finished, waiting for their answer" } as const;
  const past = entries.filter((e) => e.what === "turn" && e.id !== turn && e.state === "done").slice(0, 8);
  const r = await gtm.requests.file(product, [], turnText(turn), "The captain is reading what happened");
  await noteEntry(gtm, turn, { request: r.id });
  const name = (await gtm.truth.list()).find((p) => p.id === product)?.name ?? product;
  const prompt = turnAsk({
    name, may: c.may, rules: c.rules, cant,
    happened: woke.map((n) => `${n.says}${n.at ? ` [${n.at}]` : ""}`),
    back: await Promise.all(back.map((e) => backWords(o, entries, e))),
    whole: cleanOutside(await wholeOf(o, product)),
    reading: reading ? cleanOutside(readingWords(reading)) : "",
    left: `${money(jobCap(room, 100) ?? 0)} and ${Math.max(0, room.jobsADay - room.jobs)} pieces of work are left for today. They're started for you, in the order you rank them.`,
    moves: moves.flatMap((m) => (m.state === "todo" || m.state === "doing" || m.state === "ready" ? [`“${m.title}” (${m.gap}): ${STANDS[m.state]}`] : [])),
    answered: moves.filter((m) => m.answeredAt).slice(0, 20).map((m) => `${(m.answeredAt ?? "").slice(0, 10)}, “${m.title}” (${m.gap}): ${m.state === "yes" ? "yes" : m.state === "no" ? "no" : "do it differently"}${m.reason ? `, “${m.reason}”` : ""}`),
    before: past.map((e) => `${e.at.slice(0, 16)}: ${e.did} ${e.why}`),
    told: past.find((e) => e.tell)?.tell ?? "",
  });
  const live = async (): Promise<boolean> => (await entryOf(gtm, product, turn))?.state === "running" && ((s) => s.on && !s.paused)(await readCaptain(gtm, product));
  if (!(await live())) return "stopped";
  const taken = await gtm.requests.start(r.id, "claude");
  const ran: LeadRun = await leading(o.runner)(taken, await gtm.truth.repoOf(product), prompt, { look: lookFor(o, product), budgetUsd });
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
    // It never ran, so nothing was read and nothing is let go.
    return cost === 0 ? "stopped" : "lost";
  }

  const did: string[] = [];
  // What it checked, held to what the tests said. What's wrong goes back once; what holds is the person's to answer.
  for (const e of back) {
    const k = e.change === null ? null : await gtm.changes.get(e.change).catch(() => null);
    const failed = e.state !== "done" || k?.checked?.passed === false;
    const holds = failed ? "no" : (d.checked?.holds ?? "unsure");
    await noteEntry(gtm, e.id, { result: `${holds === "yes" ? "Checked, and it does what was asked" : holds === "no" ? "Checked, and it isn't right" : "Checked, and it couldn't tell"}: ${d.checked?.says || e.result}` });
    const m = moves.find((x) => x.job === e.id && x.state === "doing");
    if (!m) continue;
    if (holds !== "no") {
      await setMove(gtm, m.id, ["doing"], "ready", { brought: `${d.checked?.bring || m.says}${holds === "unsure" ? " The captain couldn't tell for sure that it does what was asked, so look at it first." : ""}`, ...(d.checked?.asks ? { asks: d.checked.asks } : {}) });
      did.push(`Brought you “${m.title}”.`);
      continue;
    }
    const w = workIn(e);
    const again = d.checked?.again || (k?.checked?.passed === false ? `The product's own tests fail on it: ${k.checked.says}` : "");
    const s = again && w && goes(entries, e) < GOES ? await handOut(o, product, w, turn, m, { entry: e, again }) : null;
    if (s) did.push(s.says);
    if (!s?.started) await setMove(gtm, m.id, ["doing"], "dropped", { brought: `It didn't come out right. ${d.checked?.says ?? e.result}` });
  }
  did.push(...(await keepMoves(o, product, d.moves, woke, entries)));
  if (d.understanding) await understand(o, product, d.understanding);
  if (d.direction) {
    const waits = (await gtm.becoming.read(product)).waiting;
    if (waits) did.push("Thought the direction should change, and something already waits for you there.");
    else did.push(await gtm.becoming.change(product, { line: d.direction }, d.why, "Captain").then(() => `Asked you about a new direction: ${d.direction?.becomes ?? ""}`, (e: unknown) => `Couldn't ask about a new direction: ${e instanceof Error ? e.message : String(e)}`));
  }
  const next = await startNext(o, product, turn);
  if (next) did.push(next);
  const message = d.tell?.says ?? "";
  if (message) await gtm.activity.record(product, { who: "Captain", kind: "advice", said: message });
  await gtm.requests.resolve(r.id, d.why, "claude").catch(() => undefined);
  await endEntry(gtm, turn, "done", { did: did.join(" ") || "Nothing new was worth doing.", why: d.why, tell: message, kind: message ? (d.tell?.because ?? "") : "" });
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
    if (stopped) for (const m of (await movesOf(o.gtm, product)).filter((x) => x.job === e.id && x.state === "doing")) await setMove(o.gtm, m.id, ["doing"], "dropped", { brought: "You stopped it." });
    out.push(stopped ? { why: "answer", says: `The person stopped “${e.title}”, which you were having done. Don't start it again unless they ask.` } : { why: "job", job: e.id, says: `“${e.title}”, which you had done, ${ok ? "came back" : "didn't finish"}.` });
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

// Work it brought that the person merged or dropped themselves, without answering here.
const settledElsewhere = async (gtm: Gtm, product: string): Promise<void> => {
  for (const m of (await movesOf(gtm, product)).filter((x) => x.state === "ready" && x.job !== null)) {
    const change = (await entryOf(gtm, product, m.job ?? 0))?.change;
    const c = change == null ? null : await gtm.changes.get(change).catch(() => null);
    if (c?.status === "merged") await setMove(gtm, m.id, ["ready"], "yes", { answered: true });
    else if (c && (c.status === "closed" || c.status === "dismissed")) await setMove(gtm, m.id, ["ready"], "no", { answered: true });
  }
};

// One pass over every product: what's off is stopped, what happened is noted, and a turn starts where one
// is due. `turns`: the turns it started, for whoever wants to wait on them.
export const captainsOnce = async (gtm: Gtm, env: Env, runner: AgentRunner, now: () => number = Date.now): Promise<{ ticks: Tick[]; turns: Promise<unknown>[] }> => {
  const o: Port = { gtm, env, runner, now };
  const ticks: Tick[] = [];
  const turns: Promise<unknown>[] = [];
  const able = doing(runner, "captain")?.lead !== undefined;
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
        await settledElsewhere(gtm, product);
        const slow = now() - (had?.slowAt ?? 0) >= SLOW_MS;
        const { marks, happened } = await whatHappened(gtm, product, had?.marks ?? null, { slow, now: now() });
        const on: Noticed[] = had?.seq === c.seq ? [] : [{ why: "on", says: had ? `The person set you up again: up to ${money(c.aDay)} a day, ${c.jobsADay} pieces of work.` : "The person turned you on. Work out what would get this product closer to real users, and start on the best of it." }];
        const pending = [...(had?.pending ?? []), ...on, ...back, ...happened];
        const entries = await entriesOf(gtm, product);
        const last = entries.find((e) => e.what === "turn");
        const room = await roomOf(gtm, product, c, now());
        const thinking = entries.some((e) => e.what !== "job" && e.state === "running");
        const tried = entries.find((e) => e.what !== "job");
        if (tried && neverRan(tried) && now() - atMs(tried.at) < DOWN_MS) {
          await keep(gtm, product, { seq: c.seq ?? 0, marks, slowAt: slow ? now() : (had?.slowAt ?? 0), pending });
          return;
        }
        // The product is read before it's thought about: the first time, and again where its code changed.
        const due = pending.length && !thinking ? await readDue(o, product, entries) : null;
        const most = Math.min(due?.all ? READ_USD : REREAD_USD, leftOf(room) - TURN_USD);
        if (due && most >= REREAD_USD / 2) {
          await keep(gtm, product, { seq: c.seq ?? 0, marks, slowAt: slow ? now() : (had?.slowAt ?? 0), pending });
          const id = await addEntry(gtm, product, "read", { cap: most });
          ticks.push({ product, did: "woke", says: "reading the product" });
          turns.push(
            readNow(o, product, id, due, most)
              .catch(async (e: unknown) => {
                await endEntry(gtm, id, "failed", { result: e instanceof Error ? e.message : String(e) });
                return "lost" as const;
              })
              .then((r) => (r === "ok" ? lineOf(gtm, product)(async () => ((k) => k && keep(gtm, product, { ...k, pending: [...k.pending, { why: "read", says: due.all ? "The whole product has just been read for you. It's below." : "What changed in the code has just been read for you." }] }))(await keptOf(gtm, product))) : undefined))
              .catch(() => undefined),
          );
          return;
        }
        const next = nextOf({ pending, thinking, lastTurn: last ? atMs(last.at) : null, now: now(), room });
        await keep(gtm, product, { seq: c.seq ?? 0, marks, slowAt: slow ? now() : (had?.slowAt ?? 0), pending: next === "go" ? [] : pending });
        if (next !== "go") {
          // Between turns it goes on down its list: after a yes, a no, or money coming back with a new day.
          if (!thinking && !pending.some((n) => n.why === "told" || n.why === "job")) await startNext(o, product, null);
          return;
        }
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
              if (r !== "ok") await giveBack(o, product, r === "stopped" ? woke.map((n) => ({ why: n.why, says: n.says, ...(n.at === undefined ? {} : { at: n.at }), ...(n.job === undefined ? {} : { job: n.job }) })) : woke);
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
      else if (e.what === "read") await endEntry(gtm, e.id, "stopped", { result: "Cofork stopped while it was reading." });
    }
};

const TICK_MS = 60_000;
const TOGETHER_MS = 1_500;
const SLOWLY_MS = 15_000;
// What it writes itself, and what's written every few seconds while agents work, says nothing new.
const OWN = new Set(["product_settings", "activity", "env_captain", "env_moves", "agent_steps", "env_looks", "agent_spend", "agent_presence"]);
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
      .then(({ ticks, turns }) => {
        // What a reading or a turn leaves to do is picked up as it ends.
        for (const t of turns) t.then(() => poke(), () => undefined);
        if (ticks.length) onTick?.(ticks);
      })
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

// What finished work is, to look at before answering: the change itself, or the words that were written.
const lookedAt = async (c: Ctx, m: Move, e: Entry | undefined): Promise<{ is: "code" | "words"; text: string; files: string[]; facts: string } | null> => {
  if (!e) return null;
  const facts = await factsFor(c.gtm, e);
  if (e.change !== null) {
    const diff = await c.gtm.changes.diff(e.change).catch(() => "");
    const files = [...diff.matchAll(/^diff --git a\/.* b\/(.*)$/gm)].map((x) => x[1] ?? "");
    const at = diff.indexOf("diff --git");
    const body = at < 0 ? diff : diff.slice(at);
    return { is: "code", text: body.length > DIFF_SHOWN ? `${body.slice(0, DIFF_SHOWN)}\n(The rest isn't shown. All of it is on the branch.)` : body, files: files.slice(0, 40), facts };
  }
  const r = e.request === null ? null : await c.gtm.requests.get(e.request).catch(() => null);
  return r ? { is: "words", text: [r.response, ...(r.made ?? []).flatMap((x) => (x.says ? [x.says] : []))].join("\n\n"), files: [], facts } : null;
};
const DIFF_SHOWN = 40_000;
const STATES: Record<string, State> = {
  reading: { id: "reading", label: "Reading the product", tone: "wait" },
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
  says: "The one agent that looks after a whole product: the move it has finished and what it needs for it, what it's doing now and next, what it used of its limits, and every time it woke, with why.",
  async list(c) {
    const [cap, entries, moves, reading] = await Promise.all([readCaptain(c.gtm, c.product), entriesOf(c.gtm, c.product, 100), movesOf(c.gtm, c.product), readingOf(c.gtm, c.product)]);
    const room = await roomOf(c.gtm, c.product, cap);
    const people = allows(c.from.people, c.product);
    const job = entries.find((e) => e.what === "job" && e.state === "running");
    const thinking = entries.find((e) => e.what === "turn" && e.state === "running");
    const readingNow = entries.find((e) => e.what === "read" && e.state === "running");
    const lead = people ? leadMove(moves) : null;
    const open = moves.filter((m) => m.state === "todo" || m.state === "doing" || m.state === "ready").sort((a, b) => a.rank - b.rank || a.id - b.id);
    const doingNow = open.find((m) => m.state === "doing");
    const look = lead ? await lookedAt(c, lead, entries.find((e) => e.id === lead.job)) : null;
    // Beside where a fact would be: the move that's on its way to it, the furthest along first.
    const AHEAD: Partial<Record<Move["state"], number>> = { ready: 0, doing: 1, todo: 2 };
    const gaps: Partial<Record<Gap, Coming>> = {};
    for (const g of GAPS) {
      const m = open.filter((x) => x.gap === g && g !== "other").sort((a, b) => (AHEAD[a.state] ?? 9) - (AHEAD[b.state] ?? 9))[0];
      if (m && people) gaps[g] = { id: m.id, title: m.title, says: m.says, state: m.state as Coming["state"] };
    }
    const last = entries.find((e) => e.tell);
    const is = !cap.on ? "off" : cap.paused ? "paused" : readingNow ? "reading" : job ? "working" : thinking ? "thinking" : leftOf(room) < TURN_USD / 2 ? "limit" : "watching";
    const trouble = ((e) => (cap.on && !cap.paused && e?.state === "failed" ? e.result : ""))(entries.find((e) => e.what !== "job" && e.state !== "running"));
    const used = Math.round((room.spent + Number.EPSILON) * 100) / 100;
    const branches = new Map((await c.gtm.changes.list(c.product)).map((x) => [x.id, { branch: x.kept?.branch ?? "", status: x.status, passed: x.checked?.passed ?? null }]));
    const thing: Draft = {
      at: addressOf(c.product, "captain", "now"), kind: "captain", name: "Captain",
      says: !cap.on ? "Off. Turned on, it reads the whole product, works out what would get it closer to real users, has it done, and brings it to you finished." : lead ? `${lead.title}. ${lead.brought || lead.says} ${lead.asks}` : people && last ? last.tell : cap.paused ? "Paused. It starts nothing until you turn it on again." : readingNow ? "It's reading the whole product." : job ? `An agent is on “${job.title}”.` : trouble ? `It couldn't start, and tries again every couple of minutes. ${trouble}` : "It's watching, and has nothing finished for you yet.",
      state: STATES[is],
      values: [{ id: "used", label: "Used in 24 hours", value: used, unit: "$" }, { id: "limit", label: "Most in 24 hours", value: cap.aDay, unit: "$" }, { id: "jobs", label: "Pieces of work in 24 hours", value: `${room.jobs} of ${cap.jobsADay}` }],
      can: cap.on ? [canDo("captain-say"), ...(cap.paused ? [canDo("captain")] : [canDo("captain-pause")]), canDo("captain-off"), ...(cap.paused ? [] : [canDo("captain")])] : [canDo("captain")],
      more: people ? [...open.slice(0, 10).map((m) => `Move ${m.id}, ${m.state === "ready" ? "waiting for the person's answer" : m.state === "doing" ? "being done" : "next"}: ${m.title}. ${m.brought || m.says} ${m.whyNow}`), ...entries.slice(0, 30).map((e) => (e.what === "read" ? `${e.at.slice(0, 16)} read the product: ${e.state === "running" ? "going on now" : e.did || e.result}${e.cost === null ? "" : ` (${money(e.cost)})`}` : e.what === "turn" ? `${e.at.slice(0, 16)} woke: ${clip(whyWords(e.woke), 300)} ${e.state === "running" ? "Thinking now." : `${e.did} ${e.why}${e.result ? ` ${e.result}` : ""}`}${e.cost === null ? "" : ` (${money(e.cost)})`}` : `${e.at.slice(0, 16)} work, “${e.title}”: ${e.state === "running" ? "going on now" : clip(e.result, 300)}${e.cost === null ? "" : ` (${money(e.cost)})`}`))] : [],
      data: { ...({
        move: lead ? { id: lead.id, title: lead.title, says: lead.brought || lead.says, whyNow: lead.whyNow, asks: lead.asks, kind: lead.work?.kind ?? "", changed: lead.changed, sources: lead.sources, look } : null,
        trouble, able: c.leads ?? false,
        waiting: people ? open.filter((m) => m.state === "ready").length : 0,
        doing: doingNow && people ? { id: doingNow.id, title: doingNow.title, says: doingNow.says } : null,
        next: people ? open.filter((m) => m.state === "todo").slice(0, 5).map((m) => ({ id: m.id, title: m.title, says: m.says })) : [],
        gaps, read: reading ? { is: reading.is, who: reading.who, at: reading.at, parts: reading.parts.length } : null,
        answered: people ? moves.filter((m) => m.answeredAt).slice(0, 20).map((m) => ({ id: m.id, title: m.title, state: m.state, reason: m.reason, at: m.answeredAt ?? "" })) : [],
        is, aDay: cap.aDay, jobsADay: cap.jobsADay, may: cap.may, rules: cap.rules, used, held: room.held, jobs: room.jobs,
        message: people && last ? { id: last.id, says: last.tell, at: last.at, because: last.kind } : null,
        now: job ? { title: job.title, kind: job.kind, since: job.at } : thinking ?? readingNow ? { title: "", kind: thinking ? "thinking" : "reading", since: (thinking ?? readingNow)?.at ?? "" } : null,
        log: people ? entries.map((e) => ({ id: e.id, what: e.what, at: e.at, state: e.state, woke: e.woke.map((n) => n.says), did: e.what === "job" ? "" : e.did, why: e.why, tell: e.tell, title: e.title, kind: e.kind, result: e.result, cost: e.cost, turn: e.turn, ...(e.change === null ? {} : (branches.get(e.change) ?? {})) })) : [],
      } satisfies CaptainData) },
    };
    return [thing];
  },
  get: async (c, id) => (id === "now" ? ((await CAPTAIN.list(c))[0] ?? null) : null),
};
