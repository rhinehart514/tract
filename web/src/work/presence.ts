// Which surfaces an agent has just touched, so their name can be shown on the edge of them. Pure.

import type { Surface } from "../../../src/core/workspace.ts";

export interface Change {
  n: number;
  by: { name: string; is: string };
  says: string;
  at: string;
  undone?: boolean;
}

// How long a name stays on a card after the last thing it did there.
export const STAYS = 15_000;

// Surfaces that are new or different. Where one sits among the others isn't a change to it.
export const changed = (was: Surface[], now: Surface[]): string[] => {
  const had = new Map(was.map((s) => [s.id, JSON.stringify(s)]));
  return now.filter((s) => had.get(s.id) !== JSON.stringify(s)).map((s) => s.id);
};

// The times Cofork keeps have no zone on them: they're UTC.
export const when = (at: string): number => Date.parse(/[zZ]$|[+-]\d\d(:?\d\d)?$/.test(at) ? at : `${at.replace(" ", "T")}Z`);

// Names in what a change says ("Added “Pricing”."), for what was done just before this page was open.
export const named = (says: string, surfaces: Surface[]): string[] => surfaces.filter((s) => says.includes(`“${s.name}”`)).map((s) => s.id);

// Who has just touched what. `was` is null the first time it's seen: then only the history of the last
// moment says anything.
export const touched = (was: { n: number; surfaces: Surface[] } | null, now: { n: number; surfaces: Surface[] }, history: Change[], at: number): Map<string, string> => {
  const out = new Map<string, string>();
  const agents = history.filter((h) => h.by.is === "agent" && (was ? h.n > was.n : at - when(h.at) < STAYS));
  const last = agents[0];
  if (!last) return out;
  if (was) {
    // Every change since is an agent's or a person's own, already on screen: what's different now that
    // the changes name is theirs.
    const ids = changed(was.surfaces, now.surfaces);
    for (const h of [...agents].reverse()) for (const id of named(h.says, now.surfaces)) if (ids.includes(id)) out.set(id, h.by.name);
    for (const id of ids) if (!out.has(id) && agents.length === history.filter((h) => h.n > was.n).length) out.set(id, last.by.name);
  } else for (const h of [...agents].reverse()) for (const id of named(h.says, now.surfaces)) out.set(id, h.by.name);
  return out;
};
