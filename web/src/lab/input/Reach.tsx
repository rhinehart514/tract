// Two ways into what the box can reach besides words: going to a thing by its name, and doing what the
// place you're at offers, each with the one form drawn from its own declaration.

import { useEffect, useState } from "react";
import { find, useOnce, type Hit } from "@/lib/protocol";
import { hashOf } from "@/now/where";
import { act, offered, openAct } from "../acts/open.ts";
import { useOnceAt } from "../shell/data";

const ROW = "rounded-full px-3 py-1.5 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2.5";
// Words short enough to be a name are looked for as one.
const NAME = 60;
const clean = (s: string) => s.toLowerCase().trim();
const MAKES = ["goal", "start"];

const useFind = (text: string, space: string): { hits: Hit[]; failed: boolean } => {
  const words = clean(text);
  const [got, setGot] = useState<{ key: string; hits: Hit[]; failed?: boolean }>({ key: "", hits: [] });
  const key = words && words.length < NAME ? `${space} ${words}` : "";
  useEffect(() => {
    if (!key) return;
    const stop = new AbortController();
    const t = window.setTimeout(() => void find(words, space, stop.signal, (hits) => setGot({ key, hits })).catch(() => !stop.signal.aborted && setGot({ key, hits: [], failed: true })), 120);
    return () => {
      window.clearTimeout(t);
      stop.abort();
    };
  }, [key, words, space]);
  // What the name has comes first; what only mentions the words isn't a place to go.
  const hits = got.key === key ? got.hits.filter((h) => words.split(/\s+/).every((w) => h.thing.name.toLowerCase().includes(w))).slice(0, 4) : [];
  return { hits, failed: got.key === key && got.failed === true };
};

export function Matches({ text, space, on, onDone }: { text: string; space: string | null; on: string; onDone: () => void }) {
  const { hits, failed } = useFind(text, space ?? "");
  const words = clean(text).split(/\s+/);
  const all = offered(useOnceAt(on).seen?.thing?.can);
  const can = all.filter((c) => words.every((w) => c.label.toLowerCase().includes(w)));
  // What words can be made into besides an ask: something you want, or a business of its own.
  const makes = all.filter((c) => MAKES.includes(c.act) && !can.includes(c));
  if (!failed && !hits.length && !can.length && !(makes.length && words.length > 2)) return null;
  return (
    <div className="space-y-1.5 border-b border-border px-4 py-3" onMouseDown={(e) => e.preventDefault()}>
      {failed && <p role="alert" className="text-sm text-muted-foreground">Tract couldn't look up things by that name just now.</p>}
      {hits.length > 0 && (
        <ul aria-label="Go to">
          {hits.map((h) => (
            <li key={h.thing.at}>
              <a href={hashOf(h.thing.at)} onClick={onDone} className="flex items-baseline gap-2 rounded-item py-1 text-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2.5">
                <span className="shrink-0 text-muted-foreground">Go to</span>
                <span className="min-w-0 flex-1 truncate">{h.thing.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{h.label}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {(can.length > 0 || (words.length > 2 && makes.length > 0)) && (
        <div role="group" aria-label="What you can do" className="flex flex-wrap gap-1">
          {can.slice(0, 4).map((c) => (
            <button key={c.act} type="button" className={ROW} onClick={() => (onDone(), act(on, c))}>{c.label}…</button>
          ))}
          {words.length > 2 && makes.map((c) => (
            <button key={c.act} type="button" className={ROW} onClick={() => (onDone(), openAct({ on, can: c, words: text.trim() }))}>{c.label}…</button>
          ))}
        </div>
      )}
    </div>
  );
}

// Everything the picked thing, the business, or all of them together can be asked for.
export function Acts({ on, onDone }: { on: string; onDone: () => void }) {
  const { seen } = useOnce({ at: on });
  const can = offered(seen?.thing?.can);
  return (
    <div className="max-h-[50vh] overflow-y-auto rounded-panel bg-background p-2 shadow-float ring-1 ring-border">
      <p className="px-2 pb-1 text-sm text-muted-foreground">{seen?.thing ? (on === "~" ? "For everything here" : seen.thing.name) : "Reading it"}</p>
      <div role="group" aria-label="What you can do" className="flex flex-wrap gap-1">
        {can.map((c) => (
          <button key={c.act} type="button" className={ROW} onClick={() => (onDone(), act(on, c))}>{c.label}</button>
        ))}
        {seen?.thing && can.length === 0 && <p className="px-2 py-1 text-sm text-muted-foreground">Nothing to do here.</p>}
      </div>
    </div>
  );
}
