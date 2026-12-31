// An approach's life (docs/adr/0053): paused and resumed, stopped, kept running beside others, taken
// into the business whole or in part, and two combined. Wanting, trying an idea and branching a version
// are acts already (ideas.ts, acts.ts). What may follow what is one table (src/core/forks.ts).

import { z } from "zod";
import { PART_WORDS, PARTS, proofOf, proofWords, refused, takingWords, type Change, type Life, type Part, type Taking } from "../core/forks.ts";
import { forkAsk } from "../core/ideas.ts";
import { fillPrefix, jobKey, parseJob } from "../core/lists.ts";
import { priceIn } from "../core/saidact.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act, Doing } from "./acts.ts";
import { cardOf, record } from "./carry.ts";
import { lifeAt, readBusiness, turnsIn } from "./forks.ts";
import { dayIsSpent, readThinking, send, type IdeaRead } from "./ideas.ts";
import { plainAddress } from "./said.ts";

const Fork = z.strictObject({
  how: z.string().trim().max(1000).default("").describe("What to vary, or leave out, in your own words. Left empty, agents choose").meta({ title: "What to change" }),
  ways: z.number().int().min(1).max(5).default(3).describe("How many different ways").meta({ title: "How many ways" }),
});
const Stop = z.strictObject({ why: z.string().trim().min(1).max(300).describe("Why it's stopped, so nobody brings it up again as new").meta({ title: "Why" }) });
const Nothing = z.strictObject({});
const Running = z.strictObject({ for: z.string().trim().min(3).max(200).describe("Who this one is for, so the others aren't judged against it").meta({ title: "Who it's for" }) });
const Take = z.strictObject({
  parts: z.array(z.enum(PARTS)).min(1).max(PARTS.length).optional().describe("Only these parts. Left out, all of it, and it becomes part of the business").meta({ title: "Which parts" }),
  why: z.string().trim().max(300).default(""),
  anyway: z.boolean().default(false).describe("Take a part even though the business changed it since this branched off"),
  others: z.enum(["leave", "stop"]).default("leave").describe("The other ways at the same goal: leave them going, or stop them because this one won").meta({ title: "The others" }),
});
const Combine = z.strictObject({
  with: z.string().min(1).max(600).describe("The other approach, by address"),
  name: z.string().trim().max(80).optional(),
  who: z.string().trim().max(200).optional().describe("Where they differ: who the combined one is for"),
  says: z.string().trim().max(400).optional().describe("Where they differ: what it is"),
  price: z.string().trim().max(80).optional().describe("Where they differ: what it costs"),
});

// ---- which one

export interface Approach {
  // The idea's address when it's an idea, the version's when it's only that.
  at: string;
  idea: IdeaRead | null;
  version: string | null;
  life: Life;
}
export const approachAt = async (d: Pick<Doing, "gtm" | "space">, on: string): Promise<Approach> => {
  const p = partsOfAddress(on);
  if (p.space === d.space && (p.kind === "idea" || (p.kind === "version" && p.id))) {
    const [t, turns] = await Promise.all([readThinking(d.gtm, d.space), turnsIn({ said: d.gtm.statements, product: d.space })]);
    const idea = t.ideas.find((i) => (p.kind === "idea" ? i.at === on : i.tried === on)) ?? null;
    if (idea || p.kind === "version") {
      const version = p.kind === "version" ? p.id : idea?.tried ? partsOfAddress(idea.tried).id : null;
      const b = version ? (await d.gtm.branches(d.space).catch(() => [])).find((x) => x.id === version) : undefined;
      if (p.kind === "version" && !b) throw new GtmError(`There's no version ${p.id}.`, 404, "not_found");
      const at = idea?.at ?? on;
      const said = lifeAt(turns, [at, version ? addressOf(d.space, "version", version) : null]);
      const gone = idea?.away ?? (b?.status === "killed" ? { why: "Stopped.", by: "" } : null);
      return { at, idea, version: b ? b.id : null, life: b?.status === "merged" ? { ...said, is: "taken" } : gone ? { ...said, is: "stopped", why: gone.why, by: gone.by } : said };
    }
  }
  throw new GtmError("Say which approach, in `on`: an idea or a version.", 404, "not_found");
};
const branchAt = async (d: Doing, id: string | null) => (id ? ((await d.gtm.branches(d.space)).find((b) => b.id === id) ?? null) : null);
// The approach, if this can be done to it now.
const able = async (d: Doing, change: Change, on = d.on ?? ""): Promise<Approach> => {
  const a = await approachAt(d, on);
  if ((await branchAt(d, a.version))?.main) throw new GtmError("That's what the business is now. Branch from it instead.", 422, "invalid");
  const why = refused(a.life.is, change);
  if (why) throw new GtmError(why, 409, "invalid");
  return a;
};

