// Every surface the product shows up on, as people meet it: the share card, the
// type, who it's for and what they should believe. Mobbin for your own distribution.

import { Bot, RefreshCw } from "lucide-react";
import { useState } from "react";
import type { ArchNode, Signal, SurfaceType, Workspace, Architecture } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { gapOf } from "@/components/signature/ArchCanvas";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { NodeGlyph, StatusMark, STATUS_LABEL, SURFACE_LABEL } from "@/lib/arch";
import { cn } from "@/lib/utils";
import { NodeInspector } from "./Inspector";

function Face({ n, ws }: { n: ArchNode; ws: Workspace }) {
  const p = n.url ? ws.previews.find((x) => x.url === n.url) : undefined;
  if (p?.image) return <img src={p.image} alt="" loading="lazy" className="aspect-video w-full bg-muted object-cover" />;
  // No share image yet: a quiet face with the surface's glyph; the caption names it.
  return (
    <div className={cn("grid aspect-video w-full place-items-center bg-muted", n.status === "idea" && "bg-surface")}>
      <span className="grid size-10 place-items-center rounded-xl bg-background text-muted-foreground shadow-tile">
        <NodeGlyph node={n} className="size-5" />
      </span>
    </div>
  );
}

function StatusPill({ status }: { status: ArchNode["status"] }) {
  const tone = status === "live" ? "bg-success/10 text-success" : status === "building" ? "bg-warning/10 text-warning" : "bg-muted text-muted-foreground";
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium", tone)}>
      <StatusMark status={status} className="size-1.5" />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function GalleryView({ ws, signals, selected, onSelect, onChange, onReload }: { ws: Workspace; signals: Signal[]; selected: string[]; onSelect: (ids: string[]) => void; onChange: (a: Architecture) => void; onReload: () => void }) {
  const [type, setType] = useState<SurfaceType | "all">("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const surfaces = ws.architecture.nodes.filter((n) => n.kind === "surface");
  const types = [...new Set(surfaces.map((n) => n.surface).filter((t): t is SurfaceType => Boolean(t)))];
  const shown = surfaces.filter((n) => type === "all" || n.surface === type);
  const node = selected.length === 1 ? surfaces.find((n) => n.id === selected[0]) : undefined;

  const fetchAll = async () => {
    setBusy(true);
    setError(null);
    const urls = surfaces.flatMap((n) => (n.url ? [n.url] : []));
    const results = await Promise.allSettled(urls.map((u) => api.preview(u)));
    const failed = results.filter((r) => r.status === "rejected").length;
    if (failed) setError(`${failed} of ${urls.length} couldn't be fetched.`);
    setBusy(false);
    onReload();
  };

  if (surfaces.length === 0) return <EmptyState title="No surfaces yet. Add one on the canvas." />;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col md:flex-row">
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-1.5 bg-background/95 px-4 py-3 backdrop-blur-sm md:px-6">
          {(["all", ...types] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              aria-pressed={type === t}
              className={cn("h-8 rounded-full px-3 text-sm transition-colors duration-150", type === t ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
            >
              {t === "all" ? "All" : SURFACE_LABEL[t]}
              <span className="ml-1.5 font-mono tabular-nums opacity-60">{t === "all" ? surfaces.length : surfaces.filter((n) => n.surface === t).length}</span>
            </button>
          ))}
          <span className="ml-auto flex items-center gap-2">
            {error && <span className="text-sm text-destructive">{error}</span>}
            <Button size="sm" variant="ghost" onClick={() => void fetchAll()} disabled={busy}>
              <RefreshCw className={cn(busy && "animate-spin")} /> Previews
            </Button>
          </span>
        </div>
        <ul className="grid grid-cols-1 gap-6 px-4 pb-12 sm:grid-cols-2 md:px-8 xl:grid-cols-3 2xl:grid-cols-4">
          {shown.map((n) => {
            const gap = gapOf(n, ws.architecture, ws.evidence);
            const isSel = selected.includes(n.id);
            return (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => onSelect([n.id])}
                  className={cn(
                    "group flex h-full w-full flex-col overflow-hidden rounded-2xl bg-surface text-left ring-1 transition duration-200 ease-out outline-none hover:-translate-y-0.5 hover:shadow-float focus-visible:ring-2 focus-visible:ring-ring",
                    isSel ? "shadow-float ring-2 ring-primary" : "shadow-tile ring-border",
                  )}
                >
                  <Face n={n} ws={ws} />
                  <div className="flex flex-1 flex-col gap-1 border-t border-border p-5">
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 truncate text-base font-semibold text-foreground">{n.label}</p>
                      <StatusPill status={n.status} />
                    </div>
                    <p className="truncate font-mono text-xs text-muted-foreground">{n.url ? new URL(n.url).host + new URL(n.url).pathname.replace(/\/$/, "") : SURFACE_LABEL[n.surface ?? "owned"]}</p>
                    <p className={cn("mt-2 line-clamp-2 text-sm leading-relaxed", n.perception ? "text-foreground/80" : "text-muted-foreground/70 italic")}>{n.perception ? `“${n.perception}”` : "No belief written yet."}</p>
                  </div>
                  <div className="flex items-center gap-2 border-t border-border bg-muted/30 px-5 py-3 text-xs text-muted-foreground">
                    <NodeGlyph node={n} className="size-3.5" />
                    <span className="min-w-0 flex-1 truncate">{SURFACE_LABEL[n.surface ?? "owned"]}</span>
                    {gap && <span className="shrink-0 text-warning">{gap}</span>}
                    {n.agentReadable && <Bot className="size-3.5 shrink-0" aria-label="Agents can use it" />}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {node && (
        <aside aria-label="Properties" className="max-h-96 min-h-0 shrink-0 overflow-y-auto border-t border-border md:max-h-none md:w-80 md:border-t-0 md:border-l">
          <NodeInspector key={node.id} node={node} ws={ws} signals={signals} onChange={onChange} onSelect={onSelect} onEvidence={onReload} />
        </aside>
      )}
    </div>
  );
}
