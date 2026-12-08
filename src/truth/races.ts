// Races on the board, written to the .tract file (docs/explorations/visual-canvas.md, Fork and race).
// Forking copies a group of cards into new arms beside it, each copy card pointing at a new piece of
// copy with the original's words, so each arm's links carry their own ?ref=. Keeping an arm is the
// person's call: the other arms' cards and copy go, the race frame goes.
//
// An agent's fork is one agent change in its run (kept or undone with the run). A person's fork, and
// keeping an arm, land as the person's own edit. Each step is kept in `race_steps` (Postgres) with the
// board and copy as they were, so the person can undo it, copy included; and when an agent's fork is
// undone with its run, the copy it made goes with it (sweepRaces).

import { rebase } from "../core/architecture.ts";
import { foldBoard, type LegacyBoard } from "../core/fold.ts";
import type { Arm } from "../core/cards.ts";
import { forkPlan, keepPlan, strayRaces, type ForkArm } from "../core/race.ts";
import type { WorkspaceStore } from "../core/store.ts";
import type { ArchNode, Architecture, BoardChange } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { json, str } from "../shared/sql.ts";
import { applyByAgent, readProduction, writeProduction } from "./architecture.ts";
import { assetHash } from "./assets.ts";
import { readDoc, updateDoc, type Tract } from "./files.ts";
import type { BoardHistory } from "./history.ts";

type Stored = Tract["assets"][string];
// `history`: the board's undo history (Postgres), where an agent's fork lands as one change in its run.
export type RacePlace = { db: WorkspaceStore; product: string; file: string; history: BoardHistory };

export interface ForkInput {
  what: { cards: string[] } | { frame: string };
  arms: number;
  name: string;
  // "you" for the person in the app; otherwise the agent's name.
  by: string;
  why: string;
  // The agent's run: its fork is kept or undone with the rest of the run.
  run?: string;
  // The person's trust switch: an agent's change is kept as it lands.
  settled?: boolean;
}
export interface ForkResult {
  race: string;
  name: string;
  arms: ForkArm[];
  // The agent change it made (empty `at` for a person's fork).
  change: BoardChange | null;
  // The step to undo, for the person's own fork.
  step: string;
}

const isOut = (a: Stored | undefined): boolean => Boolean(a && (a.published || a.delivered || (a.pr && a.pr.state !== "closed")));
const plain = (a: Architecture): Architecture => JSON.parse(JSON.stringify(a)) as Architecture;

const record = async (p: RacePlace, s: { at: string; by: string; race: string; said: string; before: Architecture; after: Architecture; assets: Record<string, Stored | null> }): Promise<void> => {
  await p.db.run(
    "insert into race_steps (product, at, by, race, said, before, after, assets) values (?, ?, ?, ?, ?, ?, ?, ?)",
    p.product,
    s.at,
    s.by,
    s.race,
    s.said,
    JSON.stringify(s.before),
    JSON.stringify(s.after),
    JSON.stringify(s.assets),
  );
};
// Two steps in the same millisecond still get their own key.
const stamp = async (p: RacePlace): Promise<string> => {
  let at = new Date().toISOString();
  while (await p.db.one("select 1 from race_steps where product = ? and at = ?", p.product, at)) at = new Date(Date.parse(at) + 1).toISOString();
  return at;
};