// ---- its searches and agents

// Its search for people and whatever is running for it. Pausing holds each run where it is (the same
// hold a run can be given on its own); stopping ends them.
const runsFor = async (d: Doing, a: Approach, card: string | undefined) => {
  const ats = [a.at, ...(a.version ? [addressOf(d.space, "version", a.version)] : [])];
  return (await d.gtm.requests.list(d.space)).filter((r) => (r.status === "running" || r.status === "open" || r.status === "paused") && (a.idea?.work.includes(r.id) || (card && r.instruction.startsWith(fillPrefix(card))) || ats.some((x) => r.instruction.includes(x))));
};
const rest = async (d: Doing, a: Approach, how: "hold" | "end"): Promise<{ runs: number[]; every: string | null }> => {
  const card = (await branchAt(d, a.version))?.finding?.card;
  let every: string | null = null;
  if (card) {
    const job = parseJob((await d.gtm.activity.settings(d.space, jobKey(card))).get(jobKey(card)) ?? null);
    every = job?.on ? job.every : null;
    await d.gtm.setJob(d.space, card, null);
  }
  const runs: number[] = [];
  for (const r of await runsFor(d, a, card)) {
    // One a person had paused already isn't this pause's to start again.
    if (how === "hold" && r.status === "paused") continue;
    d.runner?.stop(r.id);
    await (how === "hold" ? d.gtm.requests.pause(r.id, d.key) : d.gtm.requests.cancel(r.id)).then(() => runs.push(r.id), () => undefined);
  }
  return { runs, every };
};
// What the last pause of it stopped, from the line it left.
const stoppedBy = async (d: Doing, a: Approach): Promise<{ runs: number[]; every: string | null }> => {
  const ats = [a.at, a.version ? addressOf(d.space, "version", a.version) : a.at];
  const wants = (await d.gtm.statements.wants(d.space, ["pause-fork"])).filter((k) => k.s.is === "want" && ats.includes(k.s.on ?? ""));
  const says = (await d.gtm.statements.settledBy(wants.map((k) => k.seq))).get(wants[0]?.seq ?? 0)?.says ?? "";
  return { runs: [...says.matchAll(/\/work\/(\d+)/g)].map((m) => Number(m[1])), every: /search for people, every (\w+)/.exec(says)?.[1] ?? null };
};
// Opens a held run again, and starts it where an agent can be started from here.
const again = async (d: Doing, id: number): Promise<string> => {
  const had = await d.gtm.requests.get(id).catch(() => null);
  if (had?.product !== d.space || had.status !== "paused") return "";
  const r = await d.gtm.requests.reopen(id);
  const at = addressOf(d.space, "work", String(id));
  if (r.status === "running") return `${at} goes on with whoever has it.`;
  if (!d.runner) return `${at} waits for the next agent that connects.`;
  const spent = await dayIsSpent(d, at);
  if (spent) return spent;
  await d.runner.run(r, await d.gtm.truth.repoOf(d.space));
  return `${d.runner.name} started: ${at}.`;
};

// Asking for work on it waits while it's paused, stopped or already the business.
export const heldWhileAside = (acts: Record<string, Act>): Record<string, Act> =>
  Object.fromEntries(Object.entries(acts).map(([id, act]) => [id, {
    ...act,
    async check(i: Record<string, unknown>, d: Doing) {
      await act.check?.(i, d);
      const kind = partsOfAddress(d.on ?? "").kind;
      if (kind !== "idea" && kind !== "version") return;
      const a = await approachAt(d, d.on ?? "").catch(() => null);
      const why = a && a.life.is !== "taken" ? refused(a.life.is, "work") : null;
      if (why) throw new GtmError(why, 409, "invalid");
    },
  }]));

// ---- taking it in

// A price is taken in as a price: the amount out of what was written, never a sentence about it.
const priceOf = (said: string, says: string): string => priceIn(said) || (said.length <= 30 ? said : "") || priceIn(says);
const theirsOf = async (d: Doing, a: Approach): Promise<Partial<Record<Part, string>> | undefined> =>
  a.version ? undefined : { promise: a.idea?.says ?? "", buyer: a.idea?.who ?? "", price: priceOf(a.idea?.price ?? "", a.idea?.says ?? "") };
