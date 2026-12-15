// The GTMs in a product's file, like the pages of a design file. One is open: its board is
// the file's `board`, so everything that reads or edits the board (the app, Claude over MCP,
// undo) works on the GTM you're looking at. Opening another swaps it in; the one you leave
// keeps its board and Claude's changes to it.

import { perOf, startOf, targetOf } from "../core/bet.ts";
import type { GtmOffer } from "../core/offers.ts";
import { freeSubjectId } from "../core/subjects.ts";
import { slugify } from "../core/text.ts";
import { DEFAULT_PIPELINE, type Pipeline } from "../core/pipeline.ts";
import type { PageInfo, Subject } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { undoIn } from "./architecture.ts";
import { MAIN_PAGE, offerParts, readDoc, updateDoc, type Tract } from "./files.ts";

const slug = (s: string): string => slugify(s) || "gtm";

// A file from before pages has one page, named after nothing in particular.
const withPages = (d: Tract): Tract["pages"] => (d.pages.length ? d.pages : [{ id: d.page || MAIN_PAGE, name: "Main" }]);

// A bet, short, for the list: how far its test has got against the number its pass line names.
const betInfo = (b: Tract["bet"]): PageInfo["bet"] => {
  if (!b || (!b.says && !b.test?.pass)) return null;
  return { says: b.says, stage: b.stage, n: b.count?.n ?? null, of: targetOf(b.test?.pass), by: b.test?.by ?? "", pass: b.test?.pass ?? "", tally: b.tally ?? [], start: startOf({ log: b.log, tally: b.tally }), per: perOf({ pass: b.test?.pass, primary: b.primary, binding: b.binding }).per };
};

export const listPages = (file: string): { pages: PageInfo[]; page: string } => {
  const d = readDoc(file);
  const pages = withPages(d);
  const page = pages.some((p) => p.id === d.page) ? d.page : (pages[0]?.id ?? MAIN_PAGE);
  const { base, gtms } = offerParts(d);
  const offerOf = (id: string): PageInfo["offer"] => {
    const g = gtms.find((x) => x.id === id) ?? { ...base, own: [] as GtmOffer["own"] };
    return { promise: g.promise, price: g.price, offer: g.offer, audiences: g.audiences.filter((a) => a.id !== "default" || g.own.includes("audiences")), own: g.own };
  };
  return {
    page,
    pages: pages.map((p) => ({ ...(p.id === page ? { id: p.id, name: p.name, cards: d.board.nodes.length, bet: betInfo(d.bet), offer: offerOf(p.id) } : { id: p.id, name: p.name, cards: p.board?.nodes.length ?? 0, bet: betInfo(p.bet), offer: offerOf(p.id) }), pipeline: p.pipeline ?? null })),
  };
};

// Put the open page away and bring `id` out.
const swap = (d: Tract, id: string): void => {
  const pages = withPages(d);
  const to = pages.find((p) => p.id === id);
  if (!to) throw new GtmError(`No GTM "${id}" in this file.`, 404, "no_page");
  if (id === d.page) return;
  // Each GTM keeps its own board, Claude's changes to it, and its own bet.
  // A page's own offer stays on its entry, open or not.
  const own = (p: Tract["pages"][number]) => ({ ...(p.offer ? { offer: p.offer } : {}), ...(p.merged ? { merged: p.merged } : {}), ...(p.pipeline ? { pipeline: p.pipeline } : {}) });
  d.pages = pages.map((p) => (p.id === d.page ? { id: p.id, name: p.name, ...own(p), board: d.board, history: d.history, ...(d.bet ? { bet: d.bet } : {}) } : p.id === id ? { id: p.id, name: p.name, ...own(p) } : p));
  d.board = to.board ?? { nodes: [], edges: [] };
  d.history = to.history ?? [];
  d.bet = to.bet;
  d.page = id;
};

export const openPage = (file: string, id: string): void => void updateDoc(file, (d) => swap(d, id));

// Undo one of Claude's changes on a GTM that may not be the open one, in one write: the person's
// open GTM stays open.
export const undoOnPage = (file: string, id: string, at: string): void =>
  void updateDoc(file, (d) => {
    const back = d.page;
    swap(d, id);
    undoIn(d, at);
    swap(d, back);
  });

