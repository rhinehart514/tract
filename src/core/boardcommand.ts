// What you type to Claude that the app can do on its own, at once and for free: change how the board
// is shown (Map, Flow, Tree, List; Think or Run), tidy it, fit it, or go to a section. Anything else,
// moving cards and sections included, goes to Claude, which arranges them with arrange_board.
// Only short commands match: a sentence that mentions "flow" in passing is a question for Claude.

export type BoardCommand =
  | { kind: "layout"; layout: "branches" | "map" | "flow" | "tree" | "list" }
  | { kind: "mode"; mode: "think" | "run" }
  | { kind: "tidy" }
  | { kind: "fit" }
  | { kind: "section"; section: string };

const LAYOUTS = ["branches", "map", "flow", "tree", "list"] as const;
// Words that can lead a command and words that can trail it; neither changes what it means.
const LEAD = /^(?:please\s+)?(?:(?:(?:switch|change|go|flip|move)\s+)?(?:back\s+)?(?:to|into)\s+(?:the\s+|an?\s+)?|(?:show|view|see|open|use|make)\s+(?:it\s+|me\s+)?(?:as\s+|in\s+)?(?:an?\s+|the\s+)?|(?:zoom|jump|take me|go)\s+(?:in\s+)?(?:to|on)\s+(?:the\s+)?)?/;
const TRAIL = /\s+(?:view|layout|mode|section|please|now|for me|the board|board|it)$/;

const clean = (said: string): string => {
  let t = said.toLowerCase().trim().replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  t = t.replace(LEAD, "");
  for (let i = 0; i < 3; i++) t = t.replace(TRAIL, "");
  return t.trim();
};

// `sections` are the board's section names (Market, Product, Presence, Distribution, Growth).
export const boardCommand = (said: string, sections: readonly string[] = []): BoardCommand | null => {
  const raw = said.trim();
  // A command is a few words; a longer ask is for Claude.
  if (!raw || raw.length > 48 || raw.split(/\s+/).length > 7) return null;
  const t = clean(raw);
  if ((LAYOUTS as readonly string[]).includes(t)) return { kind: "layout", layout: t as (typeof LAYOUTS)[number] };
  if (t === "flowchart" || t === "columns") return { kind: "layout", layout: "flow" };
  if (t === "think" || t === "thinking") return { kind: "mode", mode: "think" };
  if (t === "run" || t === "running" || t === "numbers") return { kind: "mode", mode: "run" };
  if (/^(?:tidy|tidy up|clean up|clean it up|lay it out|lay out|arrange|sort into sections|tidy into (?:frames|sections))$/.test(t)) return { kind: "tidy" };
  if (/^(?:fit|zoom to fit|fit to screen|show everything|show all|everything|zoom out|whole board)$/.test(t)) return { kind: "fit" };
  const section = sections.find((s) => s.toLowerCase() === t);
  return section ? { kind: "section", section } : null;
};

// What the thread says once it's done, in a few words.
export const boardCommandDone = (c: BoardCommand): string => {
  if (c.kind === "layout") return c.layout === "branches" ? "Showing main and its branches" : `Showing the board as ${c.layout === "map" ? "the Map" : `a ${c.layout.charAt(0).toUpperCase()}${c.layout.slice(1)}`}`;
  if (c.kind === "mode") return c.mode === "think" ? "Thinking: numbers quiet, notes and ideas forward" : "Running: numbers and status back";
  if (c.kind === "tidy") return "Tidied the board into its sections";
  if (c.kind === "fit") return "Fitted the whole board";
  return `Went to ${c.section}`;
};

// Think has something to bring forward only when the board holds an idea or a note. Without one it
// would look just like Run, so the switch isn't offered.
export const canThink = (nodes: { kind: string; status?: string }[]): boolean => nodes.some((n) => n.kind === "note" || n.status === "idea");
