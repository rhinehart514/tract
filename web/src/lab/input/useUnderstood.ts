// The sentence read as it's typed: what was understood, what Enter will put together and what isn't
// possible yet (kind intent), and the business's own steps to answer a short question from.

import { useEffect, useState } from "react";
import { addressOf } from "@protocol/client.ts";
import type { Composed } from "@core/intentenv.ts";
import type { Model } from "@core/operating.ts";
import { client } from "@/lib/protocol";
import type { Answerable } from "./read";

export interface Understood {
  text: string;
  composed: Composed;
  business: Answerable | null;
  // The answer to a question about a day, from the look into that day.
  day: string | null;
}

export const useUnderstood = (text: string, space: string | null, selected: string | null): Understood | null => {
  const [got, setGot] = useState<Understood | null>(null);
  const words = text.trim();
  useEffect(() => {
    if (words.length < 3) return;
    const stop = new AbortController();
    const t = window.setTimeout(() => {
      void (async () => {
        const c = await client();
        const seen = await c.look({ at: addressOf(space ?? "~", "intent", words), ...(selected ? { where: [{ field: "selected", is: selected }] } : {}) }, stop.signal);
        const composed = seen.thing?.data as unknown as Composed | undefined;
        if (!composed) return;
        const at = composed.step?.space ?? composed.spaces[0]?.space;
        const model = at ? ((await c.look({ at: addressOf(at, "business", "now") }, stop.signal)).thing?.data as unknown as { model: Model } | undefined)?.model : undefined;
        const around = composed.surfaces.find((s) => s.as === "timeline")?.at?.[0];
        const day = around ? ((await c.look({ at: around }, stop.signal)).thing?.says ?? null) : null;
        if (!stop.signal.aborted) setGot({ text: words, composed, business: model ? { name: model.name, steps: model.path.steps, earns: model.path.earns, holds: model.holds } : null, day });
      })().catch(() => undefined);
    }, 140);
    return () => {
      stop.abort();
      window.clearTimeout(t);
    };
  }, [words, space, selected]);
  return words.length < 3 ? null : got;
};
