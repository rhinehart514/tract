// What a sentence is turning into: the agent's work on it, until it's over.

import { useState } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import type { Address, Thing } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { askFor, askId } from "@/lib/protocol";
import { going } from "./useWork";

// The work an answer names, like "shop/work/3".
export const workIn = (says: string): Address | null => /[a-z0-9-]+\/work\/\d+/.exec(says)?.[0] ?? null;

export function Drawn({ work, thing, words, onClose }: { work: Address; thing: Thing | null; words: string; onClose: () => void }) {
  const state = thing?.state?.id;
  const [note, setNote] = useState("");
  const stop = thing?.can?.find((c) => c.act === "stop");
  const on = going(thing);
  return (
    <div role="status" className="w-full max-w-xl space-y-1 rounded-tile bg-background px-4 py-2 text-left text-sm shadow-card ring-1 ring-border">
      <p className="flex min-h-8 items-center gap-2 font-medium">
        {on && <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-success motion-safe:animate-pulse" />}
        <span className="min-w-0 flex-1 truncate">{state === "queued" ? `Claude starts on “${words}” when another drawing is done` : on ? `Claude is drawing “${words}”` : state === "open" ? "Not drawn yet" : state === "failed" ? "It couldn't be drawn" : "Claude is done"}</span>
        {stop && on ? (
          <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => void askFor({ id: askId(), space: partsOfAddress(work).space, can: stop, on: work, input: {} }).then((r) => r.was === "refused" && setNote(r.says))}>
            Stop
          </Button>
        ) : (
          !on && (
            <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={onClose}>
              {state === "failed" ? "Back to my words" : "Close"}
            </Button>
          )
        )}
      </p>
      {!on && (
        <p className="max-h-24 overflow-y-auto wrap-anywhere text-muted-foreground" data-scroll>
          {state === "open" ? "No agent can start from here. The next one that connects draws it." : thing?.says}
        </p>
      )}
      {note && <p className="text-destructive">{note}</p>}
    </div>
  );
}
