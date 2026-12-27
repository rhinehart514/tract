// Yes or no to something that waits, where it is. What's on screen is pinned while it's being read:
// a yes covers those words and no others, so when the thing changes underneath, the new words are
// shown and asked about again.

import { useId, useRef, useState } from "react";
import type { Receipt, Thing } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { answer } from "@/lib/protocol";

export type Settled = { thing: Thing; says: string; undo: string | null; at: string; yes: boolean };

export function Answer({ thing, onSettled }: { thing: Thing; onSettled: (s: Settled) => void }) {
  const [read, setRead] = useState(thing.waits);
  const [note, setNote] = useState<{ says: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const plan = useRef<HTMLDivElement>(null);
  const id = useId();
  if (!read) return null;
  // What waits now, when it isn't what's being read.
  const newer = thing.waits && thing.waits.digest !== read.digest ? thing.waits : null;
  const show = (w: NonNullable<Thing["waits"]>, says: string) => {
    setRead(w);
    setNote({ says, bad: false });
    plan.current?.focus();
  };
  const say = async (yes: boolean) => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    let r: Receipt;
    try {
      r = await answer(thing.at, read.digest, yes);
    } catch (e) {
      setBusy(false);
      return setNote({ says: `${(e as Error).message} Nothing was answered.`, bad: true });
    }
    setBusy(false);
    if (r.was === "done") onSettled({ thing, says: r.says, undo: yes ? read.plan.undo : null, at: r.at, yes });
    else if (r.was === "stale" && r.now.waits) show(r.now.waits, "It changed while you were reading. This is how it is now.");
    else setNote({ says: r.was === "refused" || r.was === "stale" ? r.says : "It wasn't taken. Try again.", bad: true });
  };
  return (
    <div className="space-y-3">
      <div role="alert" className="empty:hidden">
        {note && <p className={note.bad ? "text-sm text-destructive" : "text-sm font-medium text-foreground"}>{note.says}</p>}
      </div>
      <div ref={plan} id={id} tabIndex={-1} role="group" aria-label="What you're saying yes or no to" className="space-y-2 border-l-2 border-border pl-4 outline-none focus-visible:border-ring">
        {/* Whole, whatever its length: this is what a yes covers. */}
        <p className="max-w-[70ch] text-sm wrap-anywhere whitespace-pre-wrap text-foreground">{read.plan.shows}</p>
        <p className="text-xs text-muted-foreground">
          {read.plan.by.is === "source" ? "" : `Asked for by ${read.plan.by.name}. `}
          {read.plan.undo ? `To undo: ${read.plan.undo}` : "It can't be undone."}
        </p>
      </div>
      {newer && (
        <p className="text-sm text-foreground">
          This has changed since you opened it.{" "}
          <button type="button" className="underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11" onClick={() => show(newer, "This is how it is now.")}>
            Read the new one
          </button>
        </p>
      )}
      {/* Not `disabled` while it sends: that would drop the focus of whoever pressed it. */}
      <div className="flex gap-2">
        <Button aria-describedby={id} aria-disabled={busy} className="min-w-20 aria-disabled:opacity-50 pointer-coarse:min-h-11" onClick={() => void say(true)}>
          Yes
        </Button>
        <Button aria-describedby={id} aria-disabled={busy} variant="secondary" className="min-w-20 aria-disabled:opacity-50 pointer-coarse:min-h-11" onClick={() => void say(false)}>
          No
        </Button>
      </div>
    </div>
  );
}
