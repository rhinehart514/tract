// Forking a frame and shipping it (docs/adr/0023, the contract in src/core/ship.ts). Only a person's click
// in the app reaches here; no MCP tool forks-and-ships, ships or opens the pull request (docs/adr/0001).
//
// A fork copies a frame beside itself through the same ops as every board write, with each piece of copy
// copied to new copy with the same words, and is kept as a race step so undo takes it back, copy included.
// A ship reads the frame against the main GTM (the dry run is the real writer run on a copy of the file),
// then either writes the main GTM (apply) or writes the same file on a branch and opens a pull request
// through the person's own gh (pr). A ship whose base or holds changed since the person looked is refused
// with the new diff.

import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import type { Rev } from "../core/boardops.ts";
import { forkFramePlan, sameHolds, shipChanges, shipDiff, shipPlan, type FrameFork, type ShipDiff, type ShipFileDiff, type ShipHow, type ShipInput, type ShipPlan, type ShipResult } from "../core/ship.ts";
import type { WorkspaceStore } from "../core/store.ts";
import type { FrameValue } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { applyOpsBy, readProduction } from "./architecture.ts";
import { applyOfferFields, readDoc, revOf, updateDoc, withFileLock, writeDoc, type OfferFields, type Tract } from "./files.ts";
import type { BoardHistory } from "./history.ts";
import { openPullRequest, runCommand, type GhRun } from "./pullrequest.ts";
import { recordStep, stepStamp } from "./races.ts";

type Stored = Tract["assets"][string];
export type ShipPlace = { db: WorkspaceStore; product: string; file: string; repo: string; history: BoardHistory };

const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

// ------------------------------------------------------------------ fork

export const forkFrame = async (p: ShipPlace, frame: string, o: { base: Rev; value?: { id: FrameValue; to: string } | null }): Promise<FrameFork> => {
  const before = readProduction(p.file);
  const doc = readDoc(p.file);
  let plan;
  try {
    plan = forkFramePlan(before, frame, { assets: Object.keys(doc.assets), value: o.value ?? null });
  } catch (e) {
    throw new GtmError(e instanceof Error ? e.message : String(e), /^No frame/.test(String(e instanceof Error ? e.message : e)) ? 404 : 400, "bad_fork");
  }
  // Each piece of copy gets new copy with the same words for the same GTM: never its approval, its file,
  // or who it went to (as a race's fork, src/truth/races.ts).
  const copies: Record<string, Stored> = {};
  for (const [from, to] of Object.entries(plan.copy)) {
    const was = doc.assets[from];
    if (!was) throw new GtmError(`The copy "${from}" is gone, so there's nothing to fork from it.`, 404, "no_asset");
    copies[to] = { kind: was.kind, title: was.title, body: was.body, ...(was.card ? { card: was.card } : {}), gtm: was.gtm ?? doc.page };
  }
  const label = plan.frame.label.replace(/ \(fork\)$/, "");
  const said = o.value ? `Forked ${label} with a different ${o.value.id}` : `Forked ${label}`;
  updateDoc(p.file, (d) => {
    for (const [id, a] of Object.entries(copies)) d.assets[id] = a;
  });
  let rev: Rev;
  try {
    const r = await applyOpsBy(p.file, p.history, { base: o.base, ops: plan.ops, by: "you", why: said });
    if (!r.ok) throw new GtmError(`${r.cards.join(", ")} ${r.cards.length === 1 ? "isn't" : "aren't"} on the board any more.`, 409, "card_gone");
    rev = r.rev;
  } catch (e) {
    updateDoc(p.file, (d) => {
      d.assets = Object.fromEntries(Object.entries(d.assets).filter(([id]) => !copies[id]));
    });
    throw e;
  }
  const step = await stepStamp(p);
  await recordStep(p, { at: step, by: "you", race: plan.frame.id, said, before: plain(before), after: plain(readProduction(p.file)), assets: Object.fromEntries(Object.keys(copies).map((id) => [id, null])) });
  return { rev, frame: plan.frame.id, cards: plan.cards, value: o.value ?? null, step };
};

// ------------------------------------------------------------------ ship

const planOf = (i: ShipInput): ShipPlan => {
  try {
    return shipPlan(i);
  } catch (e) {
    throw new GtmError(e instanceof Error ? e.message : String(e), 404, "no_frame");
  }
};

// The ship's writes, in order: the frame's values clear (ops, as the person's edit), then the GTM takes
// them as its own (the offer override a value card writes), and each piece of the frame's copy replaces
// the copy it forked from, carrying its approval when it has one. The dry run calls this on a copy.
const writeShip = async (file: string, history: BoardHistory, plan: ShipPlan): Promise<void> => {
  const f = plan.frame;
  if (f.values) {
    const rest = { ...f };
    delete rest.values;
    const r = await applyOpsBy(file, history, { base: revOf(file), ops: [{ op: "frame", frame: rest }], by: "you", why: `Shipped ${f.label}` });
    if (!r.ok) throw new GtmError("The frame changed while it shipped. Look again.", 409, "changed");
  }
  updateDoc(file, (d) => {
    if (plan.values.length) {
      const fields: OfferFields = { gtm: d.page };
      for (const v of plan.values) {
        if (v.id === "promise") fields.message = v.now;
        else fields[v.id] = v.now;
      }
      applyOfferFields(d, fields);
    }
    for (const c of plan.copy) {
      if (c.target === c.mine) continue;
      const t = d.assets[c.target];
      const m = d.assets[c.mine];
      if (!t || !m) continue;
      d.assets[c.target] = { ...t, title: m.title, body: m.body, ...(c.carry && m.approved ? { approved: m.approved } : {}) };
    }
  });
};

