// The GTMs in a product's file, like the pages of a design file. One is open: its board is
// the file's `board`, so everything that reads or edits the board (the app, Claude over MCP,
// undo) works on the GTM you're looking at. Opening another swaps it in; the one you leave
// keeps its board and Claude's changes to it.

import type { PageInfo } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { MAIN_PAGE, readDoc, updateDoc, type Tract } from "./files.ts";

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "gtm";

// A file from before pages has one page, named after nothing in particular.
const withPages = (d: Tract): Tract["pages"] => (d.pages.length ? d.pages : [{ id: d.page || MAIN_PAGE, name: "Main" }]);

export const listPages = (file: string): { pages: PageInfo[]; page: string } => {
  const d = readDoc(file);
  const pages = withPages(d);
  const page = pages.some((p) => p.id === d.page) ? d.page : (pages[0]?.id ?? MAIN_PAGE);
  return { page, pages: pages.map((p) => ({ id: p.id, name: p.name, cards: p.id === page ? d.board.nodes.length : (p.board?.nodes.length ?? 0) })) };
};

// Put the open page away and bring `id` out.
const swap = (d: Tract, id: string): void => {
  const pages = withPages(d);
  const to = pages.find((p) => p.id === id);
  if (!to) throw new GtmError(`No GTM "${id}" in this file.`, 404, "no_page");
  if (id === d.page) return;
  d.pages = pages.map((p) => (p.id === d.page ? { id: p.id, name: p.name, board: d.board, history: d.history } : p.id === id ? { id: p.id, name: p.name } : p));
  d.board = to.board ?? { nodes: [], edges: [] };
  d.history = to.history ?? [];
  d.page = id;
};

export const openPage = (file: string, id: string): void => void updateDoc(file, (d) => swap(d, id));

// A new GTM: blank, or a copy of the one that's open (without Claude's changes to undo). It opens.
export const addPage = (file: string, name: string, copy: boolean): string => {
  let id = "";
  updateDoc(file, (d) => {
    const pages = withPages(d);
    const base = slug(name);
    id = base;
    for (let n = 2; pages.some((p) => p.id === id); n++) id = `${base}-${n}`;
    const board = copy ? structuredClone(d.board) : { nodes: [], edges: [] };
    d.pages = [...pages, { id, name: name.trim() || "Untitled GTM", board }];
    swap(d, id);
  });
  return id;
};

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
