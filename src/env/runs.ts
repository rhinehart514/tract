// Work handed to an agent from a workspace: asked in words, pointed at things, landing where the person
// is looking (docs/adr/0043). Everything here starts a run or steers one; nothing it brings back goes out.
//
// Whatever starts spending waits for a yes (a person's own press is the ask and the yes). Stopping and
// pausing never do, and neither does going on with what's left of a run you paused.

import { z } from "zod";
import { GMAIL_ASKED, quiet } from "../canvas/requests.ts";
import { localDay } from "../core/dates.ts";
import { writeFlow } from "../core/flow.ts";
import { isCaptain, jobOf } from "../core/captain.ts";
import { roundOf } from "../core/rounds.ts";
import type { AgentRequest } from "../core/types.ts";
import { wakeOf } from "../core/wakes.ts";
import { isVerb, readWorkAsk, takenBrief, VERBS, workAsk, type Verb } from "../core/workask.ts";
import { addressOf, newId, partsOfAddress } from "../protocol/client.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act, Doing } from "./acts.ts";
import { allows, plainAddress } from "./said.ts";

export interface HandOff {
  verb: Verb;
  words: string;
  on: string[];
  // The workspace's id.
  into: string;
}

export const sameAgent = (a: string, b: string): boolean => Boolean(a && b) && (a.toLowerCase().includes(b.toLowerCase()) || b.toLowerCase().includes(a.toLowerCase()));
// Runs that somebody else in Tract is counting on as they are: they can be stopped, and nothing else.
export const fixed = (r: AgentRequest): string | null =>
  isCaptain(r.instruction) || jobOf(r.instruction) ? "This is the captain's. Pause or stop the captain, or tell it something." : wakeOf(r.instruction) || roundOf(r.instruction) ? "This is a turn Tract is taking for a flow or a goal. Stop it, or let it finish." : r.asked === GMAIL_ASKED || r.instruction.startsWith("Change the product: ") ? "This one can only be stopped." : null;
// Who put these on record: whoever checks them starts from scratch, and is somebody else where it can be.
const makersOf = (all: AgentRequest[], on: string[]): string[] => [...new Set(all.filter((r) => r.agent && r.made?.some((m) => on.includes(m.at))).map((r) => r.agent))];
export const madeByIt = async (d: Pick<Doing, "gtm" | "space">, r: AgentRequest, agent: string): Promise<boolean> => {
  const asked = readWorkAsk(r.instruction);
  return asked?.verb === "verify" && makersOf(await d.gtm.requests.list(d.space), asked.on).some((m) => sameAgent(m, agent));
};

const workAt = (d: Doing, id: number) => addressOf(d.space, "work", String(id));
const installed = (d: Doing, name: string): boolean => (d.runner?.agents ?? (d.runner ? [d.runner.name] : [])).includes(name);
// Starts Tract's own agent on an open one, when one here may have it; else it waits for whoever takes it.
const go = async (d: Doing, id: number): Promise<string> => {
  const r = await d.gtm.requests.get(id);
  const at = workAt(d, id);
  if (r.status === "running") return `${r.agent} has it: ${at}.`;
  if (r.assignee && !installed(d, r.assignee)) return r.assignee === "anyone" ? `The next agent that connects picks it up: ${at}.` : `It waits for ${r.assignee} to connect and take it: ${at}.`;
  const repo = await d.gtm.truth.repoOf(d.space);
  if (!d.runner) {
    // Tract ran it before and this process runs no agents: the one serving the app starts it.
    if (r.model) await d.gtm.requests.queue(id, repo);
    return `Saved as ${at}. No agent can start from here, so the next one that connects picks it up.`;
  }
  try {
    await d.runner.run(r, repo);
  } catch (e) {
    // An agent that connected took it in the moment between.
    if (e instanceof GtmError && e.code === "taken") return `Someone is already on it: ${at}.`;
    throw e;
  }
  return (await d.gtm.requests.get(id)).queued ? `Waiting its turn: ${at}.` : `${r.assignee || d.runner.name} started: ${at}.`;
};

