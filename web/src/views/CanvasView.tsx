// The architecture workspace: overlays and add on top, the map in the middle,
// properties on the right, the agent bar at the bottom.

import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import type { ArchMetrics, ArchNode, Architecture, NodeKind, Signal, SurfaceType, Workspace } from "@core/types.ts";
import { NODE_KINDS, SURFACE_TYPES } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { ArchCanvas, OVERLAYS, type Overlay } from "@/components/signature/ArchCanvas";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { KIND_LABEL, NodeGlyph, SURFACE_LABEL } from "@/lib/arch";
import { edgeKey, type Ghost } from "@core/architecture.ts";
import type { useProposal } from "@/hooks/useProposal";
import { AgentThread } from "./AgentThread";
import { GhostCard, ProposalNote, ProposalStrip } from "./Proposal";
import { MapSummary, NodeInspector } from "./Inspector";

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "node";

export const addNode = (a: Architecture, kind: NodeKind, surface: SurfaceType | undefined, near: [number, number]): [Architecture, string] => {
  const label = surface ? SURFACE_LABEL[surface] : `New ${KIND_LABEL[kind].toLowerCase()}`;
  let id = slug(label);
  for (let i = 2; a.nodes.some((n) => n.id === id); i++) id = `${slug(label)}-${i}`;
  const node: ArchNode = { id, kind, label, status: "idea", ...(surface ? { surface } : {}), at: near };
  return [{ ...a, nodes: [...a.nodes, node] }, id];
};

