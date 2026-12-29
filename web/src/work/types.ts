// What a surface is given and what it can do, whichever kind it is (docs/adr/0043). A surface draws
// what it's handed and says what changed; it reads nothing by itself and keeps nothing a person would
// miss. So the same surface can be moved, forked, reused and changed by an agent while it's being used.

import type { ComponentType } from "react";
import type { Op, Patch, Surface } from "@core/workspace.ts";
import type { Address, Thing } from "@protocol/types.ts";
import type { Outcome } from "@/lib/protocol";

// Something a person has picked: a thing, or a part of a surface ("the row Price", "the input Churn").
export interface Picked {
  // The thing's address, or the surface's own when it's a part of one.
  at: Address;
  name: string;
  // A stable id for a part, within its surface. Left out for a thing.
  part?: string;
}
export const pickKey = (p: Pick<Picked, "at" | "part">): string => (p.part ? `${p.at}#${p.part}` : p.at);

export interface SurfaceProps {
  surface: Surface & { long?: true };
  // The surface's own address, and the workspace's business.
  at: Address;
  space: string;
  // What it shows, read live: its `at` first, then what its `look` found. `total` can be more.
  things: Thing[];
  total: number;
  // What's picked anywhere in the workspace, by pickKey. The same thing in two surfaces is picked in both.
  picked: ReadonlySet<string>;
  // `more`: adds it or takes it out (Shift or Command held). Null picks nothing.
  onPick: (p: Picked | null, more?: boolean) => void;
  // Opens it beside the workspace, in the inspector.
  onOpen: (p: Picked) => void;
  // Changes this surface: shown at once, said to the server, undone with Command Z. `after` waits for a
  // gesture to settle: calls with the same key within it are one change ("drag:n1").
  change: (patch: Omit<Patch, "id">, o?: { key?: string }) => void;
  // Any other change to the workspace: a new surface beside this one.
  arrange: (ops: Op[]) => void;
  // Asks for any act Cofork has, on anything. An act that needs a yes opens its plan for the person.
  ask: (act: string, on: Address, input?: Record<string, unknown>) => Promise<Outcome>;
  // It fills the workspace, or it has the keyboard.
  full: boolean;
  active: boolean;
  // Its own room, in pixels, so it can recompose itself.
  width: number;
  height: number;
}
export type SurfaceView = ComponentType<SurfaceProps>;