export const handOff = async (d: Doing, h: HandOff): Promise<string> => {
  const instruction = workAsk({ verb: h.verb, into: addressOf(d.space, "workspace", h.into), space: d.space, words: h.words, on: h.on });
  // Checking goes to another agent where there is one. It's a new run either way, never the maker's.
  const makers = h.verb === "verify" ? makersOf(await d.gtm.requests.list(d.space), h.on) : [];
  const r = await d.gtm.requests.file(d.space, [], instruction, (h.words || VERBS[h.verb].label).slice(0, 300));
  await (await import("./workspaces.ts")).showWork(d, h.into);
  if (r.status !== "open") return `Someone is already on it: ${workAt(d, r.id)}.`;
  const made = (a: string) => makers.some((m) => sameAgent(m, a));
  const other = d.runner && made(d.runner.name) ? d.runner.agents?.find((a) => !made(a)) : undefined;
  if (other) await d.gtm.requests.give(r.id, other);
  return go(d, r.id);
};

// What a run is pointed at is read by it and can end up where whoever asked can see: only what they can
// read themselves, and all of it in the plan the person says yes to.
export const mayPoint = (d: Doing, on: string[]): void => {
  for (const a of on) {
    const { space } = partsOfAddress(plainAddress(a));
    if (space !== "~" && !allows(d.reads, space)) throw new GtmError(`There's no ${space} here.`, 404, "not_found");
  }
};
export const pointed = (on: (string | undefined)[]): string => ((all) => (all.length ? `Looking at: ${all.join(", ")}` : ""))([...new Set(on.filter((a): a is string => Boolean(a)))]);

const At = z.string().min(1).max(500);
const Words = z.strictObject({
  how: z.string().trim().max(1800).default("").describe("What you want, in your own words"),
  about: z.array(At).max(60).default([]).describe("What else you're pointing at, by address"),
  into: At.optional().describe("The workspace it goes in. Left out, the one it's on, or the business's own"),
});
const verb = (id: "direct" | "execute" | "verify", o: { then: string; where: string }): Act => ({
  label: VERBS[id].label,
  input: Words,
  where: o.where,
  then: o.then,
  undo: "Stop it any time, and undo what it put in the workspace.",
  shows: (i, _by, _packs, _space, on) => ((x) => [VERBS[id].label, x.how, pointed([on, ...x.about]), x.into ? `Into: ${x.into}` : ""].filter(Boolean).join("\n\n"))(Words.parse(i)),
  async check(i, d) {
    const x = Words.parse(i);
    mayPoint(d, x.about);
    (await import("./workspaces.ts")).intoOf(d, x.into);
  },
  async run(i, d) {
    const x = Words.parse(i);
    const { intoOf } = await import("./workspaces.ts");
    return handOff(d, { verb: id, words: x.how, on: [...new Set([...(d.on && d.on !== d.space ? [d.on] : []), ...x.about])], into: intoOf(d, x.into) });
  },
});

// ---- steering a run

const workOn = async (d: Doing): Promise<AgentRequest> => {
  const p = partsOfAddress(d.on ?? "");
  const n = p.kind === "work" && /^[1-9]\d{0,14}$/.test(p.id) ? Number(p.id) : 0;
  const r = n ? await d.gtm.requests.get(n).catch(() => null) : null;
  if (!r || r.product !== d.space) throw new GtmError("Say which piece of work, in `on`.", 404, "not_found");
  return r;
};
// Asked, not carried out: whoever asks has to see people here. A yes carries it out with no sight of them.
const steerable = async (d: Doing): Promise<AgentRequest> => {
  const r = await workOn(d);
  if (!d.people) throw new GtmError("Say which piece of work, in `on`.", 404, "not_found");
  const why = fixed(r);
  if (why) throw new GtmError(why, 409, "invalid");
  return r;
};
// Waits for it to have really stopped, so what it spent is written down before it's started again.
const halt = async (d: Doing, id: number): Promise<void> => {
  const done = d.runner?.halted?.(id);
  d.runner?.stop(id);
  await done;
};
// Stops it where it is, whoever's it is, so it can be given new words or a new agent.
const hold = async (d: Doing, r: AgentRequest): Promise<AgentRequest> => {
  if (r.status === "running" || r.status === "open") await d.gtm.requests.pause(r.id, d.key);
  await halt(d, r.id);
  return d.gtm.requests.get(r.id);
};
// A yes is new money: it may spend a run's worth from here.
const afresh = (d: Doing, r: AgentRequest) => d.gtm.requests.keep(r.id, { allowFrom: r.costUsd ?? 0 });

const Nothing = z.strictObject({});
const New = z.strictObject({ words: z.string().trim().min(1).max(1800).describe("What to do now, in your own words").meta({ title: "What to do now" }) });
const Resume = z.strictObject({ words: z.string().trim().max(1800).default("").describe("Anything new to tell it. Left empty, it just goes on").meta({ title: "Anything new" }) });
const To = z.strictObject({ to: z.enum(["claude", "codex", "anyone"]).describe("Who does it: an agent on this computer by name, or anyone: the next that connects").meta({ title: "Who" }) });

