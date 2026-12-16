// The scratch layer over the branches view: your own notes, links and groups, free-form, in a JSON
// Canvas file (https://jsoncanvas.org) beside the product's .tract file, so Obsidian and any agent can
// open it. It holds thinking, never truth: what a branch predicts or who replied stays in the .tract
// file and the store, and the view under the scratch layer is drawn from them.
//
// Pure: no Node imports (docs/adr/0017).

export type CanvasNode = {
  id: string;
  type: "text" | "file" | "link" | "group";
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  file?: string;
  url?: string;
  label?: string;
  color?: string;
  [k: string]: unknown;
};
export type CanvasEdge = { id: string; fromNode: string; toNode: string; label?: string; [k: string]: unknown };
export type JsonCanvas = { nodes: CanvasNode[]; edges: CanvasEdge[]; [k: string]: unknown };

export const EMPTY_CANVAS: JsonCanvas = { nodes: [], edges: [] };

// A short version of the file's words, so a write built on an older read is refused instead of
// silently replacing someone else's note (FNV-1a, 32 bits: a change check, not security).
export const versionOf = (text: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return text ? h.toString(16).padStart(8, "0") : "";
};

// The file's words, as JSON Canvas writes them: tabs, nodes then edges.
export const canvasText = (c: JsonCanvas): string => `${JSON.stringify({ ...c, nodes: c.nodes, edges: c.edges }, null, "\t")}\n`;

// A new note's id: 16 hex characters, like Obsidian's.
export const noteId = (): string => Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
