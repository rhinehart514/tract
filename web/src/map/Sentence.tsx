// Say what should happen, about what's picked on the map, and an agent draws a new loop for it. With
// nothing drawn yet, the flows that come ready are there as examples.

import { X } from "lucide-react";
import { useState } from "react";
import { addressOf } from "@protocol/client.ts";
import type { Address, Thing } from "@protocol/types.ts";
import { STARTERS } from "@core/starters.ts";
import { Button } from "@/components/ui/button";
import { Drawn, workIn } from "@/flow/Drawn";
import { freeName } from "@/flow/NewFlow";
import { askFor, askId, client, placeQuery } from "@/lib/protocol";
import { Answer } from "@/now/Answer";
import type { Business, Loop } from "./model";

const MOST = 500;
// What's picked goes in the words, so whoever draws it knows what "these two" are.
export const withPicked = (words: string, picked: { name: string }[]): string => {
  if (!picked.length) return words.slice(0, MOST);
  const note = `\n(Picked on the map: ${picked.map((l) => `the loop “${l.name}”`).join(" and ")}. Draw a new loop joined to ${picked.length === 1 ? "it" : "them"}.)`;
  return `${words.slice(0, Math.max(1, MOST - note.length))}${note}`.slice(0, MOST);
};

export function Sentence({ business, picked, loops, onClear, onDrawn }: { business: Business | null; picked: Loop[]; loops: Loop[]; onClear: () => void; onDrawn: (at: Address) => void }) {
  const [words, setWords] = useState("");
  const [asked, setAsked] = useState<{ work: Address; words: string } | null>(null);
  const [plan, setPlan] = useState<Thing | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  if (!business) return null;
  const space = business.space;
  const on = addressOf(space);
  const mine = loops.filter((l) => l.space === space);
  const chosen = picked.filter((l) => l.space === space);
  const offered = async (act: string) => (await (await client()).look(placeQuery(on))).thing?.can?.find((c) => c.act === act);
  const run = async (act: "describe" | "draw", input: Record<string, unknown>, then: (says: string) => void) => {
    if (busy) return;
    setBusy(true);
    setNote("");
    try {
      const can = await offered(act);
      if (!can) return setNote("That can't be done here right now.");
      let r = await askFor({ id: askId(), space, can, on, input });
      if (r.was === "changed") r = await askFor({ id: askId(), space, can: r.can, on, input });
      if (r.was === "done") then(r.says);
      else if (r.was === "waiting") setPlan({ at: r.at, kind: "want", name: can.label, says: can.then, version: r.waits.digest, waits: r.waits });
      else setNote(r.was === "changed" ? "What this does has changed. Press it again." : r.says);
    } catch (e) {
      setNote(`${(e as Error).message} Your words are still here.`);
    } finally {
      setBusy(false);
    }
  };
  const tell = () => {
    const said = words.trim();
    if (!said) return;
    void run("describe", { words: withPicked(said, chosen) }, (says) => {
      const work = workIn(says);
      if (work) setAsked({ work, words: said });
      else setNote(says);
      setWords("");
    });
  };
  const start = (s: (typeof STARTERS)[number]) => {
    const made = freeName(s.name, mine.map((l) => l.at.split("/").at(-1) ?? ""));
    void run("draw", { ...made, text: s.text }, () => onDrawn(addressOf(space, "flow", made.id)));
  };
  return (
    <div data-still className="flex w-full flex-col items-center gap-2">
      {plan && (
        <div className="w-full rounded-panel bg-background p-4 shadow-float ring-1 ring-border">
          <Answer
            key={plan.at}
            thing={plan}
            onSettled={(s) => {
              setPlan(null);
              const work = s.yes ? workIn(s.says) : null;
              if (work) setAsked({ work, words: words.trim() });
              else setNote(s.says);
            }}
          />
        </div>
      )}
      {asked && <Drawn work={asked.work} words={asked.words} onClose={() => setAsked(null)} />}
      <p role="status" className="max-w-full rounded-tile bg-background px-4 py-2 text-sm shadow-card empty:hidden">{note}</p>
      {!mine.length && (
        <div role="group" aria-label={`Start with one in ${business.name}`} className="flex max-w-full gap-1.5 overflow-x-auto p-1 [scrollbar-width:none]">
          {STARTERS.map((s) => (
            <button key={s.id} type="button" onClick={() => start(s)} className="h-9 shrink-0 rounded-full bg-background px-3 text-xs font-medium whitespace-nowrap shadow-card outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-11">
              {s.name}
            </button>
          ))}
        </div>
      )}
      <form
        className="flex w-full items-center gap-2 rounded-full bg-background py-1 pr-1 pl-2 shadow-float ring-1 ring-border focus-within:ring-2 focus-within:ring-selection"
        onSubmit={(e) => {
          e.preventDefault();
          tell();
        }}
      >
        <span className="flex h-8 max-w-[38%] shrink-0 items-center gap-1 rounded-full bg-muted pr-1 pl-3 text-xs font-medium">
          <span className="truncate">{chosen.length > 1 ? `${chosen.length} loops` : (chosen[0]?.name ?? business.name)}</span>
          {chosen.length ? (
            <button type="button" aria-label="Pick nothing" onClick={onClear} className="grid size-6 shrink-0 place-items-center rounded-full outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-8">
              <X className="size-3" aria-hidden="true" />
            </button>
          ) : (
            <span className="w-2" />
          )}
        </span>
        <input value={words} maxLength={MOST} onChange={(e) => setWords(e.target.value)} aria-label={`Say what should happen in ${business.name}`} placeholder="What next?" className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none pointer-coarse:h-11 pointer-coarse:text-base" />
        <Button type="submit" size="sm" variant="secondary" aria-disabled={!words.trim() || busy} className="aria-disabled:opacity-50 pointer-coarse:h-11">
          Draw it
        </Button>
      </form>
    </div>
  );
}
