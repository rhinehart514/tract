// Below 1024px: GTM chips, what waits on you, the bet, Claude's change and any error, then the lanes as
// lists (with copy that belongs to no card at the foot of its lane). A card or copy opens as a sheet.

import type { ReactNode } from "react";
import { Sheet } from "@/components/ui/sheet";
import { api } from "@/lib/api";
import { cn, messageOf } from "@/lib/utils";
import { AddButton, AddCopy, EmptyBoard } from "../board/parts";
import { Gate, type GateActions } from "../Gate";
import { BetSentence } from "../story/BetSentence";
import { COLUMNS, LANE_COPY } from "../story/plain";
import { CardOnBoard } from "./Board";
import { cardOf, NONE } from "./hooks";
import { Chips, Inspector, titleOf, type Ctx } from "./Inspector";

export function Phone({ c, gate, notices }: { c: Ctx; gate: GateActions; notices: ReactNode }) {
  const open = c.sel.kind === "copy" || cardOf(c.sel) !== null;
  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
        {c.ws.pages.length > 1 && (
          <nav aria-label="GTMs" className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-border px-4 py-2.5">
            {c.ws.pages.map((p) => (
              <button key={p.id} type="button" aria-current={p.id === c.ws.page ? "page" : undefined} onClick={() => p.id !== c.ws.page && void api.openPage(c.ws.product, p.id).then(c.reload, (e: unknown) => c.fail(messageOf(e)))} className={cn("flex h-8 shrink-0 items-center rounded-full px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-selection", p.id === c.ws.page ? "bg-foreground font-medium text-background" : "bg-muted text-foreground")}>
                {p.name}
              </button>
            ))}
          </nav>
        )}
        <section aria-label="Waiting on you" className="shrink-0 space-y-2 border-b border-border px-2 py-3">
          <h2 className="px-2 text-sm font-medium text-foreground">Waiting on you{c.ws.waiting.length ? ` · ${c.ws.waiting.length}` : ""}</h2>
          <Gate product={c.ws.product} items={c.ws.waiting} actions={gate} onChanged={c.reload} />
        </section>
        <div className="border-b border-border px-4 py-3">
          <BetSentence key={`${c.ws.product}/${c.ws.page}`} product={c.ws.product} bet={c.bet} onSaved={c.reload} />
        </div>
        <div className="flex flex-col gap-2 px-4 pt-3 empty:hidden">{notices}</div>
        {c.ws.architecture.nodes.length === 0 ? <EmptyBoard product={c.ws.product} runner={c.ws.runner} requests={c.ws.requests} onReload={c.reload} /> : <Lanes c={c} />}
      </main>
      <Sheet open={open} onOpenChange={(o) => !o && c.select(NONE)} title={titleOf(c).name} className="max-w-md">
        <Inspector c={c} />
      </Sheet>
    </div>
  );
}

const LANES = [...COLUMNS, { title: "Notes", groups: [{ kind: "note" as const, label: null }] }];

function Lanes({ c }: { c: Ctx }) {
  const nodes = c.ws.architecture.nodes;
  return (
    <ol className="grid gap-y-8 px-4 pt-5 pb-20">
      {LANES.map((col) => {
        const copy = LANE_COPY[col.title];
        return (
          <li key={col.title} className="min-w-0 space-y-3">
            <h2 className="px-1 text-sm font-medium text-foreground">{col.title}</h2>
            {col.groups.map((g, gi) => {
              const here = nodes.filter((n) => n.kind === g.kind);
              if (gi > 0 && here.length === 0) return null;
              return (
                <div key={g.kind} className="space-y-2">
                  {g.label && <h3 className="px-1 pt-3 text-sm text-muted-foreground">{g.label}</h3>}
                  <ul className="space-y-2 empty:hidden">
                    {here.map((n) => (
                      <li key={n.id}>
                        <CardOnBoard c={c} node={n} />
                      </li>
                    ))}
                  </ul>
                  <AddButton column={g.label ?? col.title} onAdd={() => c.select({ kind: "cards", ids: [c.board.add(g.kind, undefined)] })} />
                </div>
              );
            })}
            {copy && (
              <div className="space-y-2 pt-3">
                <Chips c={c} assets={c.ws.assets.filter((a) => (!a.card || !nodes.some((n) => n.id === a.card)) && copy.includes(a.kind))} />
                <AddCopy kinds={copy} onAdd={(k) => c.startCopy(k, null)} />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
