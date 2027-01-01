// The environments a person starts from (docs/specs/operating-environment.md): panes over what's on
// record, arranged for one decision each. Opening one writes nothing; keeping it makes it theirs, the
// same workspace a sentence or an agent makes. Pure.

import { paneId, paneKind, type Where } from "../../../src/core/panes.ts";
import type { Surface } from "../../../src/core/workspace.ts";

export interface Start {
  id: string;
  name: string;
  says: string;
  panes: Surface[];
}

// A pane of one kind, as the sentence reader makes it (core/panesaid.ts surfacesOf).
export const paneOf = (kind: string, o: Partial<Surface> & { where?: Where[] } = {}): Surface => {
  const { where, ...rest } = o;
  return {
    id: paneId(kind),
    shows: kind === "business" ? "system" : "list",
    name: paneKind(kind)?.label ?? kind,
    look: { kind, ...(where ? { where } : {}), limit: 200 },
    w: 6,
    ...rest,
  };
};

export const STARTS: Start[] = [
  {
    id: "stand",
    name: "Where things stand",
    says: "What it's all for, the money in and out against it, and where it breaks.",
    panes: [paneOf("goal", { w: 7 }), paneOf("money", { w: 5, follows: "goal" }), paneOf("business", { w: 12, follows: "goal" })],
  },
  {
    id: "approaches",
    name: "Approaches side by side",
    says: "Each way being tried, what it has shown, and the evidence behind it.",
    panes: [paneOf("approach", { w: 12, as: "side" }), paneOf("evidence", { w: 4, follows: "approach" }), paneOf("offer", { w: 4, follows: "approach" }), paneOf("person", { w: 4, follows: "approach" })],
  },
  {
    id: "bets",
    name: "Who gets what",
    says: "What each approach has shown, what it may use next, and what's known already.",
    panes: [paneOf("share", { w: 12 }), paneOf("research", { w: 6 }), paneOf("waiting", { w: 6 })],
  },
  {
    id: "people",
    name: "Who answered and who paid",
    says: "The people, the money they brought and what's written to them.",
    panes: [paneOf("person", { w: 5 }), paneOf("money", { w: 3, follows: "person", name: "Money in", where: [{ field: "way", is: "in" }] }), paneOf("copy", { w: 4, follows: "person" })],
  },
  {
    id: "channel",
    name: "How it works",
    says: "The channel from strangers to money, the next moves and what was done.",
    panes: [paneOf("business", { w: 12 }), paneOf("next", { w: 6 }), paneOf("change", { w: 6 })],
  },
  {
    id: "waiting",
    name: "What needs you",
    says: "Everything waiting on your yes, with the work under way beside it.",
    panes: [paneOf("waiting", { w: 7 }), paneOf("work", { w: 5 })],
  },
  {
    id: "authority",
    name: "What runs without you",
    says: "What you've said agents may do, and everything done under it.",
    panes: [paneOf("authority", { w: 6 }), paneOf("receipt", { w: 6, follows: "authority" })],
  },
];
export const startOf = (id: string): Start | undefined => STARTS.find((s) => s.id === id);

// Said at every business, a pane that names none is about all of them.
export const scoped = (panes: Surface[], all: boolean): Surface[] => (all ? panes.map((s) => (s.look && !s.look.space ? { ...s, look: { ...s.look, space: "*" } } : s)) : panes);
