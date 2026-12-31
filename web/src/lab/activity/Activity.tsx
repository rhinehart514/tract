// Activity opens over whatever he's in: the next useful move first, then work under way, what came
// back, and what needs a yes. Each is pressable where it is. A yes is given only over its own words.

import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import type { Thing } from "@protocol/types.ts";
import { useKeys } from "@/hooks/useKeys";
import { sayMine } from "@/lib/protocol";
import { Answer } from "@/now/Answer";
import { cn } from "@/lib/utils";
import { hashOf } from "@/now/where";
import type { Move } from "@core/moves.ts";
import { moveOf, pressAll, receiptWords, useBusinesses } from "../shell/data";
import type { useActivity } from "./useActivity";
import { ActButtons } from "../acts/ActButtons.tsx";
import { Home } from "./Home.tsx";

// Without the name already over it.
const after = (words: string, name: string) => {
  const [first = "", ...rest] = words.split("\n");
  return name.endsWith(first) && rest.join("").trim() ? rest.join("\n").replace(/^\n+/, "").replace(/\n{3,}/g, "\n\n") : words;
};

// Whose words they are, when they're for somebody.
const whoFor = (w: Thing): string => {
  const who = w.waits?.plan.input.who;
  return typeof who === "string" && who ? `for ${who}` : "";
};

