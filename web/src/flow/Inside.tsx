// What's inside a box, opened: everyone on the list it starts with, or the words it sends. Both are the
// person's to change, and both go into the drawing like anything else about it.

import { useRef, useState, type DragEvent } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import type { Address, Thing } from "@protocol/types.ts";
import { filled, MOST_SAYS, type Box, type Facts, type Flow } from "@core/flow.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { askFor, askId, client, placeQuery, useOnce } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { ask, why } from "@/work/ask";
import { ACCEPT, wordsOf } from "@/work/files";
import type { List } from "./lists";

const field = "w-full resize-none rounded-tile bg-surface p-3 text-sm leading-relaxed ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:text-base";

// Names typed one a line are a list too, which nothing in them says.
export const listed = (text: string): string => {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  return lines.length > 1 && !/^[[{]/.test(text.trim()) && !lines.some((l) => /[\t,;|]/.test(l) || l.length > 120) ? JSON.stringify(lines.map((name) => ({ name }))) : text;
};
const sourcesIn = async (space: string): Promise<Thing[]> => (await (await client()).look({ at: addressOf(space), kind: "source", limit: 200 })).groups.find((g) => g.kind === "source")?.things ?? [];
// Brought in the way anything from outside is, and which list that made.
const bring = async (space: string, input: Record<string, unknown>): Promise<string> => {
  const had = new Map((await sourcesIn(space)).map((t) => [t.at, t.version]));
  const r = await ask({ space, act: "import", on: addressOf(space), input });
  if (r.was !== "done") throw new Error(why(r));
  const now = await sourcesIn(space);
  const at = (now.find((t) => !had.has(t.at)) ?? now.find((t) => r.says.includes(`“${t.name}”`)))?.at;
  if (!at) throw new Error("It came in, but it isn't a list of people or places.");
  return partsOfAddress(at).id;
};

export function ListPanel({ space, flowAt, box, list, onHold, saved }: { space: string; flowAt: Address; box: Box; list: List | null; onHold: (id: string | undefined) => void; saved: () => Promise<void> }) {
  const [tick, setTick] = useState(0);
  const [changing, setChanging] = useState(false);
  const picking = !box.holds || changing;
  const lists = useOnce(picking ? { at: addressOf(space), kind: "source", limit: 200 } : null, tick).seen?.groups.find((g) => g.kind === "source")?.things;
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const work = useOnce(placeQuery(addressOf(space))).seen?.thing?.can?.find((c) => c.act === "work");
  const take = async (says: string, go: () => Promise<string>) => {
    if (busy) return;
    setBusy(says);
    setNote("");
    try {
      onHold(await go());
      setWords("");
      setChanging(false);
      setTick((n) => n + 1);
    } catch (e) {
      setNote((e as Error).message);
    }
    setBusy("");
  };
  const typed = () => {
    const t = words.trim();
    if (!t) return;
    void take("Bringing it in", () => bring(space, /^https?:\/\/\S+$/.test(t) ? { url: t } : { text: listed(t), name: box.title.slice(0, 80) }));
  };
  const files = (all: File[]) => {
    const [f] = all;
    if (f)
      void take(`Opening ${f.name}`, async () => {
        const [w] = await wordsOf(f);
        if (!w) throw new Error("There was nothing in it to read.");
        return bring(space, { name: w.name, text: w.text, ...(w.part ? { part: true } : {}) });
      });
  };
  const find = async () => {
    if (!work || busy) return;
    setBusy("Asking Claude");
    setNote("");
    try {
      await saved();
      const text = `Find up to 25 real ones for “${box.title}”, each on a public page you opened yourself. Bring them in with the act "import" on ${space} as CSV text with the columns name, url and why (one short line on why each fits), called “${box.title}”. Then put that list on the box: look at ${flowAt}, and say the act "draw" on it with the same text and one line more, "%% holds ${box.id} <the list's id>". Change nothing else, and write to nobody.`;
      const on = addressOf(space);
      let r = await askFor({ id: askId(), space, can: work, on, input: { ask: text } });
      if (r.was === "changed") r = await askFor({ id: askId(), space, can: r.can, on, input: { ask: text } });
      setNote(r.was === "done" ? "Claude is looking. They show up here as soon as it's done, usually a few minutes." : why(r));
    } catch (e) {
      setNote((e as Error).message);
    }
    setBusy("");
  };
  const drop = {
    onDragOver: (e: DragEvent) => (e.preventDefault(), setOver(true)),
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      files([...e.dataTransfer.files]);
    },
  };
  if (!picking)
    return (
      <>
        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>{list ? `${list.total.toLocaleString()} on it` : "Opening it"}</span>
          <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => setChanging(true)}>Use another</Button>
        </div>
        {!list && <Skeleton className="h-40 rounded-tile" />}
        {list && (
          <ul className="divide-y divide-border">
            {list.rows.map((r) => (
              <li key={r.at} className="py-2 text-sm">
                {r.open ? <a href={r.open.url} target="_blank" rel="noreferrer" className="rounded-item font-medium underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-selection">{r.name}</a> : <span className="font-medium">{r.name}</span>}
                {/* With nothing but a name there is nothing more to say. */}
                {(r.values?.length ?? 0) > 1 && <p className="line-clamp-2 text-xs wrap-anywhere text-muted-foreground">{r.says}</p>}
              </li>
            ))}
          </ul>
        )}
      </>
    );
  return (
    <div {...drop} className={cn("space-y-3 rounded-tile", over && "ring-2 ring-selection")}>
      <form onSubmit={(e) => (e.preventDefault(), typed())} className="space-y-2">
        <textarea rows={5} aria-label="Who's on it" value={words} onChange={(e) => setWords(e.target.value)} placeholder={"Paste names, one a line, a spreadsheet, or a link"} className={field} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" variant={words.trim() ? "default" : "secondary"} aria-disabled={!words.trim() || Boolean(busy)} className="aria-disabled:opacity-50 pointer-coarse:min-h-11">Put them on it</Button>
          <Button type="button" size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => file.current?.click()}>Open a file</Button>
          {work && <Button type="button" size="sm" variant="secondary" aria-disabled={Boolean(busy)} className="pointer-coarse:min-h-11" onClick={() => void find()}>Have Claude find them</Button>}
          {box.holds && <Button type="button" size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setChanging(false)}>Keep the one it has</Button>}
        </div>
        <input ref={file} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-label="A file with a list in it" onChange={(e) => (files([...(e.target.files ?? [])]), (e.target.value = ""))} />
      </form>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">{busy ? `${busy}…` : note}</p>
      {Boolean(lists?.length) && (
        <div className="space-y-1">
          <h3 className="text-sm text-muted-foreground">Or one that's here already</h3>
          {lists?.map((t) => (
            <button key={t.at} type="button" onClick={() => (onHold(partsOfAddress(t.at).id), setChanging(false))} className="block w-full rounded-item px-2.5 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11">
              <span className="block truncate font-medium">{t.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{t.says}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// The letter as it's written, with its blanks, over what it comes to for one of them.
export function LetterPanel({ flow, box, facts, real, onSays }: { flow: Flow; box: Box; facts: Facts; real: boolean; onSays: (says: string | undefined) => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const says = box.says ?? "";
  const prices = flow.boxes.filter((b) => b.kind === "price");
  const blanks = [...Object.keys(facts).filter((k) => String(facts[k]) !== "" && k.length <= 40).slice(0, 8).map((k) => ({ put: k, says: k })), ...prices.map((b) => ({ put: b.id, says: prices.length > 1 ? `the price, ${b.title}` : "the price" }))];
  const put = (k: string) => {
    const el = area.current;
    const at = el && document.activeElement === el ? el.selectionStart : says.length;
    onSays(`${says.slice(0, at)}{${k}}${says.slice(el && document.activeElement === el ? el.selectionEnd : at)}`.slice(0, MOST_SAYS));
  };
  return (
    <>
      <textarea ref={area} rows={9} maxLength={MOST_SAYS} aria-label="Its words" value={says} onChange={(e) => onSays(e.target.value || undefined)} placeholder="Claude writes each one. To have it start from your words, type them here." className={field} />
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Put in what differs for each one">
        {blanks.map((b) => (
          // The press would take the keyboard off the words, and with it where this goes.
          <button key={b.put} type="button" onPointerDown={(e) => e.preventDefault()} onClick={() => put(b.put)} className="rounded-item bg-muted px-2.5 py-1 text-xs outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11">
            + {b.says}
          </button>
        ))}
      </div>
      {says && (
        <section className="space-y-1">
          <h3 className="text-sm text-muted-foreground">{real ? `What ${String(facts.name)} would get` : "What somebody called Sam would get"}</h3>
          <p className="rounded-tile bg-surface p-3 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">{filled(flow, says, facts)}</p>
        </section>
      )}
      <p className="text-xs text-muted-foreground">{box.asks === false ? "It works from these without showing you first." : "You see every one before it goes anywhere, and sending them is yours."}</p>
    </>
  );
}
