// What's done with an objective (src/core/objectives.ts, docs/adr/0054): change it, pick it up so no
// other agent does it twice, hand it off with what's known, and move money between them. Nothing has a
// table: each is a statement, replayed by ./ideas.ts.

import { z } from "zod";
import { fullDay } from "../core/dates.ts";
import { inLine, moveWords, onIt, taken, waitsOn, type Side } from "../core/objectives.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { Address } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act, Doing } from "./acts.ts";
import { readHanded } from "./handover.ts";
import { PARTS, readThinking, readThinkingMany, type GoalRead, type IdeaRead } from "./ideas.ts";
import { allows, plainAddress } from "./said.ts";

const Note = z.string().trim().max(1000);
export const SetGoal = z
  .strictObject({
    goal: z.string().trim().min(1).max(1000).optional().describe("New words for it"),
    measure: PARTS.measure.unwrap().nullable().optional(),
    due: PARTS.due.unwrap().nullable().optional(),
    money: PARTS.money.unwrap().nullable().optional(),
    order: PARTS.order.unwrap().nullable().optional(),
    waits: PARTS.waits,
    across: PARTS.across,
    state: z.enum(["open", "paused", "done"]).optional(),
    why: z.string().trim().max(300).optional().describe("Why it's paused or done"),
  })
  .refine((x) => Object.entries(x).some(([k, v]) => k !== "why" && v !== undefined), "Say what changes");
const PickUp = z.strictObject({ hours: z.number().min(0.25).max(72).optional().describe("How long you'll hold it without asking again. Left out: 4") });
const HandOff = z.strictObject({ note: Note.default("").describe("What's done, what's left, and where to look: whoever picks it up reads this"), to: z.string().trim().min(1).max(60).optional().describe("The agent or person it's for, by name") });
const Move = z.strictObject({
  from: z.string().min(1).max(600).describe("The goal or idea it comes from; for agents' money a day, the business"),
  to: z.string().min(1).max(600),
  money: z.number().positive().max(1_000_000_000).optional().describe("Dollars of the goal's money").meta({ title: "Dollars" }),
  daily: z.number().positive().max(100_000).optional().describe("Or dollars a day of agent money, between two businesses").meta({ title: "Agent dollars a day" }),
  try: z.boolean().optional().describe("Only say what each would give up. Nothing moves"),
});
const Of = z.strictObject({ of: z.string().min(1).max(600).describe("The address of the change to many at once") });

const goalsIn = async (d: Doing, mine = false): Promise<GoalRead[]> => (await readThinking(d.gtm, d.space, mine ? d.seq : null)).goals;
const goalOn = async (d: Doing): Promise<GoalRead> => {
  const on = partsOfAddress(plainAddress(d.on ?? ""));
  if (on.kind === "goal" && on.id.startsWith("aim-")) throw new GtmError("That one is the business's aim. Change it with `aim`, or make an objective of it with `set-goal`.", 409, "invalid");
  const g = (await goalsIn(d)).find((x) => x.at === plainAddress(d.on ?? ""));
  if (!g) throw new GtmError(`Say which goal, in \`on\`: ${addressOf(d.space, "goal", "…")}.`, 404, "not_found");
  return g;
};
const heldWords = (g: GoalRead, h: { name: string; until: number }): string => `${h.name} has “${g.says.slice(0, 80)}” until ${new Date(h.until).toISOString().slice(0, 16).replace("T", " ")} UTC. Take another one, or ask them to hand it off.`;

// The ones somebody could start now, next first.
export const open = (goals: GoalRead[], key: string, name: string, now = Date.now()): GoalRead[] => {
  const done = new Set(goals.filter((g) => g.phase === "done").map((g) => g.at));
  return goals.filter((g) => !g.away && g.phase === "open" && !taken(g, key, name, now) && !onIt(g, now) && !waitsOn(g, (w) => done.has(w)).length).sort(inLine);
};

const pickUpRun = async (d: Doing): Promise<string> => {
  const named = partsOfAddress(d.on ?? "").kind === "goal" ? plainAddress(d.on ?? "") : null;
  const mine = (g: GoalRead) => g.holder?.key === d.key;
  if (named) {
    const g = (await goalsIn(d, true)).find((x) => x.at === named);
    if (!g) throw new GtmError("That goal isn't here.", 404, "not_found");
    if (!mine(g)) throw new GtmError(g.holder ? heldWords(g, g.holder) : `It's ${g.phase === "open" ? "kept for somebody else" : g.phase}.`, 409, "not_allowed");
    return `It's yours: ${g.at}.${g.notes.length ? ` Left for you: ${g.notes.slice(-3).map((n) => `${n.by}: ${n.note}`).join(" ")}` : ""}`;
  }
  // The next one nobody has. Said first, then checked: somebody reaching at the same moment sees it.
  for (const next of open(await goalsIn(d), d.key, d.by.name).slice(0, 10)) {
    if (d.seq === null) break;
    await d.gtm.statements.became(d.seq, "started", `It's yours: ${next.at}.`);
    const g = (await goalsIn(d, true)).find((x) => x.at === next.at);
    if (g && mine(g)) return `It's yours: ${g.at}. ${g.says.slice(0, 300)}${g.notes.length ? ` Left for you: ${g.notes.slice(-3).map((n) => `${n.by}: ${n.note}`).join(" ")}` : ""}`;
  }
  throw new GtmError("Nothing here is free to pick up: all of it is taken, waiting, paused or done.", 404, "not_found");
};

