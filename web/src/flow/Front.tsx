// A business opens on itself: everything it does, as one picture (../business). Until anything is drawn
// or known there's nothing to see, so it opens on being asked what it sells.

import { useState } from "react";
import { addressOf } from "@protocol/client.ts";
import { useLook } from "@/lib/protocol";
import { Business } from "@/business/Business";
import { useModel } from "@/business/useModel";
import { hasBegun } from "./begun";
import { leading } from "./leading";
import { NewFlow } from "./NewFlow";

// `whole`: the address asked for the business itself, or a part of it, whatever is drawn.
export function Front({ space, words, part, whole }: { space: string; words: string | null; part: string | null; whole: boolean }) {
  const { seen, error } = useLook({ at: addressOf(space), kind: "flow", limit: 50 });
  const flows = seen ? (seen.groups.find((g) => g.kind === "flow")?.things ?? []) : null;
  const bare = flows !== null && !leading(flows);
  // What it sells is known already, as when it was brought in from a folder that says: never asked again.
  const { model, error: unread } = useModel(space);
  const known = model?.parts.some((p) => p.kind === "offer" && p.state === "on") ?? false;
  // Once they've started on the first one, it stays there until it's drawn and opens by itself.
  const [starting, setStarting] = useState(() => hasBegun(space));
  if (starting) return <NewFlow space={space} />;
  if (whole || known || (flows && !bare)) return <Business space={space} words={words} part={part} />;
  if (model || unread || error) return <NewFlow space={space} onStart={() => setStarting(true)} />;
  return <div className="canvas-fill h-full" aria-busy="true" />;
}