export function AddMenu({ onAdd }: { onAdd: (kind: NodeKind, surface?: SurfaceType) => void }) {
  return (
    <Menu>
      <MenuTrigger render={<Button size="sm" variant="outline" />}>
        <Plus /> Add
      </MenuTrigger>
      <MenuContent>
        <MenuLabel>Surface</MenuLabel>
        {SURFACE_TYPES.map((t) => (
          <MenuItem key={t} onClick={() => onAdd("surface", t)}>
            <NodeGlyph node={{ kind: "surface", surface: t }} /> {SURFACE_LABEL[t]}
          </MenuItem>
        ))}
        <MenuSeparator />
        {NODE_KINDS.filter((k) => k !== "surface").map((k) => (
          <MenuItem key={k} onClick={() => onAdd(k)}>
            <NodeGlyph node={{ kind: k }} /> {KIND_LABEL[k]}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

export function CanvasView({
  ws,
  signals,
  metrics,
  marks,
  review,
  onCompare,
  selected,
  onSelect,
  onChange,
  onReload,
}: {
  ws: Workspace;
  signals: Signal[];
  metrics: ArchMetrics | null;
  marks: Record<string, Ghost>;
  review: ReturnType<typeof useProposal> | null;
  onCompare: () => void;
  selected: string[];
  onSelect: (ids: string[]) => void;
  onChange: (a: Architecture) => void;
  onReload: () => void;
}) {
  const [overlay, setOverlay] = useState<Overlay>("map");
  const p = review?.proposal ?? null;
  // With a proposal open, the map shows production plus the agent's changes.
  // Edits still only ever save production, with the proposed parts left out.
  const a = p ? p.arch : ws.architecture;
  const ghosts = p ? p.ghosts : marks;
  const prodEdges = new Set(ws.architecture.edges.map(edgeKey));
  const change = (next: Architecture) => {
    if (!p) return onChange(next);
    onChange({
      nodes: next.nodes.filter((n) => p.ghosts[n.id] !== "new"),
      edges: next.edges.filter((e) => p.ghosts[e.from] !== "new" && p.ghosts[e.to] !== "new" && (!p.ghostEdges.has(edgeKey(e)) || prodEdges.has(edgeKey(e)))),
    });
  };
  const node = selected.length === 1 ? a.nodes.find((n) => n.id === selected[0]) : undefined;
  const ghost = node && p ? p.ghosts[node.id] : undefined;

  // The side panel: properties of what's selected, or the conversation with agents.
  // A new agent run opens the conversation; picking a proposed change opens its card.
  const [tab, setTab] = useState<"properties" | "agent">("properties");
  const running = ws.requests.some((r) => r.status === "running");
  const ghostKey = ghost && node ? `${node.id}:${ghost}` : "";
  const [seen, setSeen] = useState({ running, ghostKey });
  if (seen.running !== running || seen.ghostKey !== ghostKey) {
    setSeen({ running, ghostKey });
    if (running && !seen.running) setTab("agent");
    if (ghostKey && ghostKey !== seen.ghostKey) setTab("properties");
  }

  // Delete removes the selection; Escape clears it. Never while typing.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.key === "Escape") onSelect([]);
      if ((e.key === "Backspace" || e.key === "Delete") && selected.length) {
        e.preventDefault();
        const gone = new Set(selected);
        change({ nodes: a.nodes.filter((n) => !gone.has(n.id)), edges: a.edges.filter((x) => !gone.has(x.from) && !gone.has(x.to)) });
        onSelect([]);
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  const add = (kind: NodeKind, surface?: SurfaceType) => {
    // New nodes land beside the selection, or below the map.
    const anchor = node?.at ?? [0, Math.max(0, ...a.nodes.map((n) => n.at?.[1] ?? 0)) + 140];
    const [next, id] = addNode(a, kind, surface, node ? [anchor[0] + 260, anchor[1]] : [anchor[0], anchor[1]]);
    change(node && !ghost ? { ...next, edges: [...next.edges, { from: node.id, to: id }] } : next);
    onSelect([id]);
  };


  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col md:flex-row">
      <div className="relative flex min-h-96 min-w-0 flex-1 flex-col">
        <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto rounded-full bg-surface p-0.5 shadow-float ring-1 ring-border">
            <SegmentedControl<Overlay> label="Overlay" size="sm" value={overlay} onValueChange={setOverlay} options={OVERLAYS} />
          </div>
          <div className="pointer-events-auto">
            <AddMenu onAdd={add} />
          </div>
        </div>
        {a.nodes.length === 0 ? (
          <EmptyState title="Nothing on the map yet. Add who you sell to, then where they find you." action={<AddMenu onAdd={add} />} />
        ) : (
          <ArchCanvas arch={a} selected={selected} onSelect={onSelect} onChange={change} overlay={overlay} evidence={ws.evidence} readings={ws.readings} marks={ghosts} ghostEdges={p?.ghostEdges} fitKey={`${ws.product}:${ws.branch}`} />
        )}
        {p && review && (
          <div className="pointer-events-none absolute inset-x-3 top-28 z-10 flex justify-center sm:top-16 lg:top-3 lg:right-28 lg:left-84">
            <ProposalStrip p={p} error={review.error} onKeepAll={() => void review.keepAll()} onDiscard={() => void review.discard()} onCompare={onCompare} />
          </div>
        )}
      </div>
      <aside aria-label="Side panel" className="flex max-h-80 min-h-0 shrink-0 flex-col border-t border-border bg-background md:max-h-none md:w-80 md:border-t-0 md:border-l xl:w-96">
        <div className="flex shrink-0 items-center px-3 pt-3">
          <SegmentedControl<"properties" | "agent">
            label="Side panel"
            size="sm"
            value={tab}
            onValueChange={setTab}
            options={[
              { value: "properties", label: "Properties" },
              { value: "agent", label: "Agent", extra: running ? <span className="size-1.5 animate-pulse rounded-full bg-primary" aria-label="working" /> : null },
            ]}
          />
        </div>
        {tab === "agent" ? (
          <AgentThread
            product={ws.product}
            branch={ws.branch}
            runner={ws.runner}
            requests={ws.requests}
            arch={a}
            selection={selected}
            onClearSelection={() => onSelect([])}
            live={p?.branch.name ?? null}
            open={ws.branches.map((b) => b.name)}
            onShow={(b) => review?.show(b)}
            onChanged={onReload}
          />
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            {node && ghost && p && review ? (
              <GhostCard key={`${node.id}:${ghost}`} node={node} ghost={ghost} p={p} prod={ws.architecture} onKeep={() => (review.keep(node.id), onSelect([]))} onSkip={() => (review.skip(node.id), onSelect([]))} onSelect={onSelect} />
            ) : node ? (
              <NodeInspector key={node.id} node={node} ws={ws} signals={signals} onChange={onChange} onSelect={onSelect} onEvidence={onReload} />
            ) : (
              <>
                {p && <ProposalNote p={p} />}
                <MapSummary metrics={metrics} ws={ws} onSelect={onSelect} />
              </>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