// ---- moving money

interface End {
  at: Address;
  space: string;
  x: GoalRead | IdeaRead;
}
// Whether they may read it is checked when it's asked: once a person has said yes, it's run with no reads of its own.
const end = async (d: Doing, at: string, asking: boolean): Promise<End> => {
  const p = partsOfAddress(plainAddress(at));
  if ((p.kind !== "goal" && p.kind !== "idea") || (asking && !allows(d.reads, p.space))) throw new GtmError("Money moves between goals and ideas, by their addresses.", 400, "invalid");
  const t = (await readThinkingMany(d.gtm, [p.space])).get(p.space);
  const x = [...(t?.goals ?? []), ...(t?.ideas ?? [])].find((y) => y.at === plainAddress(at));
  if (!x || x.away) throw new GtmError(`Nothing to move money ${x ? "to or from: it was put away" : "there"}: ${at}.`, 404, "not_found");
  return { at: x.at, space: p.space, x };
};
const nameOfEnd = (e: End): string => ("says" in e.x && "phase" in e.x ? e.x.says : e.x.name).slice(0, 80);
// What each gives up, read now.
const sides = async (d: Doing, i: z.infer<typeof Move>, asking = false): Promise<{ from: End; to: End; words: string[] }> => {
  if (i.daily !== undefined) return daily(d, i, asking);
  const [from, to] = [await end(d, i.from, asking), await end(d, i.to, asking)];
  if (from.at === to.at) throw new GtmError("From and to are the same.", 400, "invalid");
  // From the everything space it can cross businesses; said in one, it stays in it.
  if (d.space !== "~" && (from.space !== d.space || to.space !== d.space)) throw new GtmError('Between businesses, ask in the space "~".', 400, "invalid");
  const goals = (await readThinking(d.gtm, from.space)).goals;
  const handed = await readHanded(d.gtm, from.space, goals);
  for (const [e, h] of [[from, handed.get(from.at)], [to, to.space === from.space ? handed.get(to.at) : undefined]] as const)
    if (h && h.is !== "stopped") throw new GtmError(`“${nameOfEnd(e)}” was handed over with a limit a person signed. Hand it over again to change it.`, 409, "not_allowed");
  const side = (e: End): Side => ({ name: nameOfEnd(e), money: e.x.money ?? 0, spent: 0, due: "due" in e.x && e.x.due ? fullDay(e.x.due) : null });
  const amount = i.money ?? 0;
  if (side(from).money < amount) throw new GtmError(`“${nameOfEnd(from)}” has $${side(from).money}, less than $${amount}.`, 400, "invalid");
  return { from, to, words: moveWords(side(from), side(to), amount) };
};
const daily = async (d: Doing, i: z.infer<typeof Move>, asking: boolean): Promise<{ from: End; to: End; words: string[] }> => {
  const [from, to] = [partsOfAddress(plainAddress(i.from)), partsOfAddress(plainAddress(i.to))];
  if (d.space !== "~") throw new GtmError('Agent money moves between businesses: ask in the space "~".', 400, "invalid");
  const known = new Set((await d.gtm.truth.list()).map((p) => p.id));
  for (const p of [from, to]) if (p.kind || !known.has(p.space) || (asking && !allows(d.reads, p.space))) throw new GtmError("For agent money a day, `from` and `to` are businesses.", 400, "invalid");
  const by = await d.gtm.budget.shares();
  const [a, b] = [by[from.space] ?? 0, by[to.space] ?? 0];
  if (a < (i.daily ?? 0)) throw new GtmError(`${from.space} has $${a.toFixed(2)} a day set aside, less than $${(i.daily ?? 0).toFixed(2)}.`, 400, "invalid");
  const blankEnd = (space: string): End => ({ at: addressOf(space), space, x: null as never });
  return { from: blankEnd(from.space), to: blankEnd(to.space), words: [`${from.space} goes from $${a.toFixed(2)} to $${(a - (i.daily ?? 0)).toFixed(2)} a day of agent work: it gives up $${(i.daily ?? 0).toFixed(2)} a day.`, `${to.space} goes from $${b.toFixed(2)} to $${(b + (i.daily ?? 0)).toFixed(2)} a day.`] };
};

