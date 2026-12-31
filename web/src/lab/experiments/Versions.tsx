// The other kind of try: a whole version of the business, or an idea for one. Each by how far the world
// has taken it, on the same five steps, with what was spent and what can be said about it.

import { useState } from "react";
import type { Node } from "@core/forks.ts";
import { sayMine } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { hashOf } from "@/now/where";
import { note } from "../shell/ctx";
import { receiptWords } from "../shell/data";

export function Versions({ space, nodes }: { space: string; nodes: Node[] }) {
  const [open, setOpen] = useState(false);
  if (!nodes.length) return null;
  const steps = nodes[0]?.steps ?? [];
  return (
    <section aria-label="Versions of the business" className="mt-10">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="rounded-item text-sm underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2">
        {nodes.length === 1 ? "1 other version of the business" : `${nodes.length} other versions of the business`}
      </button>
      <div hidden={!open} className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-b border-foreground/15 text-left text-xs text-muted-foreground">
              <th scope="col" className="py-1.5 pr-4 font-normal">Version</th>
              {steps.map((s) => <th key={s.id} scope="col" className="w-20 py-1.5 font-normal">{s.label}</th>)}
              <th scope="col" className="w-16 py-1.5 font-normal">Spent</th>
              <th scope="col" className="w-32 py-1.5 font-normal"><span className="sr-only">Do</span></th>
            </tr>
          </thead>
          <tbody>
            {nodes.map((n) => <Version key={n.at} space={space} n={n} />)}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Version({ space, n }: { space: string; n: Node }) {
  const [why, setWhy] = useState<string | null>(null);
  const act = async (name: string, input: Record<string, unknown>) => {
    const r = await sayMine({ space, act: name, on: n.version && name !== "fork-idea" ? n.version : n.at, input }).then(receiptWords, (e: Error) => ({ says: e.message, bad: true }));
    note(r.says, r.bad);
    setWhy(null);
  };
  const btn = "rounded-full px-3 py-1 ring-1 ring-border outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring/60";
  return (
    <tr className={cn("border-b border-foreground/10 align-top", n.ended?.how === "stopped" && "opacity-55")}>
      <td className="py-3 pr-4">
        <a href={hashOf(n.at)} className="font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60">{n.name}</a>
        <p className="line-clamp-2 text-xs text-muted-foreground">{n.ended ? `${n.ended.how === "kept" ? "Taken in" : "Stopped"}. ${n.ended.why}` : n.is === "paused" ? `Paused. ${n.says}` : n.is === "standing" ? `Kept running for ${n.for}.` : (n.verdict?.says ?? n.on?.says ?? n.says)}</p>
      </td>
      {n.steps.map((s) => (
        <td key={s.id} className="py-3" title={s.says}>
          <span aria-label={s.reached ? s.says : `Not ${s.label.toLowerCase()}`} className={cn("inline-block h-2.5 w-14 rounded-full", s.reached ? "bg-foreground" : "lab-unknown")} />
          {s.reached && <span className="block text-xs text-muted-foreground tabular-nums">{s.n}</span>}
        </td>
      ))}
      <td className="py-3 tabular-nums">{n.cost ? `$${n.cost.toFixed(2)}` : <span className="text-muted-foreground">none</span>}</td>
      <td className="py-3">
        {why !== null ? (
          <form
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (why.trim()) void act("stop-fork", { why: why.trim() });
            }}
          >
            <input autoFocus aria-label="Why it's stopped" placeholder="Why?" value={why} onChange={(e) => setWhy(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setWhy(null)} className="w-28 rounded-tile bg-surface px-2 py-1 ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60" />
          </form>
        ) : (
          <span className="flex flex-wrap justify-end gap-1.5">
            {n.can.includes("take-in") && <button type="button" className={btn} onClick={() => void act("take-in", {})}>Take in</button>}
            {n.can.includes("pause-fork") && <button type="button" className={btn} onClick={() => void act("pause-fork", {})}>Pause</button>}
            {n.can.includes("resume-fork") && <button type="button" className={btn} onClick={() => void act("resume-fork", {})}>Resume</button>}
            {n.can.includes("stop-fork") && <button type="button" className={btn} onClick={() => setWhy("")}>Stop</button>}
            {n.can.includes("bring-back") && <button type="button" className={btn} onClick={() => void act("bring-back", {})}>Bring back</button>}
          </span>
        )}
      </td>
    </tr>
  );
}
