// What a new surface is when somebody adds one by hand: the least that stands, ready to be changed by
// them or an agent. And what an empty workspace offers to start from.

import { newIdIn, type Shows, type Surface, type Workspace } from "@core/workspace.ts";
import { KINDS } from "./intent";

const NAMES: Partial<Record<Shows, string>> = { canvas: "Ideas", document: "Notes", list: "Waiting on you", compare: "Side by side", model: "Numbers", run: "Agents at work", preview: "Preview", proof: "What backs it", made: "Something new" };

export const starter = (w: Workspace, shows: Shows, o: Partial<Surface> = {}): Surface | null => {
  const name = o.name ?? NAMES[shows] ?? KINDS.find((k) => k.shows === shows)?.label ?? shows;
  const base = { id: newIdIn(w, name), shows, name };
  const more: Partial<Surface> =
    shows === "canvas" ? { look: { kind: "idea", limit: 60 } }
    : shows === "document" ? { text: "" }
    : shows === "list" ? { look: { kind: "waiting", limit: 50 } }
    : shows === "run" ? { look: { kind: "work", limit: 30 } }
    : shows === "compare" ? { options: [], rows: [] }
    : shows === "model" ? { model: { months: 12, inputs: [{ id: "people", name: "People a month", value: 1000 }, { id: "buy", name: "Buy, of every 100", value: 2, min: 0, max: 20, unit: "%" }, { id: "price", name: "Price", value: 20, unit: "$" }], outputs: [{ id: "revenue", name: "Comes in a month", is: "people * buy / 100 * price", unit: "$" }] } }
    : {};
  const s: Surface = { ...base, ...more, ...o, id: base.id };
  // These stand only once there's something for them to show.
  if (shows === "made" && !s.html) return null;
  if ((shows === "proof" || shows === "loop") && !s.at?.length) return null;
  return s;
};
// The kinds somebody can add with nothing picked and nothing typed.
export const ADDABLE: Shows[] = ["canvas", "document", "compare", "model", "list", "run", "preview"];

export const STARTING: { label: string; shows?: Shows; agent?: true; file?: true }[] = [
  { label: "A file, or drop one anywhere", file: true },
  { label: "Ideas laid out", shows: "canvas" },
  { label: "Numbers to play with", shows: "model" },
  { label: "A page of notes", shows: "document" },
  { label: "Hand it to an agent", agent: true },
];
