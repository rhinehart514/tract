// What opens beside the picture, for what would crowd it: connecting what isn't known, the people they're
// waiting on, what runs by itself, every part there is, and everything Cofork keeps on the business.

import { useRef, useState } from "react";
import { addressOf } from "@protocol/client.ts";
import { STATE_WORDS, stateOf, type Facts } from "@core/picturefacts.ts";
import { isOurs, type Piece } from "@core/picture.ts";
import { Agents } from "@/agents/Agents";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/patterns/Skeleton";
import { note } from "@/lab/shell/ctx";
import { useLookAt, useOnceAt } from "@/lab/shell/data";
import { Records } from "@/lab/thing/Records";
import { Numbers } from "@/lab/thing/Thing";
import { askFor, askId, type Ask } from "@/lib/protocol";
import { withSheet } from "@/lib/route";
import { cn } from "@/lib/utils";
import { hashOf } from "@/now/where";
import { CoderCard, type Move } from "./Coders";
import type { Coder } from "./usePicture";

export type Connects = "visits" | "errors" | "money" | "github";
export type Side = { is: "connect"; what: Connects } | { is: "people" } | { is: "without" } | { is: "kept" } | { is: "parts"; name: string; pieces: readonly Piece[] };
const TITLE = { connect: "Connect", people: "People you’re waiting on", without: "What goes on without you", kept: "Everything Cofork keeps", parts: "" } as const;

interface SidesProps {
  space: string;
  name: string;
  side: Side | null;
  facts: Readonly<Record<string, Facts>>;
  coders: readonly Coder[];
  pieces: readonly Piece[];
  move: Move;
  close: () => void;
  onOpen: (key: string) => void;
}
export function Sides({ space, name, side, facts, coders, pieces, move, close, onOpen }: SidesProps) {
  // What was open stays drawn while it goes away.
  const [was, setWas] = useState<Side | null>(null);
  if (side && side !== was) setWas(side);
  return (
    <Sheet open={side !== null} onOpenChange={(o) => !o && close()} title={was ? (was.is === "parts" ? was.name : was.is === "connect" ? CONNECT[was.what].title : TITLE[was.is]) : ""} className={was?.is === "connect" || was?.is === "parts" ? "max-w-lg" : "max-w-2xl"}>
      {was?.is === "connect" && <Connect space={space} name={name} what={was.what} close={close} />}
      {was?.is === "people" && <Agents space={space} only="people" />}
      {was?.is === "without" && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <section aria-labelledby="coders-on" className="space-y-1 px-4 pt-4 pb-2">
            <h2 id="coders-on" className="text-base font-medium">Coding agents on {name}</h2>
            {coders.length ? <ul className="divide-y divide-border">{coders.map((c) => <li key={c.at} className="py-3 text-sm"><CoderCard coder={c} pieces={pieces} move={move} /></li>)}</ul> : <p className="text-sm text-muted-foreground">Cofork can’t see one on it right now.</p>}
          </section>
          <Agents space={space} only="without" />
        </div>
      )}
      {was?.is === "kept" && <Kept space={space} name={name} />}
      {was?.is === "parts" && <Parts pieces={was.pieces} facts={facts} onOpen={(k) => (close(), onOpen(k))} />}
    </Sheet>
  );
}

