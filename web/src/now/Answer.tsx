// Yes or no to something that waits, where it is. What's on screen is pinned while it's being read:
// a yes covers those words and no others, so when the thing changes underneath, the new words are
// shown and asked about again.

import { useId, useRef, useState } from "react";
import type { Plan, Receipt, Thing } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { answer, nameOf } from "@/lib/protocol";
import { LINK } from "./link";

export type Settled = { thing: Thing; says: string; undo: string | null; at: string; yes: boolean; input: Record<string, unknown> };

// Said once by Tract on every go-on, so it isn't news.
const SENDS = "Tract sends nothing. If these words are for somebody, posting them is yours.";
// Yeses that only start Tract's own upkeep: their name says enough, and the rest is a tap away.
const UPKEEP = new Set(["work", "check-commits", "advice"]);
const hostOf = (url: string): string => {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
};
const textOf = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

// What's on the card and what's behind Details. Together they're the whole plan: any line of it that
// isn't accounted for is shown, with Details open, so a yes never covers what couldn't be read.
export const cardOf = (p: Plan) => {
  const goOn = p.act === "go-on";
  const words = goOn ? textOf(p.input.words) : null;
  const who = goOn ? textOf(p.input.who) : null;
  const url = goOn ? textOf(p.input.url) : null;
  const says = goOn ? textOf(p.input.says) : null;
  if (goOn && says) {
    let left = p.shows;
    for (const part of [says, words && `The words, exactly:\n${words}`, who && `For: ${who}`, url, SENDS]) if (part) left = left.replace(part, () => "");
    left = left.replace(/\n{2,}/g, "\n").trim();
    const link = url && /^https?:\/\//i.test(url) ? url : null;
    const odd = Boolean(left) || Boolean(url && !url.startsWith("https://")) || p.by.name !== "Tract" || p.spends !== undefined;
    return { words, who, main: words ? null : says, rest: [...(words ? [says] : []), ...(left ? [left] : [])], link, odd, sends: true, boxes: [] };
  }
  const parts = p.shows.split("\n\n");
  // Turning a drawing on: the limits and what reaches people lead. Box by box is folded under them, and
  // isn't read until it's opened.
  const limits = p.act === "turn-on" ? parts.findIndex((x) => x.startsWith("It takes at most ")) : -1;
  if (limits > 1) {
    const boxes = parts.slice(1, limits);
    const alone = boxes.filter((b) => b.includes("without showing you first"));
    return { words: null, who: null, main: [parts[0], ...parts.slice(limits), ...alone].join("\n"), rest: [], link: null, odd: false, sends: false, boxes: boxes.filter((b) => !alone.includes(b)) };
  }
  const upkeep = p.by.is === "source" && UPKEEP.has(p.act) && p.spends === undefined && parts.length > 1 && !p.shows.includes("\nWhy:");
  // Anything an agent or a program asks for, or that costs money, is read with everything showing.
  return { words: null, who: null, main: upkeep ? (parts[0] ?? p.shows) : p.shows, rest: upkeep ? parts.slice(1) : [], link: null, odd: p.by.is !== "source" || p.spends !== undefined, sends: false, boxes: [] };
};

