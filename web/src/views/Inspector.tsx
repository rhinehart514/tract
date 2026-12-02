// Properties of the selected node, in plain words: who it's for, what they should
// believe, how it's found, where it leads, the proof behind it and what's missing.
// With nothing selected it scores the whole map.

import { ArrowLeft, ArrowRight, Bot, ExternalLink, Link2, RefreshCw, Trash2, X } from "lucide-react";
import { useState } from "react";
import type { ArchMetrics, ArchNode, Architecture, NodeStatus, Signal, SurfaceType, Workspace } from "@core/types.ts";
import { NODE_STATUSES, SURFACE_TYPES } from "@core/types.ts";
import { gapOf } from "@/components/signature/ArchCanvas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { ago, api } from "@/lib/api";
import { amount, KIND_LABEL, kindLine, NodeGlyph, STATUS_LABEL, StatusMark, SURFACE_LABEL, Trend } from "@/lib/arch";
import { decode } from "@/lib/visual";
import { cn } from "@/lib/utils";

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="block space-y-1.5">
    <span className="text-sm text-muted-foreground">{label}</span>
    {children}
  </label>
);

const selectClass = "h-9 w-full rounded-xl bg-surface px-3 text-sm text-foreground ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60";

// Text that saves when you leave the field, so typing never fights a save.
function Blur({ value, onSave, multiline, placeholder, id, className }: { value: string; onSave: (v: string) => void; multiline?: boolean; placeholder?: string; id: string; className?: string }) {
  const [v, setV] = useState(value);
  const [was, setWas] = useState(value);
  if (value !== was) {
    setWas(value);
    setV(value);
  }
  const commit = () => v.trim() !== value && onSave(v.trim());
  return multiline ? (
    <Textarea id={id} rows={2} className={cn("min-h-20 text-sm", className)} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} />
  ) : (
    <Input id={id} className={className} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()} />
  );
}

