// DetailLayout: what fed what. Built from the run log (every agent run records the
// gtm/ version and inputs it used) and the cards it produced.
// Click a node to see exactly what it holds; anything built on an old gtm/ shows up here.

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Card, Lane, State, Truth } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { Badge } from "@/components/ui/badge";
import { ago } from "@/lib/api";
import { cn } from "@/lib/utils";

type Node = { id: string; col: number; label: string; meta: string; tone?: "warn" | "accent" };
type Edge = { from: string; to: string };

const LANE_LABEL: Record<Lane, string> = { found: "Found", writing: "Writing", approved: "Approved", sent: "Sent", replied: "Replied", closed: "Closed" };
const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? "" : "s"}`;
const COLS = ["Truth (gtm/)", "Sources", "Agents", "Cards", "Results"];

export function FlowView({ state, product, truths }: { state: State; product: string | null; truths: Record<string, Truth> }) {
  const runs = useMemo(() => state.runs.filter((r) => !product || r.product === product), [state.runs, product]);
  const cards = useMemo(() => state.cards.filter((c) => !product || c.product === product), [state.cards, product]);
  const current = useMemo(() => Object.fromEntries(state.products.map((p) => [p.id, p.truthVersion])), [state.products]);

  const { nodes, edges, staleCards } = useMemo(() => {
    const nodes = new Map<string, Node>();
    const edges: Edge[] = [];
    const add = (n: Node) => nodes.set(n.id, n);
    const edge = (from: string, to: string) => {
      if (!edges.some((e) => e.from === from && e.to === to)) edges.push({ from, to });
    };
    const cardLane = new Map(cards.map((c) => [`card:${c.id}`, c.lane]));
    const staleCards = cards.filter((c) => c.lane !== "sent" && c.lane !== "closed" && c.lane !== "replied" && current[c.product] && c.truthVersion !== current[c.product]);

    // The current gtm/ always shows, even before anything has been built from it.
    for (const p of state.products.filter((x) => !product || x.id === product)) {
      add({ id: `truth:${p.id}:${p.truthVersion}`, col: 0, label: `${p.id} ${p.truthVersion}`, meta: "current", tone: "accent" });
    }
    for (const c of cards) {
      const tid = `truth:${c.product}:${c.truthVersion}`;
      if (!nodes.has(tid)) {
        const isCurrent = current[c.product] === c.truthVersion;
        add({ id: tid, col: 0, label: `${c.product} ${c.truthVersion}`, meta: isCurrent ? "current" : "older version", tone: isCurrent ? "accent" : "warn" });
      }
    }
    for (const r of runs) {
      const aid = `agent:${r.agent}`;
      add({ id: aid, col: 2, label: r.agent, meta: plural(runs.filter((x) => x.agent === r.agent).length, "run") });
      const tid = `truth:${r.product}:${r.truthVersion}`;
      if (!nodes.has(tid)) add({ id: tid, col: 0, label: `${r.product} ${r.truthVersion}`, meta: current[r.product] === r.truthVersion ? "current" : "older version", tone: current[r.product] === r.truthVersion ? undefined : "warn" });
      edge(tid, aid);
      for (const input of r.inputs.filter((i) => i.startsWith("source:"))) {
        const sid = `src:${input.slice(7)}`;
        add({ id: sid, col: 1, label: input.slice(7), meta: plural(runs.filter((x) => x.inputs.includes(input)).length, "run") });
        edge(sid, aid);
      }
      for (const out of r.outputs) {
        const lane = cardLane.get(out);
        if (lane) edge(aid, `lane:${lane}`);
      }
    }
    const counts = (l: Lane) => cards.filter((c) => c.lane === l).length;
    (["found", "writing", "approved"] as Lane[]).forEach((l) => {
      const stale = staleCards.filter((c) => c.lane === l).length;
      add({ id: `lane:${l}`, col: 3, label: LANE_LABEL[l], meta: `${plural(counts(l), "card")}${stale ? `, ${stale} stale` : ""}`, tone: stale ? "warn" : undefined });
    });
    (["sent", "replied", "closed"] as Lane[]).forEach((l) => add({ id: `lane:${l}`, col: 4, label: LANE_LABEL[l], meta: plural(counts(l), "card"), tone: l === "replied" && counts(l) ? "accent" : undefined }));
    edge("lane:found", "lane:writing");
    edge("lane:writing", "lane:approved");
    edge("lane:approved", "lane:sent");
    edge("lane:sent", "lane:replied");
    edge("lane:found", "lane:closed");
    for (const c of cards) edge(`truth:${c.product}:${c.truthVersion}`, `lane:${c.lane}`);
    return { nodes: [...nodes.values()], edges, staleCards };
  }, [runs, cards, current, state.products, product]);

  const [sel, setSel] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState<{ d: string; key: string; lit: boolean }[]>([]);

  const lit = useMemo(() => {
    if (!sel) return null;
    const set = new Set([sel]);
    const walk = (id: string, dir: "up" | "down") => {
      for (const e of edges) {
        const [a, b] = dir === "up" ? [e.to, e.from] : [e.from, e.to];
        if (a === id && !set.has(b)) {
          set.add(b);
          walk(b, dir);
        }
      }
    };
    walk(sel, "up");
    walk(sel, "down");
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
          const sameCol = Math.abs(a.left - b.left) < 4;
          const x1 = sameCol ? a.left + a.width / 2 - box.left : a.right - box.left;
          const y1 = sameCol ? a.bottom - box.top : a.top + a.height / 2 - box.top;
          const x2 = sameCol ? b.left + b.width / 2 - box.left : b.left - box.left;
          const y2 = sameCol ? b.top - box.top : b.top + b.height / 2 - box.top;
          const m = (x1 + x2) / 2;
          const d = sameCol ? `M${x1} ${y1} L${x2} ${y2}` : `M${x1} ${y1} C${m} ${y1} ${m} ${y2} ${x2} ${y2}`;
          return [{ d, key: `${e.from}>${e.to}`, lit: Boolean(lit?.has(e.from) && lit.has(e.to)) }];
        }),
      );
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [edges, lit, nodes]);

  if (!cards.length && !runs.length) return <EmptyState title="Nothing has run yet. Run Find and the flow from gtm/ to results shows up here." />;

  const selNode = nodes.find((n) => n.id === sel);
  const inspectCards: Card[] = !sel
    ? staleCards
    : sel.startsWith("lane:")
      ? cards.filter((c) => `lane:${c.lane}` === sel)
      : sel.startsWith("truth:")
        ? cards.filter((c) => `truth:${c.product}:${c.truthVersion}` === sel)
        : [];
  const inspectRuns = sel?.startsWith("agent:")
    ? runs.filter((r) => `agent:${r.agent}` === sel)
    : sel?.startsWith("src:")
      ? runs.filter((r) => r.inputs.includes(`source:${sel.slice(4)}`))
      : [];
  const truthOfSel = sel?.startsWith("truth:") ? truths[sel.split(":")[1] ?? ""] : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <main className="min-h-0 min-w-0 flex-1 overflow-auto p-4 md:p-6">
        <p className={cn("mb-4 text-sm", staleCards.length ? "text-warning" : "text-success")}>
          {staleCards.length
            ? `${staleCards.length} open card${staleCards.length > 1 ? "s were" : " was"} built on an older gtm/. Re-check before you send.`
            : "Everything open was built on the current gtm/."}
        </p>
        <div ref={wrap} className="relative min-w-3xl">
          <svg className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
            {paths.map((p) => (
              <path key={p.key} d={p.d} fill="none" className={cn("transition-opacity duration-150", p.lit ? "stroke-primary" : "stroke-border", lit && !p.lit && "opacity-20")} strokeWidth={p.lit ? 2 : 1.25} />
            ))}
          </svg>
          <div className="relative grid grid-cols-5 gap-8">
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
                          "block w-full min-w-0 rounded-md border bg-surface px-3 py-2 text-left transition-colors duration-150 outline-none hover:border-muted-foreground focus-visible:ring-2 focus-visible:ring-ring",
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
        <p className="mt-1 text-sm text-muted-foreground">{selNode ? selNode.meta : "Open cards built on an older gtm/."}</p>

        {truthOfSel && (
          <div className="mt-4 space-y-2 text-sm">
            <p className="text-foreground">{truthOfSel.message}</p>
            <ul className="space-y-1 text-muted-foreground">
              {truthOfSel.pillars.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <p className="text-muted-foreground">
              {truthOfSel.claims.length} claims, {truthOfSel.voice.rules.length} voice rules, {truthOfSel.plays.length} plays
            </p>
          </div>
        )}

        {inspectRuns.length > 0 && (
          <ul className="mt-4 divide-y divide-border text-sm">
            {inspectRuns.slice(0, 30).map((r) => (
              <li key={r.id} className="py-2">
                <p className="flex justify-between gap-2">
                  <span className="truncate text-foreground">{r.agent}</span>
                  <span className="shrink-0 font-mono text-muted-foreground tabular-nums">{ago(r.createdAt)}</span>
                </p>
                <p className="truncate font-mono text-muted-foreground">fed: {r.inputs.join(", ")}</p>
                <p className="font-mono text-muted-foreground tabular-nums">made: {r.outputs.length} cards</p>
              </li>
            ))}
          </ul>
        )}

        {inspectCards.length > 0 ? (
          <ul className="mt-4 divide-y divide-border text-sm">
            {inspectCards.slice(0, 50).map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0 truncate text-foreground">{c.title}</span>
                {current[c.product] !== c.truthVersion && c.lane !== "sent" && <Badge variant="warning">stale</Badge>}
              </li>
            ))}
          </ul>
        ) : (
          !inspectRuns.length && !truthOfSel && <p className="mt-4 text-sm text-muted-foreground">{sel ? "Nothing to list here." : "None. Click a node to see what fed it."}</p>
        )}
      </aside>
    </div>
  );
}
