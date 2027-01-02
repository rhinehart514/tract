// Turning a product's captain on, pausing it, turning it off, telling it something, and answering what it
// brings (docs/adr/0069). On takes a person's yes to its limits each time. Anybody can pause it or turn it
// off. Only a person tells it anything or answers a move: their words go before everything else it reads,
// and a yes to code puts it in their own copy on this computer.

import { z } from "zod";
import type { Gtm } from "../app.ts";
import { doing, type AgentRunner } from "../canvas/runner.ts";
import { JOB_WORDS, type JobKind } from "../core/captain.ts";
import { money } from "../core/ideas.ts";
import { GtmError } from "../shared/errors.ts";
import type { Move } from "../core/captain.ts";
import type { Act, Doing } from "./acts.ts";
import { CaptainIn, endEntry, entriesOf, entryOf, moveOf, movesOf, readCaptain, setMove } from "./captainread.ts";

const Nothing = z.strictObject({});
export const Say = z.strictObject({ says: z.string().trim().min(1).max(1000).describe("Anything, in your own words").meta({ title: "Tell the captain" }) });
const Which = z.strictObject({ move: z.number().int().positive().describe("Its number, from kind \"captain\"") });
const Against = z.strictObject({ ...Which.shape, why: z.string().trim().max(1000).default("").describe("Why not. It changes what it picks next").meta({ title: "Why not" }) });
const Otherwise = z.strictObject({ ...Which.shape, why: z.string().trim().min(3).max(1000).describe("What should be different").meta({ title: "What should be different" }) });
// What a move is waiting on is the person's own answer, so no agent can even ask for one to be given.
const answerable = async (d: Doing, id: number): Promise<Move> => {
  if (d.by.is !== "person") throw new GtmError("Only the person answers what the captain brings.", 403, "not_allowed");
  const m = await moveOf(d.gtm, d.space, id);
  if (!m) throw new GtmError("There's no such move.", 404, "unknown");
  if (m.state !== "ready") throw new GtmError(m.state === "yes" || m.state === "no" ? "You answered this one already." : "It isn't finished, so there's nothing to answer yet.", 409, "invalid");
  return m;
};
const signedFor = (d: Doing): void => {
  if (!d.person || !d.signed) throw new GtmError("This takes the person's own yes, in their app.", 403, "not_allowed");
};
// The branch a move's work is on, when it's code.
const codeOf = async (d: Doing, m: Move): Promise<number | null> => (m.job === null ? null : ((await entryOf(d.gtm, d.space, m.job))?.change ?? null));
const mayWords = (may: readonly JobKind[]): string => may.map((k) => JOB_WORDS[k]).join("; ");

// Stops what's running for it, at once. In a process that runs no agents (a terminal) nothing can be
// stopped from here, so it's left to the one that does, which sees the switch and does the same.
export const haltCaptain = async (gtm: Gtm, runner: AgentRunner | null, product: string, why: string): Promise<number> => {
  if (!runner) return 0;
  let n = 0;
  for (const e of (await entriesOf(gtm, product)).filter((x) => x.state === "running")) {
    if (!(await endEntry(gtm, e.id, "stopped", { result: why }))) continue;
    if (e.request !== null) {
      runner.stop(e.request);
      await gtm.requests.cancel(e.request).catch(() => undefined);
    }
    n++;
  }
  // What was being worked on goes back on its list, for when it's turned on again.
  for (const m of (await movesOf(gtm, product)).filter((x) => x.state === "doing")) await setMove(gtm, m.id, ["doing"], "todo");
  return n;
};

