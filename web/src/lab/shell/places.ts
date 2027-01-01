// Everywhere there is to go, read once for the sidebar and the menu that finds things.

import { useMemo } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import type { Address } from "@protocol/types.ts";
import { useLook } from "@/lib/protocol";
import { hashOf } from "@/now/where";
import { sentence } from "./words";

export interface Spot {
  at: Address;
  space: string;
  id: string;
  name: string;
  is: "goal" | "flow" | "workspace";
}
const LOOKS = { goal: { kind: "goal", limit: 200 }, flow: { kind: "flow", limit: 100 }, workspace: { kind: "workspace", limit: 100 } } as const;
const GONE = new Set(["away", "ended"]);

export const useSpots = (): Spot[] => {
  const goals = useLook(LOOKS.goal).seen;
  const flows = useLook(LOOKS.flow).seen;
  const spaces = useLook(LOOKS.workspace).seen;
  return useMemo(
    () =>
      ([["goal", goals], ["flow", flows], ["workspace", spaces]] as const).flatMap(([is, seen]) =>
        (seen?.groups.flatMap((g) => g.things) ?? [])
          .map((t): Spot & { gone: boolean } => ({ ...partsOfAddress(t.at), at: t.at, is, name: is === "flow" ? t.name : sentence(t.name), gone: (is === "goal" && GONE.has(t.state?.id ?? "")) || t.state?.label === "Put away" }))
          .filter((s) => !s.gone && !(is === "workspace" && s.id === "main")),
      ),
    [goals, flows, spaces],
  );
};

// What's on record about one business, or every one of them side by side.
export const standHash = (space: string | null): string => (space ? `${hashOf(addressOf(space))}?at=env%2Fstand` : "#/?at=env%2Fstand");