// Fork a group into 1–3 new arms (a race holds four at most).
export const forkCards = async (p: RacePlace, o: ForkInput): Promise<ForkResult> => {
  const before = readProduction(p.file);
  const doc = readDoc(p.file);
  let plan;
  try {
    plan = forkPlan(before, o.what, { arms: o.arms, name: o.name, assets: Object.keys(doc.assets) });
  } catch (e) {
    throw new GtmError(e instanceof Error ? e.message : String(e), 400, "bad_fork");
  }
  const person = o.by === "you";
  const copies: Record<string, Stored> = {};
  for (const arm of plan.arms)
    for (const [from, to] of Object.entries(arm.copy)) {
      const was = doc.assets[from];
      if (!was) throw new GtmError(`The copy "${from}" is gone, so there's nothing to fork from it.`, 404, "no_asset");
      // The original's words, for the GTM it's for; never its approval, its file or who it went to.
      const words = { kind: was.kind, title: was.title, body: was.body, ...(was.card ? { card: was.card } : {}), gtm: was.gtm ?? doc.page };
      copies[to] = person
        ? words
        : // An agent only ever leaves a suggestion: the same words, waiting for its rewrite (suggest_asset).
          { ...words, suggested: { title: was.title, body: was.body, why: o.why.trim() || `Arm of ${plan.name}`, by: o.by, at: new Date().toISOString(), base: assetHash(was.title, was.body), ...(o.run ? { run: o.run } : {}) } };
    }
  const tagged = new Map(plan.board.nodes.filter((n) => n.race?.arm === "A").map((n) => [n.id, n.race]));
  updateDoc(p.file, (d) => {
    for (const [id, a] of Object.entries(copies)) d.assets[id] = a;
    // The originals become arm A here, so an agent's change doesn't count them as a person's cards it left alone.
    if (!person) d.board.nodes = (d.board.nodes as ArchNode[]).map((n) => (tagged.has(n.id) && !n.race ? { ...n, race: tagged.get(n.id) } : n)) as Tract["board"]["nodes"];
  });
  let change: BoardChange | null = null;
  try {
    if (person) writeProduction(p.file, plan.board, before);
    else change = await applyByAgent(p.file, p.history, plan.board, o.by, o.why.trim() || `Raced ${plan.name}`, { ...(o.run ? { run: o.run } : {}), ...(o.settled ? { settled: true } : {}) });
  } catch (e) {
    updateDoc(p.file, (d) => {
      d.assets = Object.fromEntries(Object.entries(d.assets).filter(([id]) => !copies[id]));
      d.board.nodes = (d.board.nodes as ArchNode[]).map((n) => (tagged.has(n.id) && n.race?.race === plan.race && !before.nodes.find((b) => b.id === n.id)?.race ? { ...n, race: undefined } : n)) as Tract["board"]["nodes"];
    });
    throw e;
  }
  const step = change?.at || (await stamp(p));
  const letters = plan.arms.map((a) => a.arm).join(", ");
  await record(p, { at: step, by: o.by, race: plan.race, said: `Forked ${plan.name} into ${letters}`, before: plain(before), after: plain(readProduction(p.file)), assets: Object.fromEntries(Object.keys(copies).map((id) => [id, null])) });
  return { race: plan.race, name: plan.name, arms: plan.arms, change, step };
};

// The person keeps one arm. Refused when another arm's copy is already out: words that went out
// can't be taken off the board quietly.
// `out`: the person keeps an arm from the race's call even though another arm's copy is already out (it
// went live to be raced). That copy stays in the file and wherever it went; Tract takes nothing down.
export const keepArm = async (p: RacePlace, race: string, arm: Arm, o: { out?: boolean } = {}): Promise<{ step: string; said: string }> => {
  const before = readProduction(p.file);
  const doc = readDoc(p.file);
  let plan;
  try {
    plan = keepPlan(before, race, arm);
  } catch (e) {
    throw new GtmError(e instanceof Error ? e.message : String(e), 404, "no_race");
  }
  const name = before.frames?.find((f) => f.id === race)?.label.replace(/:.*$/, "") ?? race;
  for (const n of before.nodes) {
    if (n.race?.race !== race || n.race.arm === arm || !n.copy) continue;
    const a = doc.assets[n.copy];
    if (isOut(a) && !o.out) {
      const what = a?.title.trim() ? `“${a.title.trim()}”` : "its copy";
      const how = a?.delivered ? "was sent" : a?.published ? "is published" : "has a pull request open";
      throw new GtmError(`Arm ${n.race.arm} can't be dropped: ${what} ${how}, so it's already out. Keep racing, or keep ${n.race.arm}.`, 409, "arm_out");
    }
  }
  const gone = plan.copy.filter((id) => doc.assets[id] && !isOut(doc.assets[id]));
  const step = await stamp(p);
  writeProduction(p.file, plan.board, before);
  updateDoc(p.file, (d) => {
    d.assets = Object.fromEntries(Object.entries(d.assets).filter(([id]) => !gone.includes(id)));
  });
  const stillOut = before.nodes.some((n) => n.race?.race === race && n.race.arm !== arm && n.copy && isOut(doc.assets[n.copy]));
  const said = `Kept ${arm} in ${name}${stillOut ? ". The other version is still out where you put it" : ""}`;
  await record(p, { at: step, by: "you", race, said, before: plain(before), after: plain(readProduction(p.file)), assets: Object.fromEntries(gone.map((id) => [id, doc.assets[id] ?? null])) });
  return { step, said };
};