export const CAPTAIN_ACTS: Record<string, Act> = {
  captain: {
    label: "Turn on the captain",
    input: CaptainIn,
    where: "a business",
    ahead: false,
    then: "It reads the whole product, works out what would get it closer to real users, has it done, and brings you each one finished.",
    undo: "Pause it or turn it off any time. What's running stops at once.",
    shows(i) {
      const c = CaptainIn.parse(i);
      return [
        "One standing agent for this product. It reads all of it, picks what would get it closer to real users, and starts on the best one without asking. It brings you each one finished, with the one yes it needs. It wakes when something happens: code changes, an agent finishes, a check fails, somebody writes or pays, you answer or tell it something, or a new day starts.",
        c.jobs && c.may.length ? `Without asking, it may have one agent at a time do work you can undo, up to ${c.jobs} ${c.jobs === 1 ? "piece" : "pieces"} in any 24 hours: ${mayWords(c.may)}.` : "It only tells you what's worth doing. It has nothing done.",
        `All of it, its own reading and thinking too, stops at ${money(c.a_day)} in any 24 hours. Your usual limit for agent work across everything still holds on top.`,
        ...(c.rules ? [`Your rules: ${c.rules}`] : []),
        "It can't message anyone, spend, merge, put anything live, connect an account, approve anything, or change these limits. Code it has made stays on a branch on this computer until you say yes to it.",
      ].join("\n\n");
    },
    async check(_, d) {
      if (d.runner && !(doing(d.runner, "captain") && d.runner.lead)) throw new GtmError("The captain runs on Claude Code, and that isn't on this computer.", 409, "no_runner");
    },
    run: async (i) => `It's on, up to ${money(CaptainIn.parse(i).a_day)} a day.`,
  },
  "captain-pause": {
    label: "Pause the captain",
    input: Nothing,
    where: "a business whose captain is on",
    needs: "nothing",
    then: "What it has running stops at once, and it starts nothing until a person turns it on again. It keeps its place.",
    undo: "Turn it on again.",
    shows: () => "Pause the captain",
    async check(_, d) {
      const c = await readCaptain(d.gtm, d.space);
      if (!c.on || c.paused) throw new GtmError(c.on ? "It's already paused." : "It isn't on.", 409, "invalid");
    },
    run: async (_, d) => ((n) => `Paused.${n ? ` ${n} ${n === 1 ? "thing" : "things"} stopped.` : ""}`)(await haltCaptain(d.gtm, d.runner, d.space, `Stopped: ${d.by.name} paused the captain.`)),
  },
  "captain-off": {
    label: "Turn off the captain",
    input: Nothing,
    where: "a business whose captain is on",
    needs: "nothing",
    then: "What it has running stops at once, and it stops watching. Its record stays.",
    undo: "Turn it on again.",
    shows: () => "Turn off the captain",
    async check(_, d) {
      if (!(await readCaptain(d.gtm, d.space)).on) throw new GtmError("It isn't on.", 409, "invalid");
    },
    run: async (_, d) => ((n) => `It's off.${n ? ` ${n} ${n === 1 ? "thing" : "things"} stopped.` : ""}`)(await haltCaptain(d.gtm, d.runner, d.space, `Stopped: ${d.by.name} turned the captain off.`)),
  },
  "captain-say": {
    label: "Tell the captain",
    input: Say,
    where: "a business whose captain is on, by the person",
    needs: "nothing",
    then: "It reads this now, and answers or does something about it inside your limits.",
    undo: null,
    shows: (i) => Say.parse(i).says,
    async check(_, d) {
      // What it's told outranks everything else it reads, so no agent may say it.
      if (d.by.is !== "person") throw new GtmError("Only the person talks to the captain. What you learned goes in think or saw, and it reads that.", 403, "not_allowed");
      const c = await readCaptain(d.gtm, d.space);
      if (!c.on || c.paused) throw new GtmError(c.on ? "It's paused. Turn it on again first." : "It isn't on.", 409, "invalid");
    },
    run: async () => "It's reading that now.",
  },
  "move-yes": {
    label: "Yes to this",
    input: Which,
    where: "a business, for something its captain finished, by the person",
    then: "Code goes into your own copy on this computer, on the branch you're on. Words become yours to send. Nothing is pushed, sent or put live.",
    undo: "Code comes back out with git revert.",
    shows: (i) => `Yes to move ${Which.parse(i).move}`,
    async check(i, d) {
      const m = await answerable(d, Which.parse(i).move);
      const change = await codeOf(d, m);
      if (change !== null) await d.gtm.changes.take(change, true);
    },
    async run(i, d) {
      signedFor(d);
      const m = await answerable(d, Which.parse(i).move);
      const change = await codeOf(d, m);
      const taken = change === null ? null : await d.gtm.changes.take(change);
      if (!(await setMove(d.gtm, m.id, ["ready"], "yes", { answered: true }))) throw new GtmError("You answered this one already.", 409, "invalid");
      return taken?.kept ? `It's in your copy, on ${taken.kept.base}. Nothing was pushed.` : m.work?.kind === "draft" ? "The words are yours to send. Nothing was sent." : "Yes. The captain goes on from there.";
    },
  },
  "move-no": {
    label: "No to this",
    input: Against,
    where: "a business, for something its captain brought, by the person",
    then: "It's dropped, and the captain doesn't bring it again unless something real changes.",
    undo: null,
    shows: (i) => ((a) => `No to move ${a.move}${a.why ? `: ${a.why}` : ""}`)(Against.parse(i)),
    async check(i, d) {
      await answerable(d, Against.parse(i).move);
    },
    async run(i, d) {
      signedFor(d);
      const a = Against.parse(i);
      const m = await answerable(d, a.move);
      if (!(await setMove(d.gtm, m.id, ["ready"], "no", { reason: a.why, answered: true }))) throw new GtmError("You answered this one already.", 409, "invalid");
      const change = await codeOf(d, m);
      // Its branch stays, so nothing that was made is lost.
      if (change !== null) await d.gtm.changes.dismiss(change).catch(() => undefined);
      return "Dropped. It won't come back unless something real changes.";
    },
  },
  "move-different": {
    label: "Do it differently",
    input: Otherwise,
    where: "a business, for something its captain brought, by the person",
    then: "An agent goes on from what was done and changes what you said, inside your limits.",
    undo: null,
    shows: (i) => ((a) => `Do move ${a.move} differently: ${a.why}`)(Otherwise.parse(i)),
    async check(i, d) {
      await answerable(d, Otherwise.parse(i).move);
    },
    async run(i, d) {
      signedFor(d);
      const a = Otherwise.parse(i);
      const m = await answerable(d, a.move);
      // With nothing done for it yet, there's nothing to go on from: it's the captain's to think again.
      if (!(await setMove(d.gtm, m.id, ["ready"], m.work ? "todo" : "no", { reason: a.why, answered: true }))) throw new GtmError("You answered this one already.", 409, "invalid");
      return m.work ? "It's being done again, your way." : "The captain is thinking it through again.";
    },
  },
};
