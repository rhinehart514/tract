// An agent's work on a drawing, looked at often enough to see each box as it's written. A held look
// would be one of the few a browser allows, and this is over in seconds.

import { useEffect, useMemo, useState } from "react";
import type { Address, Thing } from "@protocol/types.ts";
import { typed } from "@core/drawask.ts";
import { soFar, type Flow } from "@core/flow.ts";
import { client } from "@/lib/protocol";

export const going = (t: Thing | null): boolean => !t?.state || t.state.id === "running" || t.state.id === "queued";
export function useWork(work: Address | null): { thing: Thing | null; sketch: Flow | null } {
  const [thing, setThing] = useState<Thing | null>(null);
  useEffect(() => {
    if (!work) return;
    let on = true;
    void (async () => {
      for (let slow = 300; on; ) {
        try {
          const t = (await (await client()).look({ at: work })).thing ?? null;
          if (!on) return;
          setThing(t);
          // One nobody has started yet can wait for as long as it takes an agent to connect.
          if (!going(t) && t?.state?.id !== "open") return;
          slow = going(t) ? 300 : 3000;
        } catch {
          slow = Math.min(slow * 2, 5000);
        }
        await new Promise((r) => window.setTimeout(r, slow));
      }
    })();
    return () => void (on = false);
  }, [work]);
  const mine = thing?.at === work ? thing : null;
  const written = typeof mine?.data?.sketch === "string" ? mine.data.sketch : "";
  const sketch = useMemo(() => {
    if (!written) return null;
    const f = soFar(typed(written).text);
    return f.boxes.length ? f : null;
  }, [written]);
  return { thing: mine, sketch };
}
