// How a card looks and which part of the go-to-market it belongs to. A card can set both;
// unset, they follow from what it says (a link is a page, $295 is a number, words in quotes
// are a quote) and then from its kind. Pure; the web app and the server both use it.

import type { Area, ArchNode, BoardFrame, NodeKind, Shape } from "./types.ts";

export const SHAPE_LABEL: Record<Shape, string> = {
  entity: "Person or company",
  quote: "Quote",
  page: "Page",
  metric: "Number",
  bet: "Bet",
  statement: "Statement",
  stage: "Stages",
  channel: "Channel",
  container: "Group",
  note: "Note",
};

export const AREA_LABEL: Record<Area, string> = {
  portfolio: "Portfolio",
  intelligence: "Intelligence",
  strategy: "Strategy",
  distribution: "Distribution",
  creative: "Creative",
  revenue: "Revenue",
  customer: "Customer",
  experiments: "Experiments",
  operations: "Operations",
};

const KIND_SHAPE: Record<NodeKind, Shape> = {
  audience: "entity",
  intent: "quote",
  competitor: "entity",
  surface: "page",
  partner: "entity",
  value: "statement",
  conversion: "stage",
  loop: "stage",
  note: "note",
};

const KIND_AREA: Record<NodeKind, Area | null> = {
  audience: "intelligence",
  intent: "intelligence",
  competitor: "intelligence",
  surface: "distribution",
  partner: "distribution",
  value: "strategy",
  conversion: "revenue",
  loop: "customer",
  note: null,
};

// A number leads the words: $295, 4.2%, 1,204, +38%.
const NUMBER = /^[+-]?[$€£]?\d[\d,.]*\s*(k|m|%|\/\s*mo)?\b/i;
const QUOTED = /^["“'‘].+["”'’]$/s;

// What the words alone say the card is, if they say anything.
export const shapeFromWords = (label: string, url?: string): Shape | null => {
  const t = label.trim();
  if (url) return "page";
  if (QUOTED.test(t)) return "quote";
  if (NUMBER.test(t)) return "metric";
  return null;
};

export const shapeOf = (n: Pick<ArchNode, "kind" | "label" | "url" | "shape">): Shape => {
  if (n.shape) return n.shape;
  if (n.kind === "note") return "note";
  return shapeFromWords(n.label, n.kind === "surface" ? n.url : undefined) ?? KIND_SHAPE[n.kind];
};

export const areaOf = (n: Pick<ArchNode, "kind" | "area">): Area | null => n.area ?? KIND_AREA[n.kind];

// The frame a card sits in: the smallest one that holds the card's top-left corner.
export const frameOf = (at: [number, number] | undefined, frames: BoardFrame[] | undefined): BoardFrame | null => {
  if (!at || !frames?.length) return null;
  const inside = frames.filter((f) => at[0] >= f.at[0] && at[1] >= f.at[1] && at[0] <= f.at[0] + f.size[0] && at[1] <= f.at[1] + f.size[1]);
  return inside.sort((a, b) => a.size[0] * a.size[1] - b.size[0] * b.size[1])[0] ?? null;
};

// A card's name at a glance: the whole label when it fits the face, else the head of what it says,
// before the first aside. On a face too small for it, "Local press weekend roundups (Buffalo News, …)"
// reads "Local press weekend roundups…". A cut name always ends in "…", so it never reads as the whole.
// The full words stay in the card's panel and its accessible name. A head under two words keeps the
// whole, and anything still past FACE_WORDS words is cut there. `room` is how many characters the
// face shows: a board face is about 23 a line, two lines by default.
export const FACE_WORDS = 12;
export const FACE_CHARS = 46;
export const faceName = (label: string, room: number = FACE_CHARS): string => {
  const text = label.trim().replace(/\s+/g, " ");
  const quoted = /^[“"](.*)[”"]$/.exec(text);
  const body = quoted ? (quoted[1] ?? text) : text;
  if (text.length <= room && body.split(" ").length <= FACE_WORDS) return quoted ? text : body.replace(/[.,;:]$/, "");
  const cut = /\s\(|,\s|:\s|;\s|\s[—–-]\s|\.\s/.exec(body);
  const aside = cut !== null && body.slice(0, cut.index).trim().split(" ").length >= 2;
  const head = aside ? body.slice(0, cut.index).trim() : body;
  const words = head.split(" ");
  const short = words.length > FACE_WORDS ? `${words.slice(0, FACE_WORDS).join(" ")}…` : aside ? `${head.replace(/[.,;:…]$/, "")}…` : head.replace(/[.,;:]$/, "");
  return quoted ? `“${short}”` : short;
};
