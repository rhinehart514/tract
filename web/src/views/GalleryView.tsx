// Every surface the product shows up on, as people meet it: the share card, the
// type, who it's for and what they should believe. Mobbin for your own distribution.

import { RefreshCw } from "lucide-react";
import { useState } from "react";
import type { ArchNode, Signal, SurfaceType, Workspace, Architecture } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { gapOf } from "@/components/signature/ArchCanvas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { NodeGlyph, StatusMark, STATUS_LABEL, SURFACE_LABEL } from "@/lib/arch";
import { cn } from "@/lib/utils";
import { NodeInspector } from "./Inspector";

function Face({ n, ws }: { n: ArchNode; ws: Workspace }) {
  const p = n.url ? ws.previews.find((x) => x.url === n.url) : undefined;
  if (p?.image) return <img src={p.image} alt="" loading="lazy" className="aspect-video w-full bg-muted object-cover" />;
  // No share image: the surface's own name, set large, is the face.
  return (
    <div className={cn("relative flex aspect-video w-full flex-col justify-between overflow-hidden bg-muted p-4", n.status === "idea" && "bg-surface")}>
      <span className="grid size-8 place-items-center rounded-lg bg-background text-muted-foreground shadow-tile">
        <NodeGlyph node={n} className="size-4" />
      </span>
      <span className="line-clamp-2 text-lg font-medium tracking-tight text-foreground">{p?.title || n.label}</span>
    </div>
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
        <ul className="grid grid-cols-1 gap-x-5 gap-y-7 px-4 pb-10 sm:grid-cols-2 md:px-6 xl:grid-cols-3 2xl:grid-cols-4">
          {shown.map((n) => {
            const gap = gapOf(n, ws.architecture, ws.evidence);
            const isSel = selected.includes(n.id);
            return (
              <li key={n.id}>
                <button type="button" onClick={() => onSelect([n.id])} className="group block w-full text-left outline-none">
                  <div className={cn("overflow-hidden rounded-2xl ring-1 transition duration-150 ease-out group-hover:-translate-y-0.5 group-hover:shadow-float group-focus-visible:ring-2 group-focus-visible:ring-ring", isSel ? "shadow-float ring-2 ring-primary" : "shadow-tile ring-border")}>
                    <Face n={n} ws={ws} />
                  </div>
                  <div className="mt-2.5 flex items-start justify-between gap-3 px-0.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{n.label}</p>
                      <p className="truncate text-sm text-muted-foreground">{n.url ? new URL(n.url).host + new URL(n.url).pathname.replace(/\/$/, "") : SURFACE_LABEL[n.surface ?? "owned"]}</p>
                    </div>
                    <span className="flex shrink-0 items-center gap-1.5 pt-0.5 text-xs text-muted-foreground">
                      {gap ? <Badge variant="warning">{gap}</Badge> : <StatusMark status={n.status} />}
                      {!gap && STATUS_LABEL[n.status]}
                    </span>
                  </div>
                  {n.perception && <p className="mt-1 line-clamp-2 px-0.5 text-sm text-muted-foreground">“{n.perception}”</p>}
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