export function Activity({ data, all, onClose }: { data: ReturnType<typeof useActivity>; all: boolean; onClose: () => void }) {
  const businesses = useBusinesses();
  const [said, setSaid] = useState<Record<string, { says: string; bad: boolean }>>({});
  const [openAt, setOpenAt] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  // A move's lines as they were when it was opened: a yes covers the words read, never ones swapped in under them.
  const [pinned, setPinned] = useState<Move | null>(null);
  const [every, setEvery] = useState(all);
  const nameOf = (space: string) => businesses.find((b) => b.space === space)?.name ?? "";
  useKeys((e) => {
    // The form for an act is over this: Escape is its.
    if (e.key === "Escape" && !document.querySelector("[data-act-sheet]")) {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  }, { capture: true });
  // The list of what waits, by keyboard: j and k move, y and n answer the row that's open, and on a
  // closed one they only open it. Enter opens; it never answers.
  useKeys((e) => {
    const el = e.target as HTMLElement;
    if (!every || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || el.closest("input, textarea, [data-act-sheet]")) return;
    const rows = [...document.querySelectorAll<HTMLElement>("#activity [data-row]")];
    const i = rows.findIndex((r) => r.contains(document.activeElement));
    const to = e.key === "j" || (e.key === "ArrowDown" && i >= 0) ? Math.min(i + 1, rows.length - 1) : e.key === "k" || (e.key === "ArrowUp" && i >= 0) ? Math.max(i - 1, 0) : -1;
    if (to >= 0) {
      e.preventDefault();
      return rows[to]?.focus();
    }
    const row = rows[i];
    const answerWith = e.key === "y" ? "yes" : e.key === "n" ? "no" : null;
    if (!row || !(answerWith || (e.key === "Enter" && document.activeElement === row))) return;
    e.preventDefault();
    const press = answerWith ? row.querySelector<HTMLButtonElement>(`[data-answer=${answerWith}]`) : null;
    if (press) {
      press.click();
      return row.focus();
    }
    setOpenAt(row.dataset.row ?? null);
  });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    document.getElementById("activity")?.focus();
    return () => before?.focus?.();
  }, []);
  const tell = (at: string, p: Promise<{ says: string; bad: boolean }>) =>
    void p.then(
      (r) => setSaid((s) => ({ ...s, [at]: r })),
      (e: Error) => setSaid((s) => ({ ...s, [at]: { says: e.message, bad: true } })),
    );
  // What has a yes to give, and what was just given one.
  const toAnswer = data.waiting.filter((w) => (w.waits || said[w.at]) && w.state?.id !== "post");
  // What waits without being a yes or no: finished where it is, whenever.
  const toFinish = data.waiting.filter((w) => !w.waits && !said[w.at] && w.state?.id !== "post");
  const [first, ...rest] = data.moves;
  const small = "rounded-full px-3 py-1.5 text-sm font-medium outline-none ring-1 ring-border hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2.5";

  const move = (t: Thing, lead: boolean) => {
    const m = openAt === t.at && pinned ? pinned : moveOf(t);
    const out = said[t.at];
    const reads = m.items.length > 0 || !m.press.length;
    const opened = openAt === t.at;
    return (
      <li key={t.at} className={cn("py-3", lead && "pt-0")}>
        <p className={cn("text-foreground", lead ? "text-base font-medium leading-snug" : "text-sm")}>{t.name}</p>
        {(lead || opened) && <p className="mt-1 text-sm text-muted-foreground">{t.says}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {out ? (
            <p role="status" className={cn("text-sm", out.bad ? "text-destructive" : "text-muted-foreground")}>{out.says}</p>
          ) : reads && m.items.length ? (
            <button type="button" className={cn(small, lead && "bg-primary text-primary-foreground ring-primary hover:bg-primary/85")} aria-expanded={opened} onClick={() => (setPinned(opened ? null : m), setOpenAt(opened ? null : t.at))}>{opened ? "Close" : m.items.length === 1 ? "Read it" : "Read them"}</button>
          ) : m.press.length ? (
            <button type="button" className={cn(small, lead && "bg-primary text-primary-foreground ring-primary hover:bg-primary/85")} onClick={() => tell(t.at, pressAll(m.press))}>{m.label}</button>
          ) : null}
          {m.open && <a href={hashOf(m.open)} onClick={onClose} className="text-sm text-muted-foreground underline underline-offset-4">Open</a>}
          <span className="text-xs text-muted-foreground">{[nameOf(m.space), lead ? m.cost.says : ""].filter(Boolean).join(" · ")}</span>
        </div>
        {opened && m.items.length > 0 && (
          <ul className="mt-2 space-y-3 border-l border-border pl-3">
            {m.items.map((i) => (
              <li key={i.at} className="text-sm">
                <p className="text-foreground">{i.says}</p>
                {i.shows && <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">{after(i.shows, i.says)}</p>}
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  {said[i.at] ? <p role="status" className={said[i.at]?.bad ? "text-destructive" : "text-muted-foreground"}>{said[i.at]?.says}</p> : i.press.length > 0 && <button type="button" className={small} onClick={() => tell(i.at, pressAll(i.press))}>{i.press[0]?.is === "answer" ? (i.yes ?? "Yes") : "Do it"}</button>}
                  <a href={hashOf(i.at)} onClick={onClose} className="text-muted-foreground underline underline-offset-4">Open</a>
                </div>
              </li>
            ))}
            {/* Folded paperwork is one press once every line of it has been shown. */}
            {m.press.length > 1 && <li><button type="button" className={small} onClick={() => tell(t.at, pressAll(m.press))}>{m.label}</button></li>}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className="fixed inset-0 z-overlay" role="dialog" aria-label="Activity">
      <button type="button" aria-label="Close activity" className="absolute inset-0 bg-foreground/10" onClick={onClose} />
      <div id="activity" tabIndex={-1} className="lab-rise absolute top-2 right-2 bottom-2 flex w-[min(27rem,calc(100%-1rem))] flex-col overflow-hidden rounded-panel bg-background shadow-float outline-none">
        <div className="flex items-center px-5 pt-4 pb-2">
          <h2 className="flex-1 text-base font-medium">Activity</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-1.5 text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:p-3"><X className="size-4" /></button>
        </div>
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 pb-6">
          <section>
            {first ? (
              <ul className="divide-y divide-border">
                {move(first, true)}
                {(more ? rest : rest.slice(0, 2)).map((t) => move(t, false))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{!data.ready ? "Reading what needs you" : toAnswer.some((w) => w.waits) ? `${toAnswer.filter((w) => w.waits).length} waiting for your yes, below.` : "Nothing needs you."}</p>
            )}
            {rest.length > 2 && <button type="button" className="text-sm text-muted-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60" onClick={() => setMore((m) => !m)}>{more ? "Fewer" : `${rest.length - 2} more moves`}</button>}
          </section>
          {data.running.length > 0 && (
            <section>
              <h3 className="text-sm text-muted-foreground">Under way</h3>
              <ul>
                {data.running.map((w) => (
                  <li key={w.at} className="flex flex-wrap items-baseline gap-2 py-2 text-sm">
                    <span aria-hidden className={cn("size-1.5 shrink-0 self-center rounded-full bg-claude", w.state?.id === "running" && "lab-live")} />
                    <span className="min-w-0 flex-1 truncate">{w.name}</span>
                    <span className="shrink-0 text-muted-foreground">{w.state?.id === "open" ? "Waits for an agent" : w.state?.label}</span>
                    {w.can?.some((c) => c.act === "stop") && <button type="button" className={small} onClick={() => tell(w.at, sayMine({ space: partsOfAddress(w.at).space, act: "stop", on: w.at }).then(receiptWords))}>Stop</button>}
                    <ActButtons on={w.at} can={w.can?.filter((c) => c.act !== "stop")} name={w.name} small className="w-full pl-3.5" />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {every && toFinish.length > 0 && (
            <section aria-label="To finish when you like">
              <h3 className="text-sm text-muted-foreground">To finish when you like</h3>
              <ul>
                {toFinish.map((w) => (
                  <li key={w.at} className="py-2 text-sm">
                    <a href={hashOf(w.at)} onClick={onClose} className="block rounded-item wrap-anywhere outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60">{w.name}</a>
                    <span className="block truncate text-muted-foreground">{[nameOf(partsOfAddress(w.at).space), w.says].filter(Boolean).join(" · ")}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Home onClose={onClose} />
          {data.back.length > 0 && (
            <section>
              <h3 className="text-sm text-muted-foreground">Came back</h3>
              <ul>
                {data.back.map((w) => (
                  <li key={w.at} className="py-2 text-sm">
                    <button type="button" aria-expanded={openAt === w.at} onClick={() => setOpenAt(openAt === w.at ? null : w.at)} className="w-full text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
                      <span className={cn("block text-foreground", openAt !== w.at && "line-clamp-2")}>{w.says || w.name}</span>
                      <span className={cn("block text-muted-foreground", openAt !== w.at && "truncate")}>{[nameOf(partsOfAddress(w.at).space), w.name].filter(Boolean).join(" · ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {/* The records behind the moves above, one by one, only for someone who wants them. */}
          {toAnswer.length > 0 && !every && (
            <button type="button" onClick={() => setEvery(true)} className="rounded-item text-sm text-muted-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
              See everything waiting on a yes, one by one
            </button>
          )}
          {toAnswer.length > 0 && every && (
            <section aria-label="Waiting on you">
              <h3 className="text-sm text-muted-foreground">Everything waiting on a yes</h3>
              <ul>
                {toAnswer.map((w) => (
                  <li key={w.at} data-row={w.at} tabIndex={-1} className="rounded-item py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
                    <button type="button" aria-expanded={openAt === w.at} onClick={() => setOpenAt(openAt === w.at ? null : w.at)} className="w-full text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
                      <span className="block truncate">{w.name}</span>
                      <span className="block truncate text-muted-foreground">{[nameOf(partsOfAddress(w.at).space), whoFor(w)].filter(Boolean).join(" · ")}</span>
                    </button>
                    {openAt === w.at && (
                      <div className="mt-2">
                        {said[w.at] ? <p role="status">{said[w.at]?.says}</p> : <Answer key={w.at} thing={w} quiet named onSettled={(r) => setSaid((x) => ({ ...x, [w.at]: { says: `${r.yes ? "You said yes." : "You said no."} ${r.says}${r.undo ? ` To undo: ${r.undo}` : ""}`, bad: false } }))} />}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