export const OBJECTIVE_ACTS: Record<string, Act> = {
  "set-goal": {
    label: "Change a goal",
    input: SetGoal,
    where: "a goal; on an idea, only its money and order",
    needs: "nothing",
    then: "It changes for everyone. Paused or done, whoever had it lets go.",
    undo: "Change it back.",
    shows: (i) => Object.entries(i).map(([k, v]) => `${k}: ${v === null ? "nothing" : Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v as string | number | boolean)}`).join("\n"),
    async check(i, d) {
      const x = SetGoal.parse(i);
      if (partsOfAddress(d.on ?? "").kind === "idea") {
        if (Object.keys(x).some((k) => k !== "money" && k !== "order")) throw new GtmError("On an idea, only its money and order change.", 400, "invalid");
        const at = plainAddress(d.on ?? "");
        if (!(await readThinking(d.gtm, d.space)).ideas.some((y) => y.at === at)) throw new GtmError("That idea isn't here.", 404, "not_found");
        return;
      }
      const g = await goalOn(d);
      if (x.money !== undefined && (await readHanded(d.gtm, d.space, [g])).get(g.at)?.is === "going") throw new GtmError("It was handed over with a limit a person signed. Hand it over again to change its money.", 409, "not_allowed");
      const no = (x.across ?? []).find((p) => !allows(d.reads, p));
      if (no) throw new GtmError(`There's no ${no} here.`, 404, "not_found");
    },
    run: async () => "Changed.",
  },
  "pick-up": {
    label: "Pick it up",
    input: PickUp,
    where: "a goal, or a business for the next one nobody has",
    needs: "nothing",
    then: "It's yours for a few hours: nobody else can pick it up. Ask again to keep it longer.",
    undo: "Hand it off.",
    shows: () => "Pick it up",
    async check(_, d) {
      if (partsOfAddress(d.on ?? "").kind !== "goal") return;
      const g = await goalOn(d);
      if (g.away || g.phase !== "open") throw new GtmError(`It's ${g.away ? "put away" : g.phase}. Change its state first.`, 409, "invalid");
      const by = taken(g, d.key, d.by.name, Date.now());
      if (by) throw new GtmError(heldWords(g, by), 409, "not_allowed");
    },
    run: (_, d) => pickUpRun(d),
  },
  "hand-off": {
    label: "Hand it off",
    input: HandOff,
    where: "a goal you have",
    needs: "nothing",
    then: "You let go of it, and your note is kept for whoever picks it up next.",
    undo: "Pick it up again.",
    shows: (i) => HandOff.parse(i).note || "Hand it off",
    async check(_, d) {
      const g = await goalOn(d);
      const h = onIt(g, Date.now());
      if (h && h.key !== d.key && !d.person) throw new GtmError(heldWords(g, h), 409, "not_allowed");
    },
    run: async (i) => (HandOff.parse(i).to ? `Handed to ${HandOff.parse(i).to}.` : "Handed off."),
  },
  move: {
    label: "Move money",
    input: Move.refine((m) => (m.money === undefined) !== (m.daily === undefined), "Give `money` or `daily`: one of the two"),
    where: "~ or a business: between goals and ideas, or agent money a day between businesses",
    // Money is the person's to move. Only asking what it would cost is free.
    needs: (i) => (i.try ? "nothing" : "yes"),
    then: "What one gets, the other gives up.",
    undo: "Move it back.",
    shows: (i) => ((x) => (x.daily === undefined ? `Move $${x.money} from ${x.from} to ${x.to}. The first gives up $${x.money} of its money.` : `Move $${x.daily} a day of agent money from ${x.from} to ${x.to}.`))(Move.parse(i)),
    async check(i, d) {
      await sides(d, Move.parse(i), true);
    },
    async run(i, d) {
      const x = Move.parse(i);
      // Asking only what it would cost runs it at once, as whoever asked.
      const s = await sides(d, x, x.try === true);
      if (x.try) return `If moved: ${s.words.join(" ")}`;
      if (x.daily !== undefined) {
        const by = await d.gtm.budget.shares();
        await d.gtm.budget.setShare(s.from.space, Math.round(((by[s.from.space] ?? 0) - x.daily) * 100) / 100);
        await d.gtm.budget.setShare(s.to.space, Math.round(((by[s.to.space] ?? 0) + x.daily) * 100) / 100);
      }
      return s.words.join(" ");
    },
  },
  "undo-each": {
    label: "Undo a change to many",
    input: Of,
    where: "~ or a business",
    needs: "nothing",
    then: "Every row that change made goes back together. What was changed since stays.",
    undo: "Make the change again.",
    shows: (i) => `Undo ${Of.parse(i).of}`,
    async check(i, d) {
      const p = partsOfAddress(plainAddress(Of.parse(i).of));
      const k = p.kind === "said" && p.space === d.space ? await d.gtm.statements.one(p.space, Number(p.id)) : null;
      if (!k || k.s.is !== "want" || k.s.act !== "each") throw new GtmError("`of` is the address an earlier change to many gave.", 404, "not_found");
      if (k.key !== d.key && !d.person) throw new GtmError("Only whoever made it, or a person, can undo it.", 403, "not_allowed");
      const act = typeof k.s.input?.do === "string" ? k.s.input.do : "";
      if (!UNDOABLE.has(act)) throw new GtmError(`“${act}” can't be undone all at once: what it did is outside what's kept here.`, 409, "invalid");
    },
    run: async () => "Undone.",
  },
};
// Acts whose whole effect is replayed from what was said, so leaving them out undoes them.
export const UNDOABLE = new Set(["goal", "set-goal", "pick-up", "hand-off", "put-away", "bring-back", "idea", "evidence", "assume"]);