// A new GTM: blank, or a copy of the one that's open (without Claude's changes to undo). It opens.
export const addPage = (file: string, name: string, copy: boolean): string => {
  let id = "";
  updateDoc(file, (d) => {
    const pages = withPages(d);
    const base = slug(name);
    id = base;
    for (let n = 2; pages.some((p) => p.id === id); n++) id = `${base}-${n}`;
    const board = copy ? structuredClone(d.board) : { nodes: [], edges: [] };
    // A copy starts from the same bet, with its count and calls cleared; a blank one has none yet.
    const bet = copy && d.bet ? { ...structuredClone(d.bet), count: undefined, log: [] } : undefined;
    // A copy takes the open GTM's own offer with it; a blank one starts from the product's.
    const offer = copy ? pages.find((p) => p.id === d.page)?.offer : undefined;
    // Two GTMs never share a name: a second "Untitled GTM" is "Untitled GTM 2", so the list tells them apart.
    const want = name.trim() || "Untitled GTM";
    let named = want;
    for (let n = 2; pages.some((p) => p.name.trim().toLowerCase() === named.toLowerCase()); n++) named = `${want} ${n}`;
    d.pages = [...pages, { id, name: named, board, ...(bet ? { bet } : {}), ...(offer ? { offer: structuredClone(offer) } : {}) }];
    swap(d, id);
  });
  return id;
};

// A branch drafted from main (adr 0023): a copy of main's board, its own offer changing one thing
// (the buyer, the promise or the price), and one card of its own whose `find` says who to look for.
// Main stays the product's offer and stays open; the branch has no bet, since its prediction is the
// person's to write. Copied cards still belong to main; the new card is the branch's own, so the
// people found for it land on the branch.
export interface BranchDraft {
  name: string;
  buyer?: string;
  promise?: string;
  price?: string;
  find: string;
}
export const BRANCH_FIELDS = ["buyer", "promise", "price"] as const;
export const startBranch = (file: string, draft: BranchDraft): { page: string; card: string; changes: (typeof BRANCH_FIELDS)[number] } => {
  const changes = BRANCH_FIELDS.filter((f) => draft[f]?.trim());
  if (changes.length !== 1) throw new GtmError("A branch changes one thing from main, so the two compare: give a buyer, a promise or a price, just one.", 422, "one_change");
  if (!draft.find.trim()) throw new GtmError("Say who to look for on the branch, in the buyer's words.", 422, "no_find");
  let page = "";
  let card = "";
  updateDoc(file, (d) => {
    const pages = withPages(d);
    const main = pages.some((p) => p.id === MAIN_PAGE) ? MAIN_PAGE : (pages[0]?.id ?? MAIN_PAGE);
    const back = d.page;
    swap(d, main);
    const all = withPages(d);
    const base = slug(draft.name);
    page = base;
    for (let n = 2; all.some((p) => p.id === page); n++) page = `${base}-${n}`;
    const taken = new Set([...d.board.nodes, ...all.flatMap((p) => p.board?.nodes ?? [])].map((n) => n.id));
    card = `${page}-people`;
    for (let n = 2; taken.has(card); n++) card = `${page}-people-${n}`;
    const subjects = d.subjects as Subject[];
    const offer = structuredClone(all.find((p) => p.id === main)?.offer ?? {});
    // Who the card shows: the branch's own buyer, as a new group of buyers, or main's first group.
    let who = "";
    if (draft.buyer?.trim()) {
      // Groups of buyers are the product's, and a GTM without its own list sells to all of them. Pin
      // every other GTM to the list it has now, so a new branch's buyer doesn't join main's.
      const prior = ["default", ...subjects.filter((s) => s.kind === "audience" && s.id !== "default").map((s) => s.id)];
      d.pages = withPages(d).map((p) => (p.offer?.audiences ? p : { ...p, offer: { ...p.offer, audiences: prior } }));
      who = freeSubjectId(subjects, slug(draft.buyer).slice(0, 40));
      subjects.push({ id: who, kind: "audience", name: draft.buyer.trim().slice(0, 120) });
      offer.audiences = [who];
    } else who = offer.audiences?.[0] ?? subjects.find((s) => s.kind === "audience")?.id ?? "";
    if (draft.promise?.trim()) offer.promise = draft.promise.trim();
    if (draft.price?.trim()) offer.price = draft.price.trim();
    const board = structuredClone(d.board);
    board.nodes.push({ id: card, kind: "audience", label: subjects.find((s) => s.id === who)?.name ?? "Who to find", status: "idea", by: "claude", find: draft.find.trim().slice(0, 300), ...(who ? { subject: who } : {}) });
    // It runs by itself from the start: people found daily, first touches drafted for each (adr 0026).
    d.pages = [...withPages(d), { id: page, name: draft.name.trim() || "Branch", board, offer, pipeline: structuredClone(DEFAULT_PIPELINE) }];
    if (back !== main) swap(d, back);
  });
  return { page, card, changes: (BRANCH_FIELDS.find((f) => draft[f]?.trim()) ?? "buyer") };
};

