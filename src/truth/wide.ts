// Going wide, written to the .tract file (docs/explorations/go-wide.md, items 3 and 5; the plan is pure, in
// src/core/wide.ts). One step makes a frame per kind of customer and drafts the angle per channel inside
// each, every piece its own copy with its own ref.
//
// A person's step lands as their own drafts; an agent's (draft_for_customers) only ever leaves suggestions,
// and its board change is one change in its run, kept or undone with the run. Either way the step is kept in
// `race_steps` with the board and copy as they were, so its undo takes the copy back too (src/truth/races.ts).
//
// Cutting a kind of customer and doubling down on the leader are the person's alone (no MCP tool does
// either, docs/adr/0001): a cut marks the frame cut (it stays, dimmed, out of the totals and the call), and
// double down drafts the next ten for the leader. Both are steps the same undo takes back.

import type { Architecture, BoardChange, Subject } from "../core/types.ts";
import { doubleDownPlan, widePlan, type WideInput, type WidePlan } from "../core/wide.ts";
import type { Totals, OutcomeKind } from "../core/outcomes.ts";
import { GtmError } from "../shared/errors.ts";
import { applyByAgent, readProduction, writeProduction } from "./architecture.ts";
import { assetHash } from "./assets.ts";
import { readDoc, updateDoc, type Tract } from "./files.ts";
import { recordStep, stepStamp, type RacePlace } from "./races.ts";

type Stored = Tract["assets"][string];
const plain = (a: Architecture): Architecture => JSON.parse(JSON.stringify(a)) as Architecture;
const bad = (e: unknown, code: string): GtmError => new GtmError(e instanceof Error ? e.message : String(e), 400, code);

export interface WideBy {
  // "you" for the person in the app; otherwise the agent's name.
  by: string;
  why: string;
  run?: string;
  settled?: boolean;
}
export interface WideResult {
  // The step to undo it.
  step: string;
  plan: WidePlan;
  change: BoardChange | null;
  said: string;
}

// Writes a plan's copy and board: the person's as drafts, an agent's as suggestions in its run.
const land = async (p: RacePlace, plan: WidePlan, before: Architecture, o: WideBy & { said: string; subjects?: Subject[] }): Promise<WideResult> => {
  const person = o.by === "you";
  const now = new Date().toISOString();
  const copies: Record<string, Stored> = {};
  for (const c of plan.copy)
    copies[c.id] = person
      ? { kind: c.kind, title: c.words.title, body: c.words.body, card: c.card }
      : { kind: c.kind, title: "", body: "", card: c.card, suggested: { title: c.words.title, body: c.words.body, why: o.why.trim() || o.said, by: o.by, at: now, base: assetHash("", ""), ...(o.run ? { run: o.run } : {}) } };
  const added: string[] = [];
  updateDoc(p.file, (d) => {
    for (const [id, a] of Object.entries(copies)) {
      if (d.assets[id]) throw new GtmError(`The copy "${id}" is already there.`, 409, "copy_taken");
      d.assets[id] = a;
    }
    const subjects = d.subjects as Subject[];
    for (const s of o.subjects ?? [])
      if (!subjects.some((x) => x.id === s.id)) {
        subjects.push(s);
        added.push(s.id);
      }
  });
  let change: BoardChange | null = null;
  try {
    if (person) writeProduction(p.file, plan.board, before);
    else change = await applyByAgent(p.file, p.history, plan.board, o.by, o.why.trim() || o.said, { ...(o.run ? { run: o.run } : {}), ...(o.settled ? { settled: true } : {}) });
  } catch (e) {
    updateDoc(p.file, (d) => {
      d.assets = Object.fromEntries(Object.entries(d.assets).filter(([id]) => !copies[id]));
      d.subjects = (d.subjects as Subject[]).filter((s) => !added.includes(s.id)) as Tract["subjects"];
    });
    throw e;
  }
  const step = change?.at || (await stepStamp(p));
  await recordStep(p, { at: step, by: o.by, race: plan.frames[0]?.id ?? "", said: o.said, before: plain(before), after: plain(readProduction(p.file)), assets: Object.fromEntries(Object.keys(copies).map((id) => [id, null])) });
  return { step, plan, change, said: o.said };
};