function Preview({ ws, url }: { ws: Workspace; url: string }) {
  const p = ws.previews.find((x) => x.url === url);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState(p ?? null);
  const shown = fresh?.url === url ? fresh : (p ?? null);
  const refresh = () => {
    setBusy(true);
    setError(null);
    api
      .preview(url)
      .then(setFresh)
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <div className="overflow-hidden rounded-xl bg-surface ring-1 ring-border">
      {shown?.image ? <img src={shown.image} alt="" className="aspect-video w-full bg-muted object-cover" /> : <div className="grid aspect-video place-items-center bg-muted text-sm text-muted-foreground">{shown ? "No share image" : "Not fetched yet"}</div>}
      <div className="space-y-1 p-3">
        <p className="truncate text-sm font-medium text-foreground">{shown?.title || new URL(url).host}</p>
        {shown?.description && <p className="line-clamp-2 text-sm text-muted-foreground">{shown.description}</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex gap-1 pt-1">
          <Button size="sm" variant="ghost" className="-ml-2" onClick={refresh} disabled={busy}>
            <RefreshCw className={cn(busy && "animate-spin")} /> {shown ? "Refresh" : "Fetch"}
          </Button>
          <Button size="sm" variant="ghost" render={<a href={url} target="_blank" rel="noreferrer" />} nativeButton={false}>
            <ExternalLink /> Open
          </Button>
        </div>
      </div>
    </div>
  );
}

export function MapSummary({ metrics, ws, onSelect }: { metrics: ArchMetrics | null; ws: Workspace; onSelect: (ids: string[]) => void }) {
  const branch = ws.branches.find((b) => b.name === ws.branch);
  const gaps = ws.architecture.nodes.filter((n) => gapOf(n, ws.architecture, ws.evidence));
  const rows: [string, string][] = metrics
    ? [
        ["Surfaces live", `${metrics.liveSurfaces} of ${metrics.surfaces}`],
        ["People reached", `${metrics.audiencesReached} of ${metrics.audiences}`],
        ["Agents can use", String(metrics.agentReadable)],
        ["Loops", String(metrics.loops)],
        ["With proof", String(metrics.withEvidence)],
      ]
    : [];
  return (
    <div className="space-y-5 p-4">
      <div>
        <p className="text-sm text-muted-foreground">{branch ? `Branch by ${branch.createdBy}` : "Production"}</p>
        <h2 className="mt-0.5 text-base font-medium text-foreground">{branch ? branch.name : "What exists today"}</h2>
        {branch?.description && <p className="mt-1.5 max-w-[65ch] text-sm text-muted-foreground">{branch.description}</p>}
      </div>
      <dl className="divide-y divide-border rounded-xl bg-surface ring-1 ring-border">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between px-3 py-2 text-sm">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-mono text-foreground tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {gaps.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-sm text-muted-foreground">Gaps</p>
          <ul className="space-y-1">
            {gaps.slice(0, 8).map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => onSelect([n.id])} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors duration-150 hover:bg-muted">
                  <NodeGlyph node={n} className="text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate text-foreground">{n.label}</span>
                  <span className="shrink-0 text-muted-foreground">{gapOf(n, ws.architecture, ws.evidence)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function NodeInspector({
  node,
  ws,
  signals,
  onChange,
  onSelect,
  onEvidence,
}: {
  node: ArchNode;
  ws: Workspace;
  signals: Signal[];
  onChange: (a: Architecture) => void;
  onSelect: (ids: string[]) => void;
  onEvidence: () => void;
}) {
  const a = ws.architecture;
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<ArchNode>) => onChange({ ...a, nodes: a.nodes.map((n) => (n.id === node.id ? { ...n, ...patch } : n)) });
  const from = a.edges.filter((e) => e.to === node.id).map((e) => a.nodes.find((n) => n.id === e.from)).filter((n): n is ArchNode => Boolean(n));
  const to = a.edges.filter((e) => e.from === node.id).map((e) => a.nodes.find((n) => n.id === e.to)).filter((n): n is ArchNode => Boolean(n));
  const proof = (ws.evidence[node.id] ?? []).map((id) => signals.find((s) => s.id === id)).filter((s): s is Signal => Boolean(s));
  const audiences = a.nodes.filter((n) => n.kind === "audience");
  const gap = gapOf(node, a, ws.evidence);
  const link = (signalId: number, linked: boolean) =>
    api
      .evidence(ws.product, node.id, signalId, linked)
      .then(() => {
        setLinking(false);
        onEvidence();
      })
      .catch((e: Error) => setError(e.message));

  const Hop = ({ n, dir }: { n: ArchNode; dir: "in" | "out" }) => (
    <button type="button" onClick={() => onSelect([n.id])} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors duration-150 hover:bg-muted">
      {dir === "in" ? <ArrowLeft className="size-3.5 text-muted-foreground" /> : <ArrowRight className="size-3.5 text-muted-foreground" />}
      <span className="min-w-0 flex-1 truncate text-foreground">{n.label}</span>
      <StatusMark status={n.status} />
    </button>
  );

  return (
    <div className="space-y-5 p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
          <NodeGlyph node={node} className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground">{kindLine(node)}</p>
          <Blur id="node-label" className="-ml-2 h-8 bg-transparent px-2 text-base font-medium shadow-none ring-0 hover:bg-muted" value={node.label} onSave={(label) => label && set({ label })} />
        </div>
        <Button variant="ghost" size="icon" aria-label="Close" onClick={() => onSelect([])}>
          <X />
        </Button>
      </div>

      <SegmentedControl<NodeStatus> label="Status" size="sm" value={node.status} onValueChange={(status) => set({ status })} options={NODE_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />

      {gap && (
        <p className="flex items-center gap-2 rounded-xl bg-warning/10 px-3 py-2 text-sm text-warning">
          <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" />
          {gap}
        </p>
      )}

      {node.kind === "surface" && (
        <Field label="Type">
          <select className={selectClass} value={node.surface ?? "owned"} onChange={(e) => set({ surface: e.target.value as SurfaceType })}>
            {SURFACE_TYPES.map((t) => (
              <option key={t} value={t}>
                {SURFACE_LABEL[t]}
              </option>
            ))}
          </select>
        </Field>
      )}

      {node.kind !== "audience" && audiences.length > 0 && (
        <Field label="Who it's for">
          <select className={selectClass} value={node.audience ?? ""} onChange={(e) => set({ audience: e.target.value || undefined })}>
            <option value="">Anyone</option>
            {audiences.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
        </Field>
      )}

      <Field label="What they should believe">
        <Blur id="node-perception" multiline value={node.perception ?? ""} placeholder="One sentence they'd say after." onSave={(perception) => set({ perception: perception || undefined })} />
      </Field>

      {(node.kind === "surface" || node.kind === "partner" || node.kind === "competitor") && (
        <Field label="Link">
          <Blur
            id="node-url"
            value={node.url ?? ""}
            placeholder="https://"
            onSave={(url) => {
              if (url && !/^https?:\/\/\S+\.\S+/.test(url)) return setError("Use a full link, like https://example.com.");
              setError(null);
              set({ url: url || undefined });
            }}
          />
        </Field>
      )}
      {node.url && <Preview key={node.url} ws={ws} url={node.url} />}

      {(ws.readings[node.id]?.length ?? 0) > 0 && (
        <div className="space-y-1.5">
          <p className="text-sm text-muted-foreground">Numbers</p>
          <ul className="divide-y divide-border rounded-xl bg-surface ring-1 ring-border">
            {ws.readings[node.id]?.map((r) => (
              <li key={r.label} className="flex items-baseline gap-3 px-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-foreground">{r.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[r.source, r.period, ago(r.at)].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <Trend r={r} className="text-xs" />
                <span className="font-mono text-base font-medium text-foreground tabular-nums">{amount(r.value)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <label className="flex w-full cursor-pointer items-center justify-between rounded-xl bg-surface px-3 py-2.5 text-sm ring-1 ring-border transition-colors duration-150 hover:bg-muted">
        <span className="flex items-center gap-2 text-foreground">
          <Bot className="size-4 text-muted-foreground" /> Agents can use it
        </span>
        <Switch checked={Boolean(node.agentReadable)} onCheckedChange={(on) => set({ agentReadable: on || undefined })} />
      </label>

      {(from.length > 0 || to.length > 0) && (
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">Path</p>
          {from.map((n) => (
            <Hop key={`in-${n.id}`} n={n} dir="in" />
          ))}
          {to.map((n) => (
            <Hop key={`out-${n.id}`} n={n} dir="out" />
          ))}
        </div>
      )}

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">Proof</p>
          <Button size="sm" variant="ghost" className="-mr-2" onClick={() => setLinking((v) => !v)}>
            <Link2 /> {linking ? "Done" : "Link a find"}
          </Button>
        </div>
        {proof.length === 0 && !linking && <p className="text-sm text-muted-foreground">No finds back this yet.</p>}
        <ul className="space-y-1">
          {proof.map((s) => (
            <li key={s.id} className="flex items-center gap-2 rounded-lg bg-surface px-2.5 py-2 text-sm ring-1 ring-border">
              <span className="min-w-0 flex-1 truncate text-foreground">{decode(s.title)}</span>
              <Button variant="ghost" size="icon" className="size-6" aria-label="Unlink" onClick={() => void link(s.id, false)}>
                <X className="size-3.5" />
              </Button>
            </li>
          ))}
        </ul>
        {linking && (
          <ul className="max-h-56 space-y-0.5 overflow-y-auto rounded-xl bg-surface p-1 ring-1 ring-border">
            {signals
              .filter((s) => s.product === ws.product && !proof.includes(s))
              .slice(0, 40)
              .map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => void link(s.id, true)} className="w-full truncate rounded-lg px-2 py-1.5 text-left text-sm text-foreground transition-colors duration-150 hover:bg-muted">
                    {decode(s.title)}
                  </button>
                </li>
              ))}
          </ul>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex items-center justify-between border-t border-border pt-3">
        <Badge variant="outline">{KIND_LABEL[node.kind]}</Badge>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            onChange({ nodes: a.nodes.filter((n) => n.id !== node.id), edges: a.edges.filter((e) => e.from !== node.id && e.to !== node.id) });
            onSelect([]);
          }}
        >
          <Trash2 /> Remove
        </Button>
      </div>
    </div>
  );
}