// ---- an agent that connected

const mine = async (d: Doing): Promise<AgentRequest> => {
  const r = await workOn(d);
  if (r.holder !== d.key) throw new GtmError("Take it first, with take-work.", 409, "invalid");
  if (r.status === "paused") throw new GtmError("It was paused. Leave it until it's resumed.", 409, "invalid");
  if (r.status !== "running") throw new GtmError("It has been handed in.", 409, "answered");
  return r;
};
const Step = z.strictObject({
  says: z.string().trim().min(1).max(200).describe("What you're doing, in one plain line"),
  kind: z.enum(["thinking", "tool", "result", "blocked"]).default("tool"),
  tool: z.string().trim().max(100).default(""),
  input: z.string().max(20_000).default("").describe("What the tool was given. Never a password or a key"),
  output: z.string().max(20_000).default("").describe("What came back"),
  outside: z.boolean().default(false).describe("The output is words from a page or a person"),
  made: z.array(At).max(50).default([]).describe("Addresses of what you've put on record for this"),
  tokens: z.number().int().min(0).max(100_000_000).optional(),
  cost: z.number().min(0).max(10_000).optional().describe("What it cost you, in dollars"),
});
const HandIn = z.strictObject({
  answer: z.string().trim().min(1).max(4000).describe("What they now have and the one thing you'd do next"),
  failed: z.boolean().default(false).describe("You couldn't do it: the answer says why"),
  tokens: z.number().int().min(0).max(100_000_000).optional(),
  cost: z.number().min(0).max(10_000).optional().describe("What it cost you, in dollars"),
});
const takeable = async (d: Doing): Promise<AgentRequest> => {
  const r = await steerable(d);
  if (!(r.status === "open" || (r.status === "running" && (r.holder === d.key || quiet(r))))) throw new GtmError(r.status === "running" ? `${r.agent} has it.` : r.status === "paused" ? "It's paused." : "It's finished.", 409, "taken");
  if (r.assignee && r.assignee !== "anyone" && !sameAgent(r.assignee, d.by.name)) throw new GtmError(`It was given to ${r.assignee}.`, 409, "taken");
  if (await madeByIt(d, r, d.by.name)) throw new GtmError("You made what this checks, so somebody else has to check it.", 409, "invalid");
  return r;
};

// ---- watching something

const Watch = z.strictObject({
  what: z.string().trim().max(120).default("").describe("What to watch, in words. Left out: what it's asked on, or competitors").meta({ title: "What to watch" }),
  every: z.enum(["morning", "week"]).default("week").meta({ title: "How often" }),
  how: z.string().trim().max(500).default("").describe("What counts as a change, when that takes judgement: an agent draws it").meta({ title: "What to look for" }),
});
const watchWords = (x: z.infer<typeof Watch>, on: string | null, space: string) => {
  const p = partsOfAddress(on ?? "");
  return x.what || (on && on !== space && p.id ? on : "competitors for changes");
};

