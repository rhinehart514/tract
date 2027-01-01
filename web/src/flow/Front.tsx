// A business opens on its drawing: the one that's running, or else the one last worked on. Until it has
// one, it opens on being asked what it sells.

import { useState } from "react";
import { addressOf } from "@protocol/client.ts";
import type { Thing } from "@protocol/types.ts";
import { useLook } from "@/lib/protocol";
import { leading } from "./leading";
import { FlowView } from "./FlowView";
import { NewFlow } from "./NewFlow";

const NEW = "new";
export function Front({ space }: { space: string }) {
  const { seen, error } = useLook({ at: addressOf(space), kind: "flow", limit: 50 });
  const flows: Thing[] | null = seen ? (seen.groups.find((g) => g.kind === "flow")?.things ?? []) : null;
  // Settled once: another one being turned on, or finished, never takes this one from under anybody.
  // Putting this one away is the exception.
  const [stays, setStays] = useState<string | null>(null);
  const gone = flows !== null && stays !== null && stays !== NEW && leading(flows.filter((f) => f.at === stays)) === undefined;
  const first = flows ? leading(flows)?.at : undefined;
  if (gone || (stays === null && first)) setStays(first ?? null);
  if (stays && stays !== NEW) return <FlowView key={stays} at={stays} named />;
  // Having none may be old news: it stays on the question only once they've started answering it.
  if (flows || error) return <NewFlow space={space} onStart={() => setStays(NEW)} />;
  return <div className="canvas-fill h-full" aria-busy="true" />;
}
