// What a drawing is given, and the words and marks they share.

import type { Surface } from "@core/workspace.ts";
import type { Address, Thing } from "@protocol/types.ts";

export interface DrawProps {
  surface: Surface;
  things: Thing[];
  total: number;
  // The workspace's business.
  space: string;
  // The surface's own address, for acts on it.
  at: Address;
  picked: ReadonlySet<string>;
  onPick: (at: Address, name: string, more?: boolean, part?: string) => void;
  // Changes the surface, kept by the server and seen by agents.
  change: (patch: Record<string, unknown>, key?: string) => void;
}
export const count = (n: number): string => (Math.abs(n) >= 10 || Number.isInteger(n) ? Math.round(n).toLocaleString("en-US") : (Math.round(n * 10) / 10).toLocaleString("en-US"));
export const money = (n: number): string => `$${count(n)}`;
export const shortDay = (d: string): string => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const dataIn = <T,>(t: Thing | undefined): T | null => (t?.data as T | undefined) ?? null; // eslint-disable-line @typescript-eslint/no-unnecessary-type-parameters -- the caller names what the thing holds
export const FOCUSABLE = "outline-none focus-visible:ring-2 focus-visible:ring-ring/60";
export const SMALL = `rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-border hover:bg-muted pointer-coarse:py-2.5 ${FOCUSABLE}`;
