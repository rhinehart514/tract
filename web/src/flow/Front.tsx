// A business opens on itself: everything it does, as one picture (../business). Until anything is drawn
// there's nothing to see, so it opens on being asked what it sells.

import { useState } from "react";
import { addressOf } from "@protocol/client.ts";
import { useLook } from "@/lib/protocol";
import { Business } from "@/business/Business";
import { leading } from "./leading";
import { NewFlow } from "./NewFlow";

// `whole`: the address asked for the business itself, or a part of it, whatever is drawn.
export function Front({ space, words, part, whole }: { space: string; words: string | null; part: string | null; whole: boolean }) {
  const { seen, error } = useLook({ at: addressOf(space), kind: "flow", limit: 50 });
  const flows = seen ? (seen.groups.find((g) => g.kind === "flow")?.things ?? []) : null;
  // Once they've started on the first one, it stays there until it's drawn and opens by itself.
  const [starting, setStarting] = useState(false);
  if (starting) return <NewFlow space={space} />;
  if (whole || (flows && leading(flows))) return <Business space={space} words={words} part={part} />;
  if (flows || error) return <NewFlow space={space} onStart={() => setStarting(true)} />;
  return <div className="canvas-fill h-full" aria-busy="true" />;
}
