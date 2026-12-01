// What fed what: gtm/ versions and sources feed agent runs, runs produce signals,
// signals are answered by moves on channels, moves end in outcomes.
// Built from the run log and the move-to-signal links. Click a node to trace it.

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { State, Truth } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { Badge } from "@/components/ui/badge";
import { ago } from "@/lib/api";
import { cn } from "@/lib/utils";

type Node = { id: string; col: number; label: string; meta: string; tone?: "warn" | "accent" };
type Edge = { from: string; to: string };

const COLS = ["Truth (gtm/)", "Sources", "Agents", "Signals", "Moves", "Outcomes"];
const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? "" : "s"}`;

export function FlowView({ state, product, truths }: { state: State; product: string | null; truths: Record<string, Truth> }) {
  const runs = useMemo(() => state.runs.filter((r) => !product || r.product === product), [state.runs, product]);
  const signals = useMemo(() => state.signals.filter((s) => !product || s.product === product), [state.signals, product]);
  const moves = useMemo(() => state.moves.filter((m) => !product || m.product === product), [state.moves, product]);
  const current = useMemo(() => Object.fromEntries(state.products.map((p) => [p.id, p.truthVersion])), [state.products]);

  const { nodes, edges, stale } = useMemo(() => {
    const nodes = new Map<string, Node>();
    const edges: Edge[] = [];
    const add = (n: Node) => nodes.set(n.id, n);
    const edge = (from: string, to: string) => {
      if (from !== to && nodes.has(from) && nodes.has(to) && !edges.some((e) => e.from === from && e.to === to)) edges.push({ from, to });
    };
    const truthNode = (p: string, v: string) => {
      const id = `truth:${p}:${v}`;
      if (!nodes.has(id)) add({ id, col: 0, label: `${p} ${v}`, meta: current[p] === v ? "current" : "older version", tone: current[p] === v ? "accent" : "warn" });
      return id;
    };
    const stale = signals.filter((s) => s.status === "open" && current[s.product] && s.truthVersion !== current[s.product]);
    const sigById = new Map(signals.map((s) => [s.id, s]));
    const outcomeOf = (m: (typeof moves)[number]): string | null => m.outcome ?? (m.status === "sent" ? "waiting" : null);

    for (const p of state.products.filter((x) => !product || x.id === product)) truthNode(p.id, p.truthVersion);
    for (const k of [...new Set(signals.map((s) => s.kind))]) {
      const list = signals.filter((s) => s.kind === k);
      const st = stale.filter((s) => s.kind === k).length;
      add({
        id: `kind:${k}`,
        col: 3,
        label: k,
        meta: `${list.filter((s) => s.status === "open").length} open, ${list.filter((s) => s.status === "answered").length} answered${st ? `, ${st} stale` : ""}`,
        tone: st ? "warn" : undefined,
      });
    }
    for (const c of [...new Set(moves.map((m) => m.channel))]) {
      const list = moves.filter((m) => m.channel === c);
      add({ id: `ch:${c}`, col: 4, label: c, meta: `${list.filter((m) => m.status === "draft" || m.status === "approved").length} open, ${list.filter((m) => m.status === "sent" || m.status === "closed").length} delivered` });
    }
    for (const o of new Set(moves.map(outcomeOf).filter((x): x is string => Boolean(x)))) {
      add({ id: `out:${o}`, col: 5, label: o.replace("_", " "), meta: plural(moves.filter((m) => outcomeOf(m) === o).length, "move"), tone: ["replied", "meeting", "won", "live"].includes(o) ? "accent" : undefined });
    }
    for (const r of runs) {
      const aid = `agent:${r.agent}`;
      add({ id: aid, col: 2, label: r.agent, meta: plural(runs.filter((x) => x.agent === r.agent).length, "run") });
      edge(truthNode(r.product, r.truthVersion), aid);
      for (const input of r.inputs.filter((i) => i.startsWith("source:"))) {
        const sid = `src:${input.slice(7)}`;
        add({ id: sid, col: 1, label: input.slice(7), meta: plural(runs.filter((x) => x.inputs.includes(input)).length, "run") });
        edge(sid, aid);
      }
      for (const out of r.outputs) {
        const [kind, raw] = out.split(":");
        const sig = kind === "signal" ? sigById.get(Number(raw)) : undefined;
        if (sig) edge(aid, `kind:${sig.kind}`);
        const mv = kind === "move" ? moves.find((x) => x.id === Number(raw)) : undefined;
        if (mv) edge(aid, `ch:${mv.channel}`);
      }
    }
    for (const s of signals) edge(truthNode(s.product, s.truthVersion), `kind:${s.kind}`);
    for (const m of moves) {
      for (const sid of m.signalIds) {
        const s = sigById.get(sid);
        if (s) edge(`kind:${s.kind}`, `ch:${m.channel}`);
      }
      const o = outcomeOf(m);
      if (o) edge(`ch:${m.channel}`, `out:${o}`);
    }
    return { nodes: [...nodes.values()], edges, stale };
  }, [runs, signals, moves, current, state.products, product]);

  const [sel, setSel] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState<{ d: string; key: string; lit: boolean }[]>([]);

  const lit = useMemo(() => {
    if (!sel) return null;
    const set = new Set([sel]);
    const walk = (id: string, up: boolean) => {
      for (const e of edges) {
        const [a, b] = up ? [e.to, e.from] : [e.from, e.to];
        if (a === id && !set.has(b)) {
          set.add(b);
          walk(b, up);
        }
      }
    };
    walk(sel, true);
    walk(sel, false);
    return set;
  }, [sel, edges]);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const draw = () => {
      const box = el.getBoundingClientRect();
      const pos = (id: string) => el.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`)?.getBoundingClientRect();
      setPaths(
        edges.flatMap((e) => {
          const a = pos(e.from);
          const b = pos(e.to);
          if (!a || !b) return [];
          const x1 = a.right - box.left;
          const y1 = a.top + a.height / 2 - box.top;
          const x2 = b.left - box.left;
          const y2 = b.top + b.height / 2 - box.top;
          const m = (x1 + x2) / 2;
          return [{ d: `M${x1} ${y1} C${m} ${y1} ${m} ${y2} ${x2} ${y2}`, key: `${e.from}>${e.to}`, lit: Boolean(lit?.has(e.from) && lit.has(e.to)) }];
        }),
      );
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [edges, lit, nodes]);

  if (!signals.length && !runs.length) return <EmptyState title="Nothing has run yet. Run Find and the flow from gtm/ to outcomes shows up here." />;

  const selNode = nodes.find((n) => n.id === sel);
  const selRuns = sel?.startsWith("agent:") ? runs.filter((r) => `agent:${r.agent}` === sel) : sel?.startsWith("src:") ? runs.filter((r) => r.inputs.includes(`source:${sel.slice(4)}`)) : [];
  const selSignals = !sel ? stale : sel.startsWith("kind:") ? signals.filter((s) => `kind:${s.kind}` === sel) : sel.startsWith("truth:") ? signals.filter((s) => `truth:${s.product}:${s.truthVersion}` === sel) : [];
  const selMoves = sel?.startsWith("ch:") ? moves.filter((m) => `ch:${m.channel}` === sel) : sel?.startsWith("out:") ? moves.filter((m) => `out:${m.outcome ?? (m.status === "sent" ? "waiting" : "")}` === sel) : [];
  const selTruth = sel?.startsWith("truth:") ? truths[sel.split(":")[1] ?? ""] : undefined;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
      <main className="min-h-0 min-w-0 flex-1 overflow-auto p-4 md:p-6">
        <p className={cn("mb-4 text-sm", stale.length ? "text-warning" : "text-success")}>
          {stale.length ? `${plural(stale.length, "open signal")} came in under an older gtm/. Re-check them before you respond.` : "Every open signal came in under the current gtm/."}
        </p>
        <div ref={wrap} className="relative min-w-4xl">
          <svg className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
            {paths.map((p) => (
              <path key={p.key} d={p.d} fill="none" className={cn("transition-opacity duration-150", p.lit ? "stroke-primary" : "stroke-border", lit && !p.lit && "opacity-20")} strokeWidth={p.lit ? 2 : 1.25} />
            ))}
          </svg>
          <div className="relative grid grid-cols-6 gap-6">
            {COLS.map((title, col) => (
              <div key={title} className="min-w-0">
                <h2 className="mb-3 text-sm font-medium text-muted-foreground">{title}</h2>
                <div className="space-y-3">
                  {nodes
                    .filter((n) => n.col === col)
                    .map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        data-node={n.id}
                        onClick={() => setSel(sel === n.id ? null : n.id)}
                        aria-pressed={sel === n.id}
                        className={cn(
                          "block w-full min-w-0 rounded-2xl border bg-surface px-3.5 py-2.5 text-left shadow-tile transition duration-150 ease-out outline-none hover:-translate-y-px hover:border-muted-foreground focus-visible:ring-2 focus-visible:ring-ring",
                          n.tone === "warn" ? "border-warning" : n.tone === "accent" ? "border-primary" : "border-border",
                          sel === n.id && "ring-2 ring-primary",
                          lit && !lit.has(n.id) && "opacity-40",
                        )}
                      >
                        <span className="block truncate text-sm text-foreground">{n.label}</span>
                        <span className="block truncate font-mono text-sm text-muted-foreground tabular-nums">{n.meta}</span>
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>

      <aside aria-label="Inspector" className="min-h-0 shrink-0 overflow-y-auto border-t border-border p-4 lg:w-80 lg:border-t-0 lg:border-l">
        <h2 className="text-sm font-medium text-foreground">{selNode ? selNode.label : "Out of date"}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{selNode ? selNode.meta : "Open signals that came in under an older gtm/."}</p>
        {selTruth && (
          <div className="mt-4 space-y-2 text-sm">
            <p className="text-foreground">{selTruth.message}</p>
            <ul className="space-y-1 text-muted-foreground">
              {selTruth.pillars.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <p className="text-muted-foreground">
              {selTruth.claims.length} claims, {selTruth.voice.rules.length} voice rules, {selTruth.plays.length} lenses
            </p>
          </div>
        )}
        {selRuns.length > 0 && (
          <ul className="mt-4 divide-y divide-border text-sm">
            {selRuns.slice(0, 30).map((r) => (
              <li key={r.id} className="py-2">
                <p className="flex justify-between gap-2">
                  <span className="truncate text-foreground">{r.agent}</span>
                  <span className="shrink-0 font-mono text-muted-foreground tabular-nums">{ago(r.createdAt)}</span>
                </p>
                <p className="truncate font-mono text-muted-foreground">fed: {r.inputs.join(", ")}</p>
                <p className="font-mono text-muted-foreground tabular-nums">made: {r.outputs.length}</p>
              </li>
            ))}
          </ul>
        )}
        {selSignals.length > 0 && (
          <ul className="mt-4 divide-y divide-border text-sm">
            {selSignals.slice(0, 50).map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0 truncate text-foreground">{s.title}</span>
                {s.status === "open" && current[s.product] !== s.truthVersion ? <Badge variant="warning">stale</Badge> : <span className="shrink-0 text-muted-foreground">{s.status}</span>}
              </li>
            ))}
          </ul>
        )}
        {selMoves.length > 0 && (
          <ul className="mt-4 divide-y divide-border text-sm">
            {selMoves.slice(0, 50).map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0 truncate text-foreground">{m.title || m.subject || `${m.channel} #${m.id}`}</span>
                <span className="shrink-0 text-muted-foreground">{m.outcome ?? m.status}</span>
              </li>
            ))}
          </ul>
        )}
        {!selRuns.length && !selSignals.length && !selMoves.length && !selTruth && <p className="mt-4 text-sm text-muted-foreground">{sel ? "Nothing to list here." : "None. Click a node to trace what fed it."}</p>}
      </aside>
    </div>
  );
}