// One angle, every kind of customer: a frame for each, the angle drafted per channel inside it.
// `subjects`: kinds of customer that aren't subjects yet, added as audiences.
export const goWide = async (p: RacePlace, i: Omit<WideInput, "assets">, o: WideBy & { subjects?: Subject[] }): Promise<WideResult> => {
  const before = readProduction(p.file);
  const doc = readDoc(p.file);
  let plan: WidePlan;
  try {
    plan = widePlan(before, { ...i, assets: Object.keys(doc.assets) });
  } catch (e) {
    throw bad(e, "bad_wide");
  }
  const n = plan.copy.length;
  const said = `Went wide: ${i.angle.trim().replace(/[.!?]+$/, "")}, for ${plan.frames.map((f) => f.label).join(", ")}, ${n} ${n === 1 ? "draft" : "drafts"}`;
  return land(p, plan, before, { ...o, said });
};

// The person cuts a kind of customer: the frame stays with its copy, marked cut on `day`.
export const cutFrame = async (p: RacePlace, frame: string, day: string): Promise<{ step: string; said: string; label: string }> => {
  const before = readProduction(p.file);
  const f = before.frames?.find((x) => x.id === frame);
  if (!f) throw new GtmError(`No frame "${frame}" on the board.`, 404, "no_frame");
  if (f.cut) throw new GtmError(`“${f.label}” was already cut.`, 409, "already_cut");
  const next: Architecture = { ...before, frames: (before.frames ?? []).map((x) => (x.id === frame ? { ...x, cut: day } : x)) };
  writeProduction(p.file, next, before);
  const step = await stepStamp(p);
  const said = `Cut ${f.label}`;
  await recordStep(p, { at: step, by: "you", race: frame, said, before: plain(before), after: plain(readProduction(p.file)), assets: {} });
  return { step, said, label: f.label };
};

// Bring a cut frame back without its step (from the board, any time later).
export const bringBack = async (p: RacePlace, frame: string): Promise<{ said: string }> => {
  const before = readProduction(p.file);
  const f = before.frames?.find((x) => x.id === frame);
  if (!f?.cut) throw new GtmError(`“${f?.label ?? frame}” isn't cut.`, 409, "not_cut");
  const rest = { ...f };
  delete rest.cut;
  writeProduction(p.file, { ...before, frames: (before.frames ?? []).map((x) => (x.id === frame ? rest : x)) }, before);
  return { said: `Brought back ${f.label}` };
};

// The person doubles down on the leader: the next ten for it, from what worked, as their own drafts.
export const doubleDown = async (p: RacePlace, winner: string, o: { results: Record<string, Totals>; success: OutcomeKind; product: string; promise: string; site: string | null }): Promise<WideResult> => {
  const before = readProduction(p.file);
  const doc = readDoc(p.file);
  const words = Object.fromEntries(Object.entries(doc.assets).map(([id, a]) => [id, a.body.trim() ? { title: a.title, body: a.body } : { title: a.suggested?.title ?? "", body: a.suggested?.body ?? "" }]));
  let plan: WidePlan;
  try {
    plan = doubleDownPlan(before, winner, { copy: words, results: o.results, success: o.success, assets: Object.keys(doc.assets), product: o.product, promise: o.promise, site: o.site });
  } catch (e) {
    throw bad(e, "bad_double_down");
  }
  const label = plan.frames[0]?.label ?? winner;
  return land(p, plan, before, { by: "you", why: "", said: `Doubled down on ${label}: ${plan.copy.length} more drafts` });
};
