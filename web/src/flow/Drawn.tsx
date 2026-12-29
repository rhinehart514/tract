// What a sentence is turning into: the agent's work on it, watched until it's over.

import { useState } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import type { Address, Thing } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { askFor, askId, useLook } from "@/lib/protocol";

// The work an answer names, like "shop/work/3".
export const workIn = (says: string): Address | null => /[a-z0-9-]+\/work\/\d+/.exec(says)?.[0] ?? null;

export function Drawn({ work, words, onClose }: { work: Address; words: string; onClose: () => void }) {
  const thing: Thing | null = useLook({ at: work }).seen?.thing ?? null;
  const state = thing?.state?.id;
  const [note, setNote] = useState("");
  const stop = thing?.can?.find((c) => c.act === "stop");
  const going = !state || state === "running";
  return (
    <div role="status" className="w-full space-y-1 rounded-tile bg-background px-4 py-3 text-left text-sm shadow-float ring-1 ring-border">
      <p className="flex items-center gap-2 font-medium">
        {going && <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-selection motion-safe:animate-pulse" />}
        <span className="min-w-0 flex-1">{going ? "Being drawn" : state === "open" ? "Not drawn yet" : state === "failed" ? "It couldn't be drawn" : "The agent is done"}</span>
        {stop && state === "running" ? (
          <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => void askFor({ id: askId(), space: partsOfAddress(work).space, can: stop, on: work, input: {} }).then((r) => r.was === "refused" && setNote(r.says))}>
            Stop
          </Button>
        ) : (
          !going && (
            <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={onClose}>
              Close
            </Button>
          )
        )}
      </p>
      <p className="max-h-24 overflow-y-auto wrap-anywhere text-muted-foreground" data-scroll>
        {state === "open" ? "No agent can start from here. The next one that connects draws it." : going ? `“${words}”` : thing?.says}
      </p>
      {note && <p className="text-destructive">{note}</p>}
    </div>
  );
}