// A person writes a branch's prediction: its bet's words and the test that decides it, on that
// branch whether or not it's open. Only the app calls this (bets are the person's, adr 0001).
export const writePrediction = (file: string, id: string, p: { says: string; test: { by: string; pass: string } }): void =>
  void updateDoc(file, (d) => {
    const pages = withPages(d);
    const page = pages.find((x) => x.id === id);
    if (!page) throw new GtmError(`No GTM "${id}" in this file.`, 404, "no_page");
    const was = id === d.page ? d.bet : page.bet;
    const bet = { ...(was ?? { stage: "testing" as const, primary: "", log: [] }), says: p.says.trim(), test: { by: p.test.by, pass: p.test.pass.trim() } };
    if (id === d.page) d.bet = bet;
    else d.pages = pages.map((x) => (x.id === id ? { ...x, bet } : x));
  });

// What a branch runs by itself: agents and people write it (adr 0026). Null runs nothing. Main has none:
// it's what's proven, and people are found and written to on a branch.
export const setPipeline = (file: string, id: string, pipeline: Pipeline | null): void =>
  void updateDoc(file, (d) => {
    const pages = withPages(d);
    const page = pages.find((x) => x.id === id);
    if (!page) throw new GtmError(`No GTM "${id}" in this file.`, 404, "no_page");
    if (id === MAIN_PAGE || id === pages[0]?.id) throw new GtmError("Main runs nothing by itself: give a branch its pipeline.", 422, "main");
    d.pages = pages.map((x) => {
      if (x.id !== id) return x;
      const next = { ...x };
      if (pipeline) next.pipeline = pipeline;
      else delete next.pipeline;
      return next;
    });
  });

// Which pages were merged into main, and when.
export const mergedPages = (file: string): Record<string, { on: string; why: string }> =>
  Object.fromEntries(readDoc(file).pages.flatMap((p) => (p.merged ? [[p.id, p.merged] as const] : [])));

// A person merges a branch: its own promise, price, offer line and first group of buyers become the
// product's (main), and the branch is marked merged so its history stays readable. Main can't be
// merged into itself, and a branch merges once. Whether someone paid is the caller's check.
export const mergePage = (file: string, id: string, on: string, why: string): void =>
  void updateDoc(file, (d) => {
    const pages = withPages(d);
    const p = pages.find((x) => x.id === id);
    if (!p) throw new GtmError(`No GTM "${id}" in this file.`, 404, "no_page");
    if (id === MAIN_PAGE || id === pages[0]?.id) throw new GtmError("Main can't be merged into itself.", 422, "main");
    if (p.merged) throw new GtmError(`“${p.name}” was merged on ${p.merged.on}.`, 409, "merged");
    const o = p.offer ?? {};
    if (o.promise?.trim()) d.promise = o.promise.trim();
    if (o.price !== undefined) d.price = o.price.trim();
    if (o.offer?.trim()) d.offer = o.offer.trim();
    const first = o.audiences?.[0];
    const group = first ? d.subjects.find((s) => s.id === first) : undefined;
    if (group) d.buyer = group.name;
    // Main's own overrides of what the branch sets would still win over the product's (resolveGtm),
    // so they give way: main reads the merged offer.
    const mainId = pages.some((x) => x.id === MAIN_PAGE) ? MAIN_PAGE : pages[0]?.id;
    const set = { promise: !!o.promise?.trim(), price: o.price !== undefined, offer: !!o.offer?.trim(), audiences: !!o.audiences?.length };
    d.pages = pages.map((x) => {
      if (x.id === id) return { ...x, merged: { on, why: why.trim() } };
      if (x.id !== mainId || !x.offer) return x;
      const kept = { ...x.offer, ...(set.promise ? { promise: undefined } : {}), ...(set.price ? { price: undefined } : {}), ...(set.offer ? { offer: undefined } : {}), ...(set.audiences ? { audiences: o.audiences } : {}) };
      const left = Object.values(kept).some((v) => v !== undefined);
      return { ...x, offer: left ? kept : undefined };
    });
  });

export const renamePage = (file: string, id: string, name: string): void =>
  void updateDoc(file, (d) => {
    const pages = withPages(d);
    if (!pages.some((p) => p.id === id)) throw new GtmError(`No GTM "${id}" in this file.`, 404, "no_page");
    if (!name.trim()) throw new GtmError("A GTM needs a name.", 422, "no_name");
    d.pages = pages.map((p) => (p.id === id ? { ...p, name: name.trim() } : p));
  });

// The last GTM can't go. Removing the open one opens its neighbour first.
export const removePage = (file: string, id: string): void =>
  void updateDoc(file, (d) => {
    const pages = withPages(d);
    if (pages.length < 2) throw new GtmError("A file keeps at least one GTM.", 422, "last_page");
    const i = pages.findIndex((p) => p.id === id);
    if (i < 0) throw new GtmError(`No GTM "${id}" in this file.`, 404, "no_page");
    if (d.page === id) swap(d, (pages[i + 1] ?? pages[i - 1])?.id ?? MAIN_PAGE);
    d.pages = withPages(d).filter((p) => p.id !== id);
  });
