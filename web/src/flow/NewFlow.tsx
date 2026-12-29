// The way in to a new flow from a product: say what should happen and an agent draws it, or start from
// one that's already drawn. Either starts nothing.

import { ChevronLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { addressOf } from "@protocol/client.ts";
import type { Address, Thing } from "@protocol/types.ts";
import { readFlow } from "@core/flow.ts";
import { STARTERS } from "@core/starters.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/toast";
import { askFor, askId, nameOf, placeQuery, useLook, useOnce } from "@/lib/protocol";
import { hashOf } from "@/now/where";
import { Answer } from "@/now/Answer";
import { Drawn, workIn } from "./Drawn";

const BLANK = { id: "blank", name: "New flow", says: "One box to start from. Add what should follow.", text: `flowchart LR\n  when(["signal: Someone signs up / signup"])` };

// A name and an id nothing here has, so picking one twice never redraws the first.
export const freeName = (name: string, taken: readonly string[]): { id: string; name: string } => {
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 56) || "flow";
  for (let n = 1; ; n++) {
    const next = n === 1 ? name : `${name} ${n}`;
    const id = slug(next) === "new" ? "new-flow" : slug(next);
    if (!taken.includes(id)) return { id, name: next };
  }
};

const goTo = (hash: string): void => void (window.location.hash = hash);

export function NewFlow({ space }: { space: string }) {
  const at = addressOf(space);
  const { seen, error, retry } = useLook(placeQuery(at));
  const flows = useOnce({ at, kind: "flow", limit: 200 }).seen?.groups.find((g) => g.kind === "flow")?.things ?? [];
  const product = seen?.thing;
  const draw = product?.can?.find((c) => c.act === "draw");
  const tell = product?.can?.find((c) => c.act === "describe");
  const [words, setWords] = useState("");
  // Asked of an agent: what was said, its work, and the flows there were before.
  const [asked, setAsked] = useState<{ work: Address; words: string; had: string[] } | null>(null);
  const [plan, setPlan] = useState<Thing | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const can = tell !== undefined;
  useEffect(() => {
    if (can) box.current?.focus();
  }, [can]);
  const here = seen?.groups.find((g) => g.kind === "flow")?.things ?? [];
  // The one it drew opens by itself.
  const landed = asked ? here.find((t) => !asked.had.includes(t.at)) : undefined;
  useEffect(() => {
    if (landed) window.location.replace(hashOf(landed.at));
  }, [landed]);
  const had = () => [...here, ...flows].map((t) => t.at);
  const started = (says: string, mine: { words: string; had: string[] }): boolean => {
    const work = workIn(says);
    if (!work) return false;
    setAsked({ work, ...mine });
    setWords("");
    return true;
  };
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    document.title = "New flow · Cofork";
  }, []);
  const say = async () => {
    if (!tell || !words.trim() || busy) return;
    setBusy(true);
    setNote("");
    setAsked(null);
    const mine = { words: words.trim(), had: had() };
    try {
      let r = await askFor({ id: askId(), space, can: tell, on: at, input: { words: mine.words } });
      if (r.was === "changed") r = await askFor({ id: askId(), space, can: r.can, on: at, input: { words: mine.words } });
      if (r.was === "waiting") setPlan({ at: r.at, kind: "want", name: tell.label, says: tell.then, version: r.waits.digest, waits: r.waits });
      else if (r.was !== "done") setNote(r.was === "changed" ? "What this does has changed. Press it again." : r.says);
      else if (!started(r.says, mine)) setNote(r.says);
    } catch (e) {
      setNote(`${(e as Error).message} Your words are still here.`);
    }
    setBusy(false);
  };
  const start = async (s: (typeof STARTERS)[number]) => {
    if (!draw || busy) return;
    setBusy(true);
    setNote("");
    const made = freeName(s.name, flows.map((f) => f.at.split("/").at(-1) ?? ""));
    const say = (can: typeof draw) => askFor({ id: askId(), space, can, on: at, input: { ...made, text: s.text } });
    try {
      let r = await say(draw);
      if (r.was === "changed") r = await say(r.can);
      // The new one's address replaces this list, so Back goes to the product.
      if (r.was === "done") return window.location.replace(hashOf(addressOf(space, "flow", made.id)));
      setNote(r.was === "refused" || r.was === "stale" ? r.says : "It wasn't taken. Try again.");
    } catch (e) {
      setNote(`${(e as Error).message} Nothing was drawn.`);
    }
    setBusy(false);
  };
  return (
    <main className="canvas-fill h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-4 sm:py-10">
        <Button variant="ghost" size="sm" className="-ml-2 pointer-coarse:min-h-11" onClick={() => goTo(hashOf(at))}>
          <ChevronLeft /> {nameOf(at)}
        </Button>
        <Button variant="ghost" size="sm" className="pointer-coarse:min-h-11" onClick={() => goTo("#/map")}>Map</Button>
        <div className="space-y-1">
          <h1 className="text-2xl font-medium tracking-tight">What should happen next?</h1>
          <p className="text-sm text-muted-foreground">Say it in a sentence. Nothing runs until you turn it on.</p>
        </div>
        <p role="alert" className="text-sm text-destructive empty:hidden">{note || (error && !seen ? error.message : seen && !draw ? "Flows can't be drawn here yet." : "")}</p>
        {error && !seen && (
          <Button size="sm" variant="secondary" onClick={retry}>Try again</Button>
        )}
        {!seen && !error && <Skeleton className="h-40 rounded-panel" />}
        {tell && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void say();
            }}
            className="space-y-2 rounded-panel bg-background p-3 shadow-float ring-1 ring-border focus-within:ring-2 focus-within:ring-selection"
          >
            <textarea
              ref={box}
              rows={3}
              maxLength={500}
              value={words}
              onChange={(e) => setWords(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), void say())}
              aria-label="What should happen"
              placeholder="When someone cancels, find out why and draft a reply"
              className="block w-full resize-none bg-transparent px-1 text-lg leading-snug outline-none"
            />
            <div className="flex justify-end">
              <Button type="submit" aria-disabled={!words.trim() || busy} className="aria-disabled:opacity-50 pointer-coarse:min-h-11">
                Draw it
              </Button>
            </div>
          </form>
        )}
        {plan && (
          <Answer
            key={plan.at}
            thing={plan}
            onSettled={(s) => {
              setPlan(null);
              if (s.yes && !started(s.says, { words: typeof s.input.words === "string" ? s.input.words : "", had: had() })) setNote(s.says);
            }}
          />
        )}
        {asked && <Drawn work={asked.work} words={asked.words} onClose={() => setAsked(null)} />}
        {draw && <h2 className="pt-2 text-sm text-muted-foreground">Or start from one of these and change anything</h2>}
        {draw && (
          <ul className="grid gap-3 sm:grid-cols-2" aria-busy={busy}>
            {[...STARTERS, BLANK].map((s) => (
              <li key={s.id}>
                <button type="button" aria-disabled={busy} onClick={() => void start(s)} className="flex h-full w-full flex-col gap-1 rounded-panel bg-background p-4 text-left shadow-card outline-none hover:ring-2 hover:ring-selection focus-visible:ring-2 focus-visible:ring-selection">
                  <span className="text-sm font-medium">{s.name}</span>
                  <span className="text-xs text-muted-foreground">{s.says}</span>
                  <span className="mt-auto pt-2 text-xs text-muted-foreground tabular-nums">{readFlow(s.text).boxes.length === 1 ? "1 box" : `${readFlow(s.text).boxes.length} boxes`}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Toaster />
    </main>
  );
}