const taking = async (d: Doing, x: z.output<typeof Take>): Promise<{ a: Approach; takes: Taking[] }> => {
  const a = await able(d, "take-in");
  const all = await d.gtm.truth.takings(d.space, a.version, await theirsOf(d, a));
  if (!all.length) throw new GtmError("Nothing in it differs from the business now.", 409, "invalid");
  for (const part of x.parts ?? []) if (!all.some((t) => t.part === part)) throw new GtmError(`It doesn't change ${PART_WORDS[part]}. What it changes: ${all.map((t) => t.part).join(", ")}.`, 400, "invalid");
  const takes = x.parts ? all.filter((t) => x.parts?.includes(t.part)) : all;
  const clash = takes.filter((t) => t.conflict);
  if (clash.length && !x.anyway) throw new GtmError(`${clash.map(takingWords).join(". ")}. Take the other parts alone, or say \`anyway\`.`, 409, "changed");
  return { a, takes };
};

export const FORK_ACTS: Record<string, Act> = {
  "fork-idea": {
    label: "Fork it",
    input: Fork,
    where: "an idea",
    then: "An agent brings different versions of it, each a fork of this one, inside the day's budget. Nothing goes out.",
    undo: "Stop it any time.",
    shows: (i) => ((x) => [`Different versions of it, ${x.ways} of them.`, x.how].filter(Boolean).join("\n\n"))(Fork.parse(i)),
    async check(_, d) {
      if (partsOfAddress(d.on ?? "").kind === "version") throw new GtmError("Fork a version by branching it: change its buyer, promise or price.", 409, "invalid");
      await able(d, "branch");
    },
    async run(i, d) {
      const x = Fork.parse(i);
      const { idea } = await able(d, "branch");
      if (!idea) throw new GtmError("Say which idea, in `on`.", 404, "not_found");
      return send(d, forkAsk(d.space, idea.at, idea.name, idea.says, x.ways, x.how), `Fork it: ${idea.name}`);
    },
  },
  "pause-fork": {
    label: "Pause it",
    input: Nothing,
    where: "an approach: an idea or a version",
    then: "Its search for people and anything running for it stop. Nothing is lost, and resuming starts them again.",
    undo: "Resume it.",
    shows: () => "Pause this approach",
    check: async (_, d) => { await able(d, "pause"); },
    async run(_, d) {
      const { runs, every } = await rest(d, await able(d, "pause"), "hold");
      const going = [...(every ? [`the search for people, every ${every}`] : []), ...runs.map((id) => addressOf(d.space, "work", String(id)))];
      return going.length ? `Paused. Starts again when you resume it: ${going.join("; ")}.` : "Paused. Nothing was running for it.";
    },
  },
  "resume-fork": {
    label: "Resume it",
    input: Nothing,
    where: "a paused approach",
    then: "What the pause stopped starts again, inside the day's budget.",
    undo: "Pause it again.",
    shows: () => "Resume this approach",
    check: async (_, d) => { await able(d, "resume"); },
    async run(_, d) {
      const a = await able(d, "resume");
      const was = await stoppedBy(d, a);
      const card = (await branchAt(d, a.version))?.finding?.card;
      if (card && was.every) await d.gtm.setJob(d.space, card, { on: true, every: was.every as "day" });
      const back: string[] = [];
      for (const id of was.runs) back.push(await again(d, id));
      return [`Going again.`, card && was.every ? "The search for people is back on." : "", ...back].filter(Boolean).join(" ");
    },
  },
  "stop-fork": {
    label: "Stop it here",
    input: Stop,
    where: "an approach: an idea or a version",
    ahead: false,
    then: "The approach ends here, with why. Its search for people stops, and so does anything running for it. What came back stays.",
    undo: "Bring it back.",
    shows: (i) => `Stop this approach.\n\n${Stop.parse(i).why}`,
    check: async (_, d) => { await able(d, "stop"); },
    async run(_, d) {
      await rest(d, await able(d, "stop"), "end");
      return "Stopped here.";
    },
  },
  "keep-running": {
    label: "Keep it running",
    input: Running,
    where: "an approach",
    then: "It runs beside the others for good, for who you say. It isn't asked to win or lose.",
    undo: "Stop it, or say who it's for again.",
    shows: (i) => `Keep this running, for ${Running.parse(i).for}`,
    check: async (_, d) => { await able(d, "keep-running"); },
    async run(i, d) {
      await able(d, "keep-running");
      return `It stays running, for ${Running.parse(i).for}.`;
    },
  },
  "take-in": {
    label: "Take it in",
    input: Take,
    covers: ["post branches/:page/merge"],
    where: "an approach",
    ahead: false,
    then: "What it says becomes what the business says: all of it, or the parts you choose. No payment is needed, and what's proven and what isn't is said. Anything it makes public still needs its own yes.",
    undo: "The product file's git history has it as it was.",
    shows: (i) => ((x) => [x.parts ? `Take into the business: ${x.parts.map((p) => PART_WORDS[p]).join(", ")}.` : "Take this into the business.", x.others === "stop" ? "Stop the other ways at the same goal." : "", x.anyway ? "Even where the business changed since." : "", x.why].filter(Boolean).join("\n\n"))(Take.parse(i)),
    check: async (i, d) => { await taking(d, Take.parse(i)); },
    async run(i, d) {
      const x = Take.parse(i);
      const { a, takes } = await taking(d, x);
      const node = (await readBusiness({ gtm: d.gtm, said: d.gtm.statements, product: d.space, from: { key: "tract", who: { name: "Tract", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null }, happened: () => Promise.reject(new Error("not read here")), memo: new Map() }, d.space)).nodes.find((n) => n.at === a.at);
      const proof = proofWords(node?.proof ?? proofOf([]));
      if (a.version) await d.gtm.mergeBranch(d.space, a.version, x.why, x.parts);
      else await d.gtm.truth.takeWords(d.space, Object.fromEntries(takes.map((t) => [t.part, t.theirs])));
      let ended = 0;
      if (x.others === "stop" && a.idea?.goal) {
        const others = (await readThinking(d.gtm, d.space)).ideas.filter((o) => o.goal === a.idea?.goal && o.at !== a.at && !o.away);
        for (const o of others) {
          const b = await approachAt(d, o.at);
          if (refused(b.life.is, "stop")) continue;
          await rest(d, b, "end");
          await record(d, "stop-fork", o.at, { why: `Kept “${a.idea.name.slice(0, 60)}” instead.` });
          ended++;
        }
      }
      return [`Taken in. ${takes.map(takingWords).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(". ")}.`, proof, x.parts ? "The rest of it goes on." : "", ended ? `The other ${ended === 1 ? "one has" : `${ended} have`} stopped.` : ""].filter(Boolean).join(" ").slice(0, 1000);
    },
  },
  combine: {
    label: "Combine two",
    input: Combine,
    where: "an approach, with the other in `with`",
    needs: "nothing",
    then: "A new approach made of both is put beside them. Both stay as they are, and nothing starts.",
    undo: "Put it away.",
    shows: (i) => `Combine with ${Combine.parse(i).with}`,
    check: async (i, d) => { await combined(d, Combine.parse(i)); },
    async run(i, d) {
      const x = Combine.parse(i);
      const idea = await combined(d, x);
      const seq = await record(d, "idea", (await approachAt(d, d.on ?? "")).at, idea);
      return `“${idea.name}” is made of both: ${addressOf(d.space, "idea", String(seq))}. Both of them stay as they are.`;
    },
  },
};

// One approach out of two. Where both say something different, the person says which.
const combined = async (d: Doing, x: z.output<typeof Combine>) => {
  const a = await able(d, "combine");
  const b = await able(d, "combine", plainAddress(x.with));
  if (a.at === b.at) throw new GtmError("Combining takes two different ones.", 400, "invalid");
  const [p, q] = await Promise.all([cardOf(d.gtm, a.at), cardOf(d.gtm, b.at)]);
  const clash: string[] = [];
  const one = (k: "who" | "says" | "price", what: string): string => {
    if (x[k]) return x[k];
    if (p[k] && q[k] && p[k] !== q[k]) clash.push(`${what}: “${p[k]}” or “${q[k]}”`);
    return p[k] || q[k];
  };
  const [who, says, price] = [one("who", "Who it's for"), one("says", "What it is"), one("price", "The price")];
  if (clash.length) throw new GtmError(`They differ. ${clash.join(". ")}. Say which the combined one is.`, 409, "invalid");
  const both = (k: "pays" | "wrong_if") => [...new Set([p[k], q[k]].filter(Boolean))].join(" ").slice(0, 300);
  const name = (x.name || `${p.name} + ${q.name}`).slice(0, 80);
  if ((await readThinking(d.gtm, d.space)).ideas.some((o) => o.name.toLowerCase() === name.toLowerCase())) throw new GtmError(`There's already one called “${name}”. Give this another name.`, 409, "invalid");
  return { name, says: says || name, who: who || "Not said yet", pays: both("pays"), wrong_if: both("wrong_if"), ...(price ? { price } : {}) };
};

// Bringing back is only for what's stopped.
export const bringBackOnlyStopped = (act: Act): Act => ({
  ...act,
  async check(i, d) {
    const kind = partsOfAddress(d.on ?? "").kind;
    if (kind === "idea" || kind === "version") {
      const a = await approachAt(d, d.on ?? "").catch(() => null);
      if (a && a.life.is !== "stopped") throw new GtmError(refused(a.life.is, "bring-back") ?? "It isn't stopped.", 409, "invalid");
    }
    await act.check?.(i, d);
  },
});