const CONNECT: Record<Connects, { title: string; says: string; ask?: (name: string) => string }> = {
  visits: {
    title: "Connect visits", says: "Your agent finds the tool that already counts visits, reads it without changing anything, and files the last 14 days for each page. They show on the picture as its numbers.",
    ask: (n) => `Read how many visits each page of ${n} had on each of the last 14 days, from whatever already counts them (look for an analytics tool in the code or the tools you can use). Only read: install nothing, change no code and no settings. File them with Cofork's say: one "saw" a source, from the tool's own name, with a number for each page and day, metric "visits", about the page's path. If nothing counts visits yet, file nothing and say so, and say what would.`,
  },
  errors: {
    title: "Connect errors", says: "Your agent finds the tool that already records errors, reads it without changing anything, and files the last 14 days for each page. They show on the picture as its numbers.",
    ask: (n) => `Read how many errors people ran into on each page of ${n} on each of the last 14 days, from whatever already records them (look for an error tool or server logs you can use). Only read: install nothing, change no code and no settings. File them with Cofork's say: one "saw" a source, from the tool's own name, with a number for each page and day, metric "errors", about the page's path. If nothing records errors yet, file nothing and say so, and say what would.`,
  },
  money: {
    title: "Connect payments", says: "Your agent reads the payments your own account already has, without changing anything, and files each one once by its own id. They show as read there, not confirmed.",
    ask: (n) => `Read the payments ${n} took in the last 30 days from the payment account it already uses. Only read: make no charge, refund or change. File them with Cofork's say: "saw" with payments, each with its own id, amount, currency and day, and no card details. If you can't read that account, file nothing and say what's missing.`,
  },
  github: { title: "See what’s live", says: "What’s merged, whether its checks passed and what was last put live come from GitHub. Cofork reads them with the GitHub sign-in this computer already has, and writes nothing." },
};
function Connect({ space, name, what, close }: { space: string; name: string; what: Connects; close: () => void }) {
  const c = CONNECT[what];
  const { seen, error } = useOnceAt(space);
  const can = seen?.thing?.can?.find((x) => x.act === "work");
  const [busy, setBusy] = useState(false);
  // Pressed again because nothing came back, it's the same ask.
  const sent = useRef<Ask | null>(null);
  const go = async () => {
    if (!can || !c.ask || busy) return;
    setBusy(true);
    sent.current ??= { id: askId(), space, can, on: space, input: { ask: c.ask(name) } };
    try {
      const r = await askFor(sent.current);
      note(r.was === "done" ? "It’s with an agent. What it files shows here." : "says" in r ? r.says : "That changed. Press it again.", r.was !== "done");
      if (r.was === "done") close();
    } catch (e) {
      note(`${(e as Error).message} It may not have been sent.`, true);
    }
    setBusy(false);
  };
  return (
    <div className="space-y-4 overflow-y-auto p-4 text-sm md:p-5">
      <p>{c.says}</p>
      {c.ask ? (
        <>
          <Button aria-disabled={!can || busy} className="aria-disabled:opacity-50 pointer-coarse:min-h-11" onClick={() => void go()}>{busy ? "Handing it over" : "Have an agent read it"}</Button>
          {error && <p role="alert" className="text-destructive">{error.message}</p>}
          {can && <p className="text-muted-foreground">{can.then}</p>}
          <details className="text-muted-foreground"><summary className="cursor-pointer rounded-item outline-none focus-visible:ring-2 focus-visible:ring-selection">What it’s asked, word for word</summary><p className="pt-2 wrap-anywhere">{c.ask(name)}</p></details>
        </>
      ) : (
        <div className="space-y-2">
          <p>In a terminal, run this once and sign in:</p>
          <pre className="rounded-tile bg-surface p-3 font-mono select-all">gh auth login</pre>
          <p className="text-muted-foreground">The picture fills in by itself. If you’re signed in already, {name} has no GitHub address, or nothing there says what was put live.</p>
        </div>
      )}
      <a href={withSheet(window.location.hash, "settings")} onClick={close} className="inline-block rounded-item text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">Every connection is in Settings</a>
    </div>
  );
}

function Parts({ pieces, facts, onOpen }: { pieces: readonly Piece[]; facts: Readonly<Record<string, Facts>>; onOpen: (key: string) => void }) {
  const [find, setFind] = useState("");
  const shown = pieces.filter((p) => `${p.name} ${p.at.join(" ")}`.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
      {pieces.length > 10 && <Input aria-label="Find a part" placeholder="Find a part" value={find} onChange={(e) => setFind(e.target.value)} />}
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {shown.map((p) => {
          const s = stateOf(facts[p.key]);
          return (
            <li key={p.key}>
              <button type="button" onClick={() => onOpen(p.key)} className="flex w-full items-baseline gap-3 rounded-item px-2 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-3">
                <span className="min-w-0 flex-1 wrap-anywhere">{p.name}{p.at[0] && <span className="text-muted-foreground"> {p.at[0]}</span>}</span>
                {isOurs(p) && <span className={cn("shrink-0", s === "failing" ? "text-destructive" : "text-muted-foreground")}>{STATE_WORDS[s].one}</span>}
              </button>
            </li>
          );
        })}
        {!shown.length && <li className="px-2 py-2 text-sm text-muted-foreground">No part is called that.</li>}
      </ul>
    </div>
  );
}

// Every kind of thing on record, and its numbers day by day.
function Kept({ space, name }: { space: string; name: string }) {
  const { seen, error, tick } = useLookAt(space);
  const t = seen?.thing;
  const LINK = "flex items-baseline justify-between gap-3 rounded-item px-2 py-2 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-3";
  return (
    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4 md:p-5">
      <ul className="-mx-2">
        <li><a className={LINK} href={hashOf(addressOf(space, "business", "now"))}><span className="font-medium">How {name} makes money</span><span className="text-muted-foreground">Drawn, with what each step brings</span></a></li>
        <li><a className={LINK} href={hashOf(addressOf(space, "flow", "new"))}><span className="font-medium">Draw a flow</span><span className="text-muted-foreground">What happens, step by step</span></a></li>
      </ul>
      {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
      {!seen ? !error && <Skeleton className="h-60 rounded-tile" /> : (
        <>
          <section aria-label="Day by day"><h2 className="text-sm font-medium">Day by day</h2>{t?.series?.length ? <Numbers thing={t} /> : <p className="text-sm text-muted-foreground">No number for the whole of {name} has come in yet.</p>}</section>
          <section aria-label="On record" className="space-y-2"><h2 className="text-sm font-medium">On record</h2><Records at={space} groups={seen.groups} tick={tick} /></section>
        </>
      )}
    </div>
  );
}
