// What's on this computer that isn't a business here yet (docs/adr/0062), read again whenever the person
// comes back to the window: a project begun in another program since is there without being looked for.

import { useEffect, useMemo, useState } from "react";
import type { Thing } from "@protocol/types.ts";
import type { Found } from "@core/found.ts";
import { HOSTED } from "@/lib/hosted";
import { sayShown } from "@/lab/shell/data";
import { sayMine, useOnce } from "@/lib/protocol";

export type Project = Found & { state: string; likely: boolean; input: Record<string, unknown>; shows: string; space: string };
const NONE: Thing[] = [];
const ASK = { kind: "found", limit: 200 } as const;
const projectOf = (t: Thing): Project => {
  const d = t.data as unknown as { found: Found; input: Record<string, unknown>; shows: string; likely: boolean; space: string };
  return { ...d.found, state: t.state?.id ?? "", likely: d.likely, input: d.input, shows: d.shows, space: d.space };
};
export const useFound = (on = true): { all: Project[]; ready: boolean; error: Error | null; again: () => void } => {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const back = () => document.visibilityState === "visible" && setTick((n) => n + 1);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => (document.removeEventListener("visibilitychange", back), window.removeEventListener("focus", back));
  }, []);
  const { seen, error } = useOnce(on && !HOSTED ? ASK : null, tick);
  const things = seen?.groups[0]?.things ?? NONE;
  return { all: useMemo(() => things.map(projectOf), [things]), ready: HOSTED || seen !== null, error, again: () => setTick((n) => n + 1) };
};
// The ones that haven't been said no to.
export const foundOf = (all: Project[]): Project[] => all.filter((p) => p.state !== "left-out");

// Brings it in, and where it is now. What it would write was on screen, and the yes is to exactly that.
export const bringIn = async (p: Project): Promise<string> => {
  const r = await sayShown(p.shows, [{ is: "want", space: "~", act: "bring-in", input: p.input }]);
  const space = r.bad ? undefined : / is in: ([^\s]+?)\.(\s|$)/.exec(r.says)?.[1];
  if (!space) throw new Error(r.bad ? r.says : "It wasn't brought in. Try again.");
  return space;
};
export const leaveOut = async (p: Project, back = false): Promise<void> => {
  const r = await sayMine({ space: "~", act: "leave-out", input: { id: p.id, ...(back ? { back: true } : {}) } });
  if (r.was !== "done") throw new Error(r.was === "refused" ? r.says : "That wasn't kept. Try again.");
};
