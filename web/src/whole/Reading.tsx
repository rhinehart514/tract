// One thing read whole before it's answered: a change drawn where it would go, the words of something an
// agent asked for, words to send, or every one of several. A yes here covers what's on screen.

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Mini, newIn } from "@/flow/Mini";
import { News } from "@/flow/News";
import { readFlow, type Flow } from "@core/flow.ts";
import { pressAll, receiptWords, sayChange, useOnceAt } from "@/lab/shell/data";
import { note } from "@/lab/shell/ctx";
import { sayMine, useLook } from "@/lib/protocol";
import { Answer } from "@/now/Answer";
import { PostIt, sayPosted } from "@/now/PostIt";
import { hashOf } from "@/now/where";
import { wordsOf, type Ready } from "./deck";
import type { Leads } from "./Lead";

const drawnIn = (text: string): Flow | null => {
  try {
    return readFlow(text);
  } catch {
    return null;
  }
};
// The drawing a change is on, looked at only while it's being read.
const useFlowAt = (space: string, at: string | null) => useLook(at ? { at: space, kind: "flow", limit: 50 } : null).seen?.groups.find((g) => g.kind === "flow")?.things.find((t) => t.at === at);
const TALL = "pointer-coarse:min-h-11";
const BODY = "min-h-0 flex-1 space-y-4 overflow-y-auto p-4 md:p-5";

export function Reading({ card: c, of, close }: { card: Ready; of: Leads; close: () => void }) {
  const at = c.is === "answer" || c.is === "post" ? c.at : null;
  const { seen, error } = useOnceAt(at);
  const flow = useFlowAt(c.space, c.is === "change" ? c.change.at : null);
  const finish = (run: Parameters<Leads["done"]>[1]) => (of.done(c.key, run), close());
  if (c.is === "change") {
    const { change: x, move } = c;
    const [now, was] = [drawnIn(x.text), drawnIn(x.was)];
    const shown = x.drops.length ? was : now;
    return (
      <div className={BODY}>
        {shown && was && now && <a href={hashOf(x.at)} className="block rounded-tile outline-none focus-visible:ring-2 focus-visible:ring-selection"><Mini flow={shown} text={x.drops.length ? x.was : x.text} fresh={x.drops.length ? undefined : newIn(now, was)} drops={x.drops} label={`The drawing with the change in it. ${move.move}`} className="h-64" /></a>}
        <div className="space-y-1">{flow && <p className="text-sm text-muted-foreground">{flow.name}</p>}<h2 className="text-base font-medium">{move.move}</h2><p className="text-sm text-muted-foreground">{move.why} {x.keeps}</p></div>
        <News change={x} />
        <div className="flex flex-wrap gap-2">
          <Button data-answer="yes" className={TALL} onClick={() => finish(() => sayChange(move))}>{move.label}</Button>
          <Button data-answer="no" variant="secondary" className={TALL} onClick={() => finish(() => sayMine({ space: c.space, act: "pass", on: x.at, input: { idea: x.id } }).then((r) => (r.was === "done" ? { says: "Left out.", bad: false } : { ...receiptWords(r), bad: true })))}>Not this</Button>
        </div>
      </div>
    );
  }
  if (c.is === "move") {
    const m = c.move;
    return (
      <div className={BODY}>
        <p className="text-sm text-muted-foreground">{m.why}</p>
        <ul aria-label="All of them" className="divide-y divide-border text-sm">{m.items.map((i) => <li key={i.at} className="py-2 wrap-anywhere">{i.says}{i.shows && i.shows !== i.says && <span className="block whitespace-pre-wrap text-muted-foreground">{i.shows}</span>}</li>)}</ul>
        <div className="flex flex-wrap items-center gap-2">
          {m.press.length > 0 ? <Button data-answer="yes" className={TALL} onClick={() => finish(() => pressAll(m.press))}>{m.label}</Button> : m.open && <Button data-answer="yes" className={TALL} onClick={() => void (close(), (window.location.hash = hashOf(m.open ?? "")))}>{m.label}</Button>}
          {m.cost.usd > 0 && <span className="text-xs text-muted-foreground">{m.cost.says}</span>}
        </div>
      </div>
    );
  }
  const thing = seen?.thing ?? null;
  if (!thing) return <div className={BODY}>{error ? <p className="text-sm text-destructive">{error.message}</p> : <Skeleton className="h-40 rounded-tile" />}</div>;
  if (c.is === "post") {
    const url = wordsOf(thing, "url");
    return <div className={BODY}><PostIt flat words={wordsOf(thing, "words")} url={/^https?:\/\//i.test(url) ? url : null} onSent={(posted) => finish(() => sayPosted(c.space, thing, posted).then((r) => ({ says: r.says, bad: !r.done })))} /></div>;
  }
  if (!thing.waits) return <div className={BODY}><p className="text-sm">It was answered already.</p><Button variant="secondary" onClick={() => (of.away(c.key), close())}>Close</Button></div>;
  return <div className={BODY}><Answer thing={thing} onSettled={(s) => (of.away(c.key), note(s.yes ? s.says : "You said no. Nothing changed."), of.again(), close())} /></div>;
}