// `quiet`: one of several on screen, where only one button is the solid one. `named`: who it's for is
// already said above it.
export function Answer({ thing, onSettled, quiet = false, named = false }: { thing: Thing; onSettled: (s: Settled) => void; quiet?: boolean; named?: boolean }) {
  const [read, setRead] = useState(thing.waits);
  const [note, setNote] = useState<{ says: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const plan = useRef<HTMLDivElement>(null);
  // The plan whose boxes have been opened: a redrawn one is read again.
  const [seenBoxes, setSeenBoxes] = useState("");
  const fold = useRef<HTMLDetailsElement>(null);
  const id = useId();
  if (!read) return null;
  // What waits now, when it isn't what's being read.
  const newer = thing.waits && thing.waits.digest !== read.digest ? thing.waits : null;
  const show = (w: NonNullable<Thing["waits"]>, says: string) => {
    setRead(w);
    setNote({ says, bad: false });
    plan.current?.focus();
  };
  const card = cardOf(read.plan);
  const unread = card.boxes.length > 0 && seenBoxes !== read.digest;
  const say = async (yes: boolean) => {
    if (busy) return;
    if (yes && unread && fold.current) {
      fold.current.open = true;
      fold.current.querySelector("summary")?.focus();
      return setNote({ says: "Read what each box does, then say yes.", bad: false });
    }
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
    if (r.was === "done") onSettled({ thing, says: r.says, undo: yes ? read.plan.undo : null, at: r.at, yes, input: read.plan.input });
    else if (r.was === "stale" && r.now.waits) show(r.now.waits, "It changed while you were reading. This is how it is now.");
    else setNote({ says: r.was === "refused" || r.was === "stale" ? r.says : "It wasn't taken. Try again.", bad: true });
  };
  return (
    <div className="space-y-3">
      <div role="alert" className="empty:hidden">
        {note && <p className={note.bad ? "text-sm text-destructive" : "text-sm font-medium text-foreground"}>{note.says}</p>}
      </div>
      <div ref={plan} id={id} tabIndex={-1} role="group" aria-label="What you're saying yes or no to" className="space-y-2 border-l-2 border-border pl-4 outline-none focus-visible:border-ring">
        {/* Which drawing: the plan's own words don't name it. */}
        {card.boxes.length > 0 && read.plan.on && <p className="text-sm font-medium text-foreground">{nameOf(read.plan.on)}</p>}
        {card.who && !named && <p className="text-xs text-muted-foreground">For {card.who}</p>}
        {/* The words whole, whatever their length: they're what's decided. */}
        {card.words && <p className="max-w-[60ch] text-lg leading-snug wrap-anywhere whitespace-pre-wrap text-foreground">{card.words}</p>}
        {card.main && <p className="max-w-[70ch] text-sm wrap-anywhere whitespace-pre-wrap text-foreground">{card.main}</p>}
        {card.boxes.length > 0 && (
          <details key={`${read.digest} boxes`} ref={fold} onToggle={(e) => e.currentTarget.open && setSeenBoxes(read.digest)} className="text-sm text-foreground">
            <summary className="w-fit cursor-pointer rounded-item underline decoration-border underline-offset-4 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3">What each box does ({card.boxes.length})</summary>
            <div className="max-w-[70ch] space-y-1.5 pt-1 wrap-anywhere">
              {card.boxes.map((b) => <p key={b}>{b}</p>)}
            </div>
          </details>
        )}
        <details key={read.digest} open={card.odd} className="group/d text-xs text-muted-foreground">
          <summary className="w-fit cursor-pointer rounded-item underline decoration-border underline-offset-4 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3">Details</summary>
          <div className="max-w-[70ch] space-y-1 pt-1 wrap-anywhere whitespace-pre-wrap">
            {card.rest.map((r) => <p key={r}>{r}</p>)}
            {card.link && (
              <p>
                <a href={card.link} title={card.link} target="_blank" rel="noreferrer" className={LINK}>
                  {hostOf(card.link)}
                </a>
              </p>
            )}
            {card.sends && <p>Tract sends nothing.</p>}
            <p>
              {read.plan.by.is === "source" || card.sends ? "" : `Asked for by ${read.plan.by.name}. `}
              {read.plan.undo ? `To undo: ${read.plan.undo}` : "It can't be undone."}
            </p>
          </div>
        </details>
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
      <div className="flex flex-wrap gap-2">
        <Button data-answer="yes" variant={quiet ? "secondary" : "default"} aria-describedby={id} aria-disabled={busy} className="min-w-20 max-sm:flex-1 aria-disabled:opacity-50 pointer-coarse:min-h-11" onClick={() => void say(true)}>
          {read.plan.act === "use" ? "Use these words" : "Yes"}
        </Button>
        <Button data-answer="no" aria-describedby={id} aria-disabled={busy} variant={quiet ? "ghost" : "secondary"} className="min-w-20 max-sm:flex-1 aria-disabled:opacity-50 pointer-coarse:min-h-11" onClick={() => void say(false)}>
          No
        </Button>
        {(read.plan.act === "use" || read.plan.act === "approve") && (
          <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => void navigator.clipboard.writeText(read.plan.shows).then(() => setNote({ says: "Copied.", bad: false }), () => setNote({ says: "Couldn't copy here: select the words instead.", bad: true }))}>
            Copy
          </Button>
        )}
      </div>
    </div>
  );
}