// Undo a race step (a fork or a keep): the board goes back for what the step changed, onto the board
// as it is now, and the copy it made goes or the copy it dropped comes back.
export const undoRaceStep = async (p: RacePlace, at: string): Promise<{ said: string }> => {
  const r = await p.db.one("select * from race_steps where product = ? and at = ?", p.product, at);
  if (!r) throw new GtmError("That race change is gone, so there's nothing to undo.", 404, "no_step");
  if (r.undone) throw new GtmError("That race change was already undone.", 409, "undone");
  const before = foldBoard(json<LegacyBoard>(r.before, { nodes: [] }));
  const after = foldBoard(json<LegacyBoard>(r.after, { nodes: [] }));
  const assets = json<Record<string, Stored | null>>(r.assets, {});
  const now = readProduction(p.file);
  const next = plain(rebase(now, after, before));
  // The board goes back through the same ops as every other write, as the person's own edit.
  writeProduction(p.file, next, now);
  updateDoc(p.file, (d) => {
    for (const [id, was] of Object.entries(assets)) {
      if (was === null) {
        if (d.assets[id] && !isOut(d.assets[id])) d.assets = Object.fromEntries(Object.entries(d.assets).filter(([k]) => k !== id));
      } else if (!d.assets[id]) d.assets[id] = was;
    }
  });
  await p.db.run("update race_steps set undone = ? where product = ? and at = ?", new Date().toISOString(), p.product, at);
  return { said: `Undid: ${str(r.said)}` };
};

// After an agent's change is undone: race marks whose frame went with it are cleared, and copy a fork
// made that no card on any GTM shows any more (and that isn't out) goes too.
export const sweepRaces = async (p: RacePlace): Promise<void> => {
  const steps = await p.db.all("select at, assets from race_steps where product = ? and undone is null", p.product);
  const d = readDoc(p.file);
  const stray = new Set(strayRaces(d.board as Architecture));
  const shown = new Set([d.board, ...d.pages.map((x) => x.board)].flatMap((b) => ((b?.nodes ?? []) as ArchNode[]).flatMap((n) => (n.copy ? [n.copy] : []))));
  const made = steps.map((s) => ({ at: str(s.at), ids: Object.entries(json<Record<string, Stored | null>>(s.assets, {})).flatMap(([id, was]) => (was === null ? [id] : [])) }));
  const orphans = made.flatMap((s) => s.ids).filter((id) => d.assets[id] && !shown.has(id) && !isOut(d.assets[id]));
  if (stray.size || orphans.length)
    updateDoc(p.file, (x) => {
      x.board.nodes = (x.board.nodes as ArchNode[]).map((n) => (n.race && stray.has(n.race.race) ? { ...n, race: undefined } : n)) as Tract["board"]["nodes"];
      if (x.board.frames) x.board.frames = x.board.frames.filter((f) => !stray.has(f.id));
      x.assets = Object.fromEntries(Object.entries(x.assets).filter(([id]) => !orphans.includes(id)));
    });
  const left = readDoc(p.file).assets;
  for (const s of made) if (s.ids.length && s.ids.every((id) => !left[id])) await p.db.run("update race_steps set undone = ? where product = ? and at = ?", new Date().toISOString(), p.product, s.at);
};

// A frame's fork (./ship.ts) is kept as a step here too, so the same undo takes it back, copy included.
export { record as recordStep, stamp as stepStamp };