export const RUN_ACTS: Record<string, Act> = {
  direct: verb("direct", { where: "a workspace, or anything in it", then: "An agent does it here, where you can watch, inside the day's budget. What would reach anyone waits for your yes." }),
  execute: verb("execute", { where: "anything", then: "An agent gets it ready to go out, inside the day's budget. Each thing that reaches anyone or spends anything waits for your yes." }),
  verify: verb("verify", { where: "anything", then: "An agent that didn't make it checks it from scratch, inside the day's budget, and files what it finds for and against." }),
  pause: {
    label: "Pause",
    input: Nothing,
    where: "a piece of work",
    needs: "nothing",
    then: "It stops where it is and keeps its place. Nothing more is spent.",
    undo: "Resume it.",
    shows: () => "Pause it",
    async check(_, d) {
      const r = await steerable(d);
      if (r.status !== "open" && r.status !== "running") throw new GtmError(r.status === "paused" ? "It's already paused." : "It has finished, so there's nothing to pause.", 409, "answered");
    },
    async run(_, d) {
      await hold(d, await workOn(d));
      return "Paused. It keeps its place.";
    },
  },
  // "resume" is the act that wakes a paused community (./coveracts.ts).
  "resume-run": {
    label: "Resume",
    input: Resume,
    where: "a paused piece of work",
    // With new words it's a new ask. Without, it's what was already said yes to, with what's left of it.
    needs: (i) => (i.words ? "yes" : "nothing"),
    then: "It goes on from where it stopped.",
    undo: "Pause it again.",
    shows: (i) => ["Resume it", Resume.parse(i).words].filter(Boolean).join("\n\n"),
    async check(i, d) {
      const r = await steerable(d);
      if (r.status !== "paused") throw new GtmError("It isn't paused.", 409, "invalid");
      // An agent can't undo somebody else's pause.
      if (!Resume.parse(i).words && !d.person && r.pausedBy !== d.key) throw new GtmError("Only the person, or whoever paused it, can resume it.", 403, "not_allowed");
    },
    async run(i, d) {
      const { words } = Resume.parse(i);
      let r = await workOn(d);
      if (r.status !== "paused") throw new GtmError("It isn't paused.", 409, "invalid");
      await halt(d, r.id);
      r = words ? await d.gtm.requests.tell(r.id, words) : r;
      if (words) await afresh(d, r);
      await d.gtm.requests.reopen(r.id);
      return go(d, r.id);
    },
  },
  redirect: {
    label: "Redirect",
    input: New,
    where: "a piece of work",
    then: "It drops what it's doing and carries on with your new words, knowing everything it did.",
    undo: "Redirect it again, or stop it.",
    shows: (i) => `Redirect it\n\n${New.parse(i).words}`,
    check: async (_, d) => { await steerable(d); },
    async run(i, d) {
      const { words } = New.parse(i);
      let r = await workOn(d);
      // An agent that connected can't be interrupted from here: it hears at its next step.
      if (r.status === "running" && r.holder && !quiet(r)) {
        await d.gtm.requests.tell(r.id, words);
        return `${r.agent} hears that at its next step.`;
      }
      r = await hold(d, r);
      await d.gtm.requests.tell(r.id, words);
      await afresh(d, r);
      await d.gtm.requests.reopen(r.id);
      return go(d, r.id);
    },
  },
  "fork-run": {
    label: "Fork this run",
    input: New,
    where: "a piece of work",
    then: "A second run starts from the same point with your words. The first carries on.",
    undo: "Stop the second.",
    shows: (i) => `A second run from here\n\n${New.parse(i).words}`,
    check: async (_, d) => { await steerable(d); },
    async run(i, d) {
      const b = await d.gtm.requests.branch((await workOn(d)).id, New.parse(i).words);
      return `Forked to ${workAt(d, b.id)}. ${await go(d, b.id)}`;
    },
  },
  delegate: {
    label: "Delegate",
    input: To,
    where: "a piece of work",
    then: "It stops with whoever has it and goes to the agent you name, with its steps so far.",
    undo: "Delegate it back.",
    shows: (i) => `Give it to ${To.parse(i).to === "anyone" ? "whoever connects next" : To.parse(i).to}.`,
    async check(i, d) {
      const r = await steerable(d);
      if (r.status === "done") throw new GtmError("It's finished. Redirect or fork it to go on.", 409, "answered");
      if (await madeByIt(d, r, To.parse(i).to)) throw new GtmError(`${To.parse(i).to} made what this checks, so somebody else has to check it.`, 409, "invalid");
    },
    async run(i, d) {
      const { to } = To.parse(i);
      const r = await hold(d, await workOn(d));
      await d.gtm.requests.give(r.id, to);
      await afresh(d, r);
      await d.gtm.requests.reopen(r.id);
      return go(d, r.id);
    },
  },
  "take-work": {
    label: "Take this work",
    input: Nothing,
    where: "a piece of work nobody has",
    needs: "nothing",
    then: "It's yours, with the whole brief. Report as you go, then hand it in.",
    undo: "Say nothing for an hour and it goes back.",
    shows: () => "Take this work",
    check: async (_, d) => { await takeable(d); },
    async run(_, d) {
      const r = await workOn(d);
      const took = await d.gtm.requests.take(r.id, d.key, d.by.name);
      if (!took) throw new GtmError("Somebody else just took it.", 409, "taken");
      await d.gtm.requests.addStep(r.id, `${d.by.name} took it`, { kind: "result" });
      return takenBrief({ at: workAt(d, r.id), instruction: took.instruction, steps: took.steps, words: took.words ?? "" });
    },
  },
  step: {
    label: "Report a step",
    input: Step,
    where: "work you took",
    needs: "nothing",
    then: "It shows where the person is watching, and the work stays yours for another hour.",
    undo: null,
    shows: (i) => Step.parse(i).says,
    check: async (_, d) => { await mine(d); },
    async run(i, d) {
      const x = Step.parse(i);
      const r = await mine(d);
      await d.gtm.requests.progress(r.id, x.says, { kind: x.kind, tool: x.tool, input: x.input, output: x.output, outside: x.outside });
      await d.gtm.requests.heard(r.id);
      if (x.made.length) await d.gtm.requests.made(r.id, x.made.map((at) => ({ at, says: x.says })));
      if (x.cost !== undefined || x.tokens !== undefined) await d.gtm.requests.spent(r.id, { costUsd: x.cost ?? null, durationMs: null, model: r.model, tokens: x.tokens ?? null });
      return r.words ? `Noted. What the person has said since, newest last: ${r.words}` : "Noted.";
    },
  },
  "hand-in": {
    label: "Hand it in",
    input: HandIn,
    where: "work you took",
    needs: "nothing",
    then: "The person reads your answer beside your steps. Anything that reaches someone still waits for their yes.",
    undo: null,
    shows: (i) => HandIn.parse(i).answer,
    check: async (_, d) => { await mine(d); },
    async run(i, d) {
      const x = HandIn.parse(i);
      const r = await mine(d);
      if (x.cost !== undefined || x.tokens !== undefined) await d.gtm.requests.spent(r.id, { costUsd: x.cost ?? null, durationMs: null, model: r.model, tokens: x.tokens ?? null });
      // Let go of it, so going on with it later doesn't wait on an agent that has left.
      await d.gtm.requests.keep(r.id, { holder: "" });
      if (x.failed) await d.gtm.requests.fail(r.id, x.answer);
      else await d.gtm.requests.resolve(r.id, x.answer.slice(0, 1000));
      return "Handed in.";
    },
  },
  watch: {
    label: VERBS.watch.label,
    input: Watch,
    where: "a product, or anything in it",
    needs: (i) => (i.how ? "yes" : "nothing"),
    then: "A loop that watches it is drawn and left off. Nothing runs until you turn it on.",
    undo: "Put the loop away.",
    shows: (i) => ((x) => [`Watch ${x.what || "it"} every ${x.every}.`, x.how].filter(Boolean).join("\n\n"))(Watch.parse(i)),
    async run(i, d) {
      const x = Watch.parse(i);
      const what = watchWords(x, d.on, d.space);
      const { FLOW_ACTS, readFlows } = await import("./flows.ts");
      // Judging what counts is the drawing agent's job, the same way anything said in words is drawn.
      if (x.how) return (FLOW_ACTS.describe as Act).run({ words: `Watch ${what}, every ${x.every}: ${x.how}`.slice(0, 500) }, { ...d, on: d.space });
      const flows = await readFlows(d.gtm, d.space);
      const base = `watch-${what.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "")}`;
      const id = [base, ...Array.from({ length: 50 }, (_, n) => `${base}-${n + 2}`)].find((c) => !flows.some((f) => f.id === c)) ?? `${base}-${newId().slice(0, 6).toLowerCase()}`;
      const sort = x.every === "week" ? "week" : "day";
      const text = writeFlow({
        dir: "LR",
        boxes: [
          { id: "s", kind: "signal", title: `A new ${sort === "week" ? "week" : "morning"}`, val: null, sort },
          { id: "w", kind: "agent", title: "Watcher", val: null, job: `Look at ${what} and say what changed since last time`, when: "as they come", asks: false },
          { id: "n", kind: "note", title: "You read what changed", val: null },
        ],
        links: [{ a: "s", b: "w", rate: null, guess: false, rule: null, tie: false }, { a: "w", b: "n", rate: null, guess: false, rule: null, tie: false }],
      });
      // Kept as a drawing anyone asked for, so it's read, changed and turned on like every other.
      const input = { id, name: `Watch ${what}`.slice(0, 60), text };
      await (FLOW_ACTS.draw as Act).check?.(input, { ...d, on: d.space });
      const by = { key: d.key, who: d.by, publicKey: "", reads: d.reads, speaks: [d.space], people: [] };
      const { seq } = await d.gtm.statements.keep(by, { id: newId(), space: d.space, is: "want", act: "draw", on: d.space, input }, localDay());
      await d.gtm.statements.settle(seq, { yes: true, by: d.by.name, digest: "", state: "done" });
      const says = `It's drawn and off: ${addressOf(d.space, "flow", id)}. Turn it on when you want it.`;
      await d.gtm.statements.became(seq, "done", says);
      return says;
    },
  },
};
export const verbOf = (s: string): Verb | null => (isVerb(s) ? s : null);
