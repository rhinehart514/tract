// Every object in one searchable list: map nodes, finds, drafts, claims, branches.
// Picking one opens it where it lives.

import { FileText, GitBranch, Radio, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import type { Offer, State, Workspace } from "@core/types.ts";
import { EmptyState } from "@/components/patterns/EmptyState";
import { Input } from "@/components/ui/input";
import { kindLine, NodeGlyph, StatusMark } from "@/lib/arch";
import { decode } from "@/lib/visual";
import { cn } from "@/lib/utils";

type Kind = "map" | "find" | "draft" | "claim" | "branch";
export type IndexTarget = { kind: "node"; id: string } | { kind: "find"; id: number } | { kind: "draft"; id: number } | { kind: "claim" } | { kind: "branch"; name: string };
type Row = { key: string; kind: Kind; title: string; meta: string; icon: React.ReactNode; target: IndexTarget };

const KINDS: { value: Kind | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "map", label: "Map" },
  { value: "find", label: "Finds" },
  { value: "draft", label: "Drafts" },
  { value: "claim", label: "Claims" },
  { value: "branch", label: "Branches" },
];

export function IndexView({ ws, state, offer, onOpen }: { ws: Workspace; state: State; offer: Offer | undefined; onOpen: (t: IndexTarget) => void }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind | "all">("all");
  const rows = useMemo<Row[]>(() => {
    const p = ws.product;
    return [
      ...ws.architecture.nodes.map((n): Row => ({ key: `n-${n.id}`, kind: "map", title: n.label, meta: kindLine(n), icon: <NodeGlyph node={n} />, target: { kind: "node", id: n.id } })),
      ...state.signals.filter((s) => s.product === p).map((s): Row => ({ key: `s-${s.id}`, kind: "find", title: decode(s.title), meta: s.status === "open" ? s.sourceName : s.status, icon: <Radio className="size-3.5" />, target: { kind: "find", id: s.id } })),
      ...state.frames.filter((f) => f.product === p && f.status !== "archived").map((f): Row => ({ key: `f-${f.id}`, kind: "draft", title: f.subject || f.title || f.body.slice(0, 80) || "Untitled", meta: `${f.channel} · ${f.status}`, icon: <FileText className="size-3.5" />, target: { kind: "draft", id: f.id } })),
      ...(offer?.claims ?? []).map((c): Row => ({ key: `c-${c.id}`, kind: "claim", title: c.text, meta: c.status === "verified" ? "backed" : c.status === "stale" ? "changed" : c.status, icon: <ShieldCheck className="size-3.5" />, target: { kind: "claim" } })),
      ...ws.branches.map((b): Row => ({ key: `b-${b.name}`, kind: "branch", title: b.name, meta: `by ${b.createdBy}`, icon: <GitBranch className="size-3.5" />, target: { kind: "branch", name: b.name } })),
    ];
  }, [ws, state, offer]);

  const needle = q.trim().toLowerCase();
  const shown = rows.filter((r) => (kind === "all" || r.kind === kind) && (!needle || `${r.title} ${r.meta}`.toLowerCase().includes(needle)));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-5xl px-4 py-6 md:px-6">
        <Input id="index-search" autoFocus placeholder="Search everything" value={q} onChange={(e) => setQ(e.target.value)} className="h-11 text-base" />
        <div className="mt-3 flex flex-wrap gap-1.5">
          {KINDS.map((k) => (
            <button
              key={k.value}
              type="button"
              aria-pressed={kind === k.value}
              onClick={() => setKind(k.value)}
              className={cn("h-8 rounded-full px-3 text-sm transition-colors duration-150", kind === k.value ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
            >
              {k.label}
              <span className="ml-1.5 font-mono tabular-nums opacity-60">{k.value === "all" ? rows.length : rows.filter((r) => r.kind === k.value).length}</span>
            </button>
          ))}
        </div>
        {shown.length === 0 ? (
          <EmptyState title={needle ? `Nothing matches “${q}”.` : "Nothing here yet."} />
        ) : (
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {shown.slice(0, 300).map((r) => (
              <li key={r.key}>
                <button type="button" onClick={() => onOpen(r.target)} className="flex w-full items-center gap-3 px-2 py-2.5 text-left text-sm transition-colors duration-150 hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">{r.icon}</span>
                  <span className="min-w-0 flex-1 truncate text-foreground">{r.title}</span>
                  <span className="hidden shrink-0 text-muted-foreground sm:inline">{r.meta}</span>
                  {r.kind === "map" && <StatusMark status={ws.architecture.nodes.find((n) => `n-${n.id}` === r.key)?.status ?? "idea"} />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
