// Every act Cofork has, as it describes itself (`look ~ kind act`), so nothing is offered that isn't
// there, and an act added tomorrow can be asked for without a line here.

import { useMemo } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import type { Can } from "@protocol/types.ts";
import { useOnce } from "@/lib/protocol";

export interface Act {
  id: string;
  label: string;
  then: string;
  instant: boolean;
  input: Record<string, unknown>;
}
const INPUT = "Its input: ";

export function useActs(): { acts: Act[]; of: (id: string) => Act | undefined } {
  const { seen } = useOnce({ at: "~", kind: "act", limit: 200 });
  return useMemo(() => {
    const acts = (seen?.groups.flatMap((g) => g.things) ?? []).map((t): Act => {
      const line = t.more?.find((m) => m.startsWith(INPUT));
      let input: Record<string, unknown> = {};
      try {
        input = line ? (JSON.parse(line.slice(INPUT.length)) as Record<string, unknown>) : {};
      } catch {
        // A form that can't be read is an act asked for with nothing.
      }
      return { id: partsOfAddress(t.at).id, label: t.name, then: t.says, instant: t.more?.includes("It happens when it's said.") ?? false, input };
    });
    const by = new Map(acts.map((a) => [a.id, a]));
    return { acts, of: (id: string) => by.get(id) };
  }, [seen]);
}

// Only what the act takes, of what there is to give it.
export const fitted = (act: Act | undefined, give: Record<string, unknown>): Record<string, unknown> => {
  const takes = (act?.input.properties ?? null) as Record<string, unknown> | null;
  return Object.fromEntries(Object.entries(give).filter(([k, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && !v.length) && (!takes || k in takes)));
};
export const canOf = (a: Act): Can => ({ act: a.id, label: a.label, then: a.then, needs: a.instant ? "nothing" : "yes", undo: null, input: a.input });