// The .tract file before and after, by running the real writer on a copy of it.
const filesOf = async (p: ShipPlace, plan: ShipPlan): Promise<ShipFileDiff[]> => {
  const dir = mkdtempSync(join(tmpdir(), "tract-ship-"));
  try {
    const copy = join(dir, basename(p.file));
    copyFileSync(p.file, copy);
    await writeShip(copy, p.history, plan);
    return [{ path: relative(p.repo, p.file) || basename(p.file), before: readFileSync(p.file, "utf8"), after: readFileSync(copy, "utf8") }];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

export const dryRun = async (p: ShipPlace, i: ShipInput): Promise<ShipDiff> => {
  const plan = planOf(i);
  return shipDiff(plan, i.rev, await filesOf(p, plan));
};

// What an applied ship takes back: the file as it was, while nothing has written it since. Kept in the
// store (ship_undos), so the toast's Undo still works after the app restarts; after that, git.
export const shipFrame = async (p: ShipPlace, i: ShipInput, o: { base: Rev; how: ShipHow; holds: string[]; run?: GhRun }): Promise<ShipResult> => {
  const plan = planOf(i);
  const diff = shipDiff(plan, i.rev, await filesOf(p, plan));
  if (o.base !== i.rev) return { ok: false, reason: "stale", diff };
  if (!sameHolds(o.holds, diff.holds)) return { ok: false, reason: "changed", diff };
  if (!diff.ready) return { ok: false, reason: "held", diff };
  if (!shipChanges(diff)) throw new GtmError("Nothing to ship: this frame reads the same as the GTM.", 409, "nothing_to_ship");
  const label = plan.frame.label;
  const live = [...new Set(plan.copy.filter((c) => !c.elsewhere).map((c) => c.target))];
  if (o.how === "pr") {
    const file = diff.files[0];
    if (!file) throw new GtmError("Nothing to write.", 409, "nothing_to_ship");
    const what = [...plan.values.map((v) => `- {${v.id}}: ${v.was || "(empty)"} → ${v.now}`), ...plan.copy.filter((c) => c.was.title !== c.now.title || c.was.body !== c.now.body).map((c) => `- ${c.now.title.trim() || c.asset}: ${c.approval === "lapses" ? "its approval lapses until you read it again" : c.approval}`)];
    const pr = openPullRequest(p.repo, { file: file.path, text: file.after, before: file.before, branch: `tract/ship-${plan.frame.id}-${Date.now().toString(36)}`, title: `Ship ${label}`, body: `Shipped from the frame “${label}” in Tract. Merging this is your yes; Tract never merges.\n\n${what.join("\n")}\n` }, o.run ?? runCommand);
    return { ok: true, rev: i.rev, how: "pr", pr: pr.url, step: null, live };
  }
  const before = readFileSync(p.file, "utf8");
  await writeShip(p.file, p.history, plan);
  const step = new Date().toISOString();
  const after = revOf(p.file);
  await p.db.run("insert into ship_undos (product, step, before, after, said) values (?, ?, ?, ?, ?) on conflict (product, step) do nothing", p.product, step, before, after, `Shipped ${label}`);
  return { ok: true, rev: after, how: "apply", pr: null, step, live };
};

// Take an applied ship back: the file as it was before, values and copy included. Refused once anything
// else wrote the file, so it never takes a later edit back with it.
export const undoShip = async (p: Pick<ShipPlace, "product" | "file" | "db">, step: string): Promise<{ said: string }> => {
  const r = await p.db.one("select before, after, said from ship_undos where product = ? and step = ?", p.product, step);
  if (!r) throw new GtmError("That ship can't be undone from here any more.", 404, "no_step");
  const u = { before: String(r.before), after: String(r.after), said: String(r.said) };
  // Written by the file's own writer, from the words it had, holding the file's lock from the check on.
  withFileLock(p.file, () => {
    if (revOf(p.file) !== u.after) throw new GtmError("The file changed since this shipped, so undoing it would take those changes back too.", 409, "changed");
    const dir = mkdtempSync(join(tmpdir(), "tract-ship-"));
    try {
      const was = join(dir, basename(p.file));
      writeFileSync(was, u.before);
      writeDoc(p.file, readDoc(was));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  await p.db.run("delete from ship_undos where product = ? and step = ?", p.product, step);
  return { said: `Undid: ${u.said}` };
};
