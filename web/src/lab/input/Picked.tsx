// What's picked, and what can be done with it: ask about it, see it several ways, turn it into another
// form, fork it, or see where it's from. The same for a number, a person, a step or a whole surface.

import { X } from "lucide-react";
import { useState } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import { sayMine, useOnce } from "@/lib/protocol";
import { askInput, note, pick, useHere } from "../shell/ctx";
import { receiptWords, useOnceAt } from "../shell/data";
import { act as ask, offered } from "../acts/open.ts";

const FORMS = [["list", "A list"], ["compare", "Side by side"], ["model", "Numbers to drag"], ["proof", "For and against"], ["canvas", "A map"], ["document", "A page of words"]] as const;

export function Picked() {
  const here = useHere();
  const [open, setOpen] = useState<"forms" | "from" | "do" | null>(null);
  const [first, ...rest] = here.selection;
  // What it offers itself: every act has the one form.
  const can = offered(useOnceAt(first && !rest.length ? first.at : null).seen?.thing?.can).filter((c) => !["fork", "compare", "transform"].includes(c.act));
  if (!first) return null;
  const w = here.workspace;
  const parts = partsOfAddress(first.at);
  const onSurface = parts.kind === "surface";
  // Where what's made of it lands: the workspace by its address.
  const bench = w ? addressOf(w.space, "workspace", w.id) : "";
  const into = w && !onSurface ? { into: bench } : {};
  const run = (act: string, input: Record<string, unknown>) => {
    void sayMine({ space: w?.space ?? parts.space, act, on: first.at, input }).then(
      (r) => {
        const out = receiptWords(r);
        note(out.says, out.bad);
        if (!out.bad) pick(null);
      },
      (e: Error) => note(e.message, true),
    );
    setOpen(null);
  };
  const act = "rounded-item px-3 py-1.5 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2.5";
  return (
    <div className="lab-rise rounded-panel bg-background p-1.5 shadow-float ring-1 ring-selection/40" onMouseDown={(e) => e.preventDefault()}>
      <div className="flex flex-wrap items-center gap-x-0.5">
        <span className="max-w-full min-w-0 truncate pr-2 pl-2.5 text-sm font-medium">{rest.length ? `${here.selection.length} picked` : first.name}</span>
        <button type="button" className={act} onClick={() => askInput()}>Ask</button>
        {w && rest.length === 0 && <button type="button" className={act} onClick={() => run("fork", into)}>{onSurface ? "Fork" : "Several ways"}</button>}
        {w && rest.length > 0 && <button type="button" className={act} onClick={() => run("compare", { with: rest.map((p) => p.at), into: bench })}>Compare</button>}
        {w && <button type="button" className={act} aria-expanded={open === "forms"} onClick={() => setOpen(open === "forms" ? null : "forms")}>Turn into</button>}
        {can.length > 0 && <button type="button" className={act} aria-expanded={open === "do"} onClick={() => setOpen(open === "do" ? null : "do")}>Do</button>}
        <button type="button" className={act} aria-expanded={open === "from"} onClick={() => setOpen(open === "from" ? null : "from")}>Where it's from</button>
        <button type="button" aria-label="Pick nothing" className={`${act} ml-auto text-muted-foreground`} onClick={() => pick(null)}><X className="size-4" /></button>
      </div>
      {open === "forms" && (
        <div className="mt-1 flex flex-wrap gap-0.5 border-t border-border pt-1">
          {FORMS.map(([to, label]) => (
            <button key={to} type="button" className={act} onClick={() => run("transform", { to, ...into })}>{label}</button>
          ))}
        </div>
      )}
      {open === "do" && (
        <div className="mt-1 flex flex-wrap gap-0.5 border-t border-border pt-1">
          {can.map((c) => (
            <button key={c.act} type="button" className={act} onClick={() => (setOpen(null), ask(first.at, c))}>{c.label}</button>
          ))}
        </div>
      )}
      {open === "from" && <From at={first.at} />}
    </div>
  );
}

function From({ at }: { at: string }) {
  const p = partsOfAddress(at);
  const seen = useOnce({ at: p.kind === "surface" ? addressOf(p.space, "surface", p.id) : at }).seen;
  const t = seen?.thing;
  if (!t) return <p className="border-t border-border px-2.5 py-2 text-sm text-muted-foreground">Reading it</p>;
  return (
    <div className="max-h-56 space-y-1 overflow-y-auto border-t border-border px-2.5 py-2 text-sm">
      <p className="text-foreground">{t.says}</p>
      {(t.more ?? []).slice(0, 8).map((m, i) => <p key={i} className="text-muted-foreground">{m}</p>)}
      {t.open && <p><a href={t.open.url} target="_blank" rel="noreferrer" className="underline underline-offset-4">{t.open.label}</a></p>}
      {(t.links ?? []).slice(0, 6).map((l) => <p key={l.to + l.as} className="text-muted-foreground">{l.as}: {l.name}</p>)}
    </div>
  );
}
