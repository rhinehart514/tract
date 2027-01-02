// Turning a product's captain on, pausing it, turning it off, and telling it something (docs/adr/0069). On
// takes a person's yes to its limits each time. Anybody can pause it or turn it off. Only a person tells it
// anything: it puts their words before everything else it reads.

import { z } from "zod";
import type { Gtm } from "../app.ts";
import { doing, type AgentRunner } from "../canvas/runner.ts";
import { JOB_WORDS, type JobKind } from "../core/captain.ts";
import { money } from "../core/ideas.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act } from "./acts.ts";
import { CaptainIn, endEntry, entriesOf, readCaptain } from "./captainread.ts";

const Nothing = z.strictObject({});
export const Say = z.strictObject({ says: z.string().trim().min(1).max(1000).describe("Anything, in your own words").meta({ title: "Tell the captain" }) });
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
  return n;
};

export const CAPTAIN_ACTS: Record<string, Act> = {
  captain: {
    label: "Turn on the captain",
    input: CaptainIn,
    where: "a business",
    ahead: false,
    then: "It watches the product while Cofork runs, and puts an agent on what's worth doing, inside your limits.",
    undo: "Pause it or turn it off any time. What's running stops at once.",
    shows(i) {
      const c = CaptainIn.parse(i);
      return [
        "One standing agent that keeps the whole product in mind. It wakes when something happens: code changes, an agent finishes, a check fails, somebody writes or pays, you answer or tell it something, or a new day starts.",
        c.jobs && c.may.length ? `By itself it may put one agent at a time to work, up to ${c.jobs} ${c.jobs === 1 ? "time" : "times"} in any 24 hours: ${mayWords(c.may)}.` : "It only watches and tells you. It puts nobody to work.",
        `All of it, its own thinking too, stops at ${money(c.a_day)} in any 24 hours. Your usual limit for agent work across everything still holds on top.`,
        ...(c.rules ? [`Your rules: ${c.rules}`] : []),
        "It can't merge, send, spend, post, approve anything, or change these limits. Code it has made stays on a branch on this computer until you merge it.",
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
};
