// What a person wrote on the old board and its notes page, read-only, so taking the board away leaves
// nothing they wrote unreadable (docs/adr/0042). Where things sat on the board stays in the file and
// isn't told.

import { addressOf } from "../protocol/client.ts";
import type { ArchNode, NodeStatus } from "../core/types.ts";
import type { State } from "../protocol/types.ts";
import { MAIN_PAGE } from "../truth/files.ts";
import { readScratch } from "../truth/scratch.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const STATUS: Record<NodeStatus, State> = {
  live: { id: "live", label: "Live", tone: "good" },
  building: { id: "building", label: "Being built", tone: "wait" },
  idea: { id: "idea", label: "An idea", tone: "quiet" },
};
const WHAT: Record<ArchNode["kind"], string> = { audience: "Who it's for", intent: "Something they want to do", surface: "Somewhere they meet it", value: "What they get", conversion: "Where they commit", loop: "What brings more people", partner: "Partner", competitor: "Alternative", note: "Note" };
const LINE: Record<string, string> = { backs: "Backs", because: "Is because of", conflicts: "Disagrees with", opening: "An opening for" };

const boardCards = async (c: Ctx): Promise<Draft[]> => {
  const [boards, { pages }] = await Promise.all([c.gtm.truth.boards(c.product), c.gtm.truth.pages(c.product)]);
  const named = new Map(pages.map((p) => [p.id, p.name]));
  // Main first: a branch starts as a copy of it, so only what a branch says differently is told again.
  const order = Object.keys(boards).sort((a, b) => Number(b === MAIN_PAGE) - Number(a === MAIN_PAGE));
  const told = new Map<string, string>();
  return order.flatMap((page) => {
    const { nodes, edges } = boards[page] ?? { nodes: [], edges: [] };
    const label = new Map(nodes.map((n) => [n.id, n.label]));
    return nodes.flatMap((n): Draft[] => {
      const lines = [
        ...(n.perception ? [`Meant to leave them believing: ${n.perception}`] : []),
        ...(n.notes && n.notes !== n.label ? [n.notes] : []),
        ...(n.audience ? [`For: ${label.get(n.audience) ?? n.audience}`] : []),
        ...(n.find ? [`What belongs on its list: ${n.find}`] : []),
        ...(n.on ? [`A note about: ${label.get(n.on) ?? n.on}`] : []),
        ...edges.filter((e) => e.from === n.id).map((e) => `${LINE[e.label ?? ""] ?? (e.label ? `Leads to (${e.label})` : "Leads to")}: ${label.get(e.to) ?? e.to}${e.says ? `. ${e.says}` : ""}`),
      ];
      const same = JSON.stringify([n.label, n.status, n.url, lines]);
      if (told.get(n.id) === same) return [];
      const again = told.has(n.id);
      told.set(n.id, same);
      const branch = page === MAIN_PAGE ? "" : ` · on ${named.get(page) ?? page}`;
      return [{
        at: addressOf(c.product, "card", again ? `${page}.${n.id}` : n.id),
        kind: "card",
        name: clip(n.label, 140),
        says: `${WHAT[n.kind]}${branch}${n.by === "claude" ? " · written by Claude" : ""}.`,
        ...(n.kind === "note" ? {} : { state: STATUS[n.status] }),
        ...(n.label.length > 140 || lines.length ? { more: [...(n.label.length > 140 ? [n.label] : []), ...lines] } : {}),
        ...(n.url && /^https?:\/\//.test(n.url) ? { open: { url: n.url, label: "Open it" } } : {}),
      }];
    });
  });
};

// The free-form notes beside the product's file. A file that can't be read says so, rather than looking empty.
const notesPage = async (c: Ctx): Promise<Draft[]> => {
  const file = await c.gtm.truth.fileOf(c.product);
  const thing = (says: string, more: string[]): Draft => ({ at: addressOf(c.product, "card", "notes-page"), kind: "card", name: "Your notes page", says, more });
  let canvas;
  try {
    canvas = readScratch(file).canvas;
  } catch (e) {
    return [thing(e instanceof Error ? e.message : String(e), [])];
  }
  const words = new Map(canvas.nodes.map((n) => [n.id, n.text ?? n.label ?? n.url ?? n.file ?? ""]));
  const lines = [
    ...canvas.nodes.flatMap((n) => words.get(n.id) || []),
    ...canvas.edges.map((e) => `${clip(words.get(e.fromNode) ?? "", 60)} → ${clip(words.get(e.toNode) ?? "", 60)}${e.label ? `: ${e.label}` : ""}`),
  ];
  return lines.length ? [thing(`${canvas.nodes.length} ${canvas.nodes.length === 1 ? "note" : "notes"} you kept beside the board.`, lines)] : [];
};

export const CARDS: Kind = {
  id: "card", one: "Card", many: "Cards and notes", says: "What was written on the old board and its notes page. Read only.",
  list: async (c) => (await Promise.all([notesPage(c), boardCards(c)])).flat(),
};
