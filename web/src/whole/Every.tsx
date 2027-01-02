// Every product, each as its own picture, small, with its state in a sentence, who's working on it and what
// waits. Under them, what this computer has that isn't here yet.

import { FolderSearch, Plus, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import type { Thing } from "@protocol/types.ts";
import { Lesson } from "@/business/Lesson";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { foundOf, leaveOut, useFound } from "@/found/useFound";
import { askInput, note } from "@/lab/shell/ctx";
import { moveOf, useBusinesses, useLineup, useNext } from "@/lab/shell/data";
import { Square } from "@/lab/shell/Sidebar";
import { inked } from "@/lib/ink";
import { useLook } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { foundHash, hashOf } from "@/now/where";
import { deckOf, leadsOf, lineOf, weekOf, type Ready } from "./deck";
import { Dot } from "./Coders";
import { Mini } from "./layout";
import { Reading } from "./Reading";
import type { Leads } from "./Lead";
import { num, sumsOf, useCoders, usePicture } from "./usePicture";
import "./whole.css";

const FLOWS = { kind: "flow", limit: 200 } as const;
const NONE: Thing[] = [];
const ROW = "flex w-full items-center gap-2.5 rounded-item px-2 py-2 text-left text-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-3";

export function Every() {
  const businesses = useBusinesses();
  const looked = useLook(FLOWS);
  const [mine, setMine] = useState(0);
  const next = useNext(null, looked.tick + mine);
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const deck = useMemo(() => leadsOf(deckOf(next.moves.map(moveOf), gone), null), [next.moves, gone]) as Ready[];
  const lineup = useLineup();
  const found = useFound();
  const outside = foundOf(found.all);
  // Begun lately and never asked about: one at a time, until it's in or it's said not to be one.
  const fresh = outside.find((p) => p.state === "new" && p.likely);
  const week = weekOf(looked.seen?.groups.find((g) => g.kind === "flow")?.things ?? NONE);
  // What's about no one product still has somewhere to be answered.
  const loose = deck.filter((c) => !businesses.some((b) => b.space === c.space));
  const nameOf = (space: string) => businesses.find((b) => b.space === space)?.name ?? "";
  useEffect(() => {
    document.title = `${deck.length ? `(${deck.length}) ` : ""}Cofork`;
  }, [deck.length]);
  const broke = next.error ?? looked.error;
  return (
    <div className="mx-auto h-full max-w-5xl space-y-6 px-4 pt-5 pb-24 md:px-8">
      <header className="space-y-1">
        <h1 className="text-xl font-medium tracking-tight text-balance md:text-2xl">{week ? `${week}.` : "All of your products"}</h1>
        <p role="status" className="text-sm text-muted-foreground">{broke && !next.ready ? `Can’t read what’s waiting: ${broke.message}` : !next.ready ? "Reading what’s waiting for you" : deck.length ? `${deck.length} ${deck.length === 1 ? "thing waits" : "things wait"} for you, each on its own product.` : "Nothing’s waiting for you."}</p>
        {broke && !next.ready && <Button variant="secondary" className="pointer-coarse:min-h-11" onClick={() => (looked.retry(), setMine((n) => n + 1))}>Try again</Button>}
      </header>
      {loose.length > 0 && <Loose cards={loose} away={(k) => setGone((was) => new Set([...was, k]))} again={() => setMine((n) => n + 1)} />}
      <ul aria-label="Your products" className="divide-y divide-border border-y border-border">
        {businesses.map((b) => <li key={b.space}><One space={b.space} name={b.name} waits={deck.filter((c) => c.space === b.space)} /></li>)}
      </ul>
      <div>
        {fresh && (
          <section aria-label="New on this computer" className="flex items-start rounded-item hover:bg-muted">
            <a href={foundHash(fresh.id)} className={cn(ROW, "min-w-0 flex-1 items-start")}>
              <FolderSearch aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium text-foreground">{fresh.name} <span className="font-normal text-muted-foreground">is new on this computer</span></span><span className="line-clamp-2">{fresh.missing.says}</span></span>
            </a>
            <button type="button" aria-label={`${fresh.name} isn’t a product`} onClick={() => void leaveOut(fresh).then(found.again, (e: Error) => note(e.message, true))} className="m-1 grid size-7 shrink-0 place-items-center rounded-item text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-11"><X aria-hidden="true" className="size-4" /></button>
          </section>
        )}
        {outside.length > 0 && <a href={foundHash()} className={ROW}><FolderSearch aria-hidden="true" className="size-4 shrink-0" /><span className="flex-1">More on this computer</span><span className="tabular-nums">{outside.length}</span></a>}
        <button type="button" onClick={() => askInput("New business: ")} className={ROW}><Plus aria-hidden="true" className="size-4 shrink-0" />Start another</button>
      </div>
      {lineup && lineup.learned.length > 0 && <ul>{lineup.learned.slice(0, 1).map((l) => <Lesson key={`${l.from}-${l.to}`} l={l} nameOf={nameOf} />)}</ul>}
    </div>
  );
}

function One({ space, name, waits }: { space: string; name: string; waits: Ready[] }) {
  const { data, says, read, error } = usePicture(space);
  const { all } = useCoders(space);
  const busy = all.filter((c) => c.doing !== "idle");
  const paid = data?.whole?.paid;
  const first = waits[0];
  const more: ReactNode[] = [
    first && <span key="w" className="min-w-0 truncate"><span className="font-medium text-foreground">{lineOf(first, name)}</span>{waits.length > 1 && ` and ${waits.length - 1} more`}</span>,
    busy.length > 0 && <span key="a" className="flex shrink-0 items-center gap-1.5"><Dot doing={busy[0]?.doing ?? "unseen"} />{busy.length === 1 ? busy[0]?.agent : `${busy.length} agents`}</span>,
  ].filter(Boolean);
  return (
    <a href={hashOf(space)} style={inked(space)} className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-4 rounded-tile px-2 py-3.5 outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-selection md:grid-cols-[11rem_minmax(0,1fr)_auto] md:gap-6">
      {data?.pieces.length ? <Mini pieces={data.pieces} facts={data.facts} shape={data.shape.is} /> : read ? <span className="grid h-16 place-items-center rounded-tile bg-surface text-xs text-muted-foreground">Nothing to draw</span> : error ? <span className="grid h-16 place-items-center rounded-tile bg-surface text-xs text-muted-foreground">Can’t be read</span> : <Skeleton className="h-16 rounded-tile" />}
      <span className="min-w-0 space-y-0.5">
        <span className="flex items-center gap-2"><Square space={space} name={name} /><span className="truncate font-medium">{name}</span></span>
        <span className="line-clamp-2 block text-sm text-muted-foreground">{read ? says : error ? (/^No \.tract file/.test(error.message) ? "Its folder isn’t where it was. Open it to find it again or take it out." : `Can’t read it: ${error.message}`) : "Reading it"}</span>
        {more.length > 0 && <span className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-sm text-muted-foreground">{more}</span>}
      </span>
      {paid && <span className="text-right text-sm max-md:hidden"><span className="block font-medium tabular-nums">{sumsOf(paid.totals)}</span><span className="text-muted-foreground">{num(paid.count)} paid in 30 days</span></span>}
    </a>
  );
}

// About no product here, such as something asked of all of them.
function Loose({ cards, away, again }: { cards: Ready[]; away: (key: string) => void; again: () => void }) {
  const [open, setOpen] = useState<Ready | null>(null);
  const [shown, setShown] = useState(false);
  const of: Leads = {
    leads: cards, ready: true, error: null, away, again,
    done: (key, run) => (away(key), void run().then((r) => (note(r.says, r.bad), again()), (e: Error) => note(`${e.message} Nothing was done.`, true))),
  };
  return (
    <section aria-label="About all of them" className="rounded-panel bg-background p-2 shadow-card">
      <ul>{cards.map((c) => <li key={c.key}><button type="button" onClick={() => (setOpen(c), setShown(true))} className={ROW}><span className="min-w-0 flex-1 truncate text-foreground">{lineOf(c, "")}</span><span className="shrink-0">{partsOfAddress(c.space).space === "~" ? "All of them" : ""}</span></button></li>)}</ul>
      <Sheet open={shown} onOpenChange={setShown} title={open ? lineOf(open, "") : ""} className="max-w-2xl">{open && <Reading key={open.key} card={open} of={of} close={() => setShown(false)} />}</Sheet>
    </section>
  );
}
