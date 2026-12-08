// The board as one list, to get through it: what waits on you and the checks first (the Inbox lives
// here, not in a popover), then what Claude raised (openings, then conflicts,
// then the rest), then your notes, then ideas, then what's being built and what's live. The same
// cards as the Map; a row opens its card.
import type { ReactNode } from "react";
import type { ArchEdge, ArchNode } from "@core/types.ts";
import { cn } from "@/lib/utils";

type Row = { node: ArchNode; section: string };

const labelOf = (nodes: ArchNode[], id: string) => nodes.find((n) => n.id === id)?.label ?? id;

export function BoardList({
  nodes,
  edges,
  sectionOf,
  selected,
  think,
  top,
  onOpen,
  onAct,
  onDismiss,
}: {
  nodes: ArchNode[];
  edges: ArchEdge[];
  sectionOf: (n: ArchNode) => string;
  selected: string[];
  think: boolean;
  // What waits on you and the checks: the List is the Inbox, so they lead it.
  top?: ReactNode;
  onOpen: (id: string) => void;
  onAct: (n: ArchNode) => void;
  onDismiss: (n: ArchNode) => void;
}) {
  const touches = (n: ArchNode, kind: string) => edges.some((e) => e.label === kind && (e.from === n.on || e.to === n.on || e.from === n.id || e.to === n.id));
  const rank = (n: ArchNode) => (touches(n, "opening") ? 0 : touches(n, "conflicts") ? 1 : 2);
  const comments = nodes.filter((n) => n.kind === "note" && n.by === "claude").sort((a, b) => rank(a) - rank(b));
  const conflicts = edges.filter((e) => e.label === "conflicts");
  const rows = (pick: (n: ArchNode) => boolean): Row[] => nodes.filter((n) => n.by !== "claude" || n.kind !== "note").filter(pick).map((node) => ({ node, section: sectionOf(node) }));
  const notes = rows((n) => n.kind === "note");
  const ideas = rows((n) => n.kind !== "note" && n.status === "idea");
  const building = rows((n) => n.kind !== "note" && n.status === "building");
  const live = rows((n) => n.kind !== "note" && n.status === "live");

  const group = (title: string, items: Row[], tone?: string) =>
    items.length > 0 && (
      <section aria-label={title} className="space-y-1">
        <h3 className="px-3 text-xs font-medium text-muted-foreground">
          {title} <span className="tabular-nums">{items.length}</span>
        </h3>
        <ul className="space-y-px">
          {items.map(({ node: n, section }) => (
            <li key={n.id}>
              <button type="button" onClick={() => onOpen(n.id)} aria-pressed={selected.includes(n.id)} className={cn("flex w-full items-center gap-3 rounded-item px-3 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection", selected.includes(n.id) && "bg-muted")}>
                <span className={cn("size-2 shrink-0 rounded-[3px]", tone ?? "bg-muted-foreground/30")} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-foreground">{n.label}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{section}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <div className="canvas-fill h-full overflow-y-auto">
      <div className="mx-auto max-w-[720px] space-y-6 px-4 pt-6 pb-24">
        {top && (
          <section aria-label="To look at" className="overflow-hidden rounded-panel bg-background shadow-card ring-1 ring-border">
            {top}
          </section>
        )}
        {(comments.length > 0 || conflicts.length > 0) && (
          <section aria-label="Claude raised" className="space-y-2">
            <h3 className="px-3 text-xs font-medium text-muted-foreground">Claude raised</h3>
            {comments.map((n) => (
              <div key={n.id} className="rounded-[14px_14px_14px_4px] bg-background px-3.5 py-3 shadow-card ring-1 ring-claude/30">
                <button type="button" onClick={() => onOpen(n.on ?? n.id)} className="block w-full text-left text-[13px] leading-snug text-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection">
                  <span className={cn("font-medium", rank(n) === 0 ? "text-success" : rank(n) === 1 ? "text-destructive" : "text-claude")}>{rank(n) === 0 ? "Opening" : rank(n) === 1 ? "Conflict" : "Claude"}</span> · {n.label}
                  {n.on && <span className="text-muted-foreground"> · on {labelOf(nodes, n.on)}</span>}
                </button>
                <span className="mt-2 flex gap-1.5">
                  {n.act && (
                    <button type="button" onClick={() => onAct(n)} className="rounded-md bg-foreground px-2 py-1 text-[12px] font-medium text-background hover:bg-foreground/85">
                      {n.act}
                    </button>
                  )}
                  <button type="button" onClick={() => onDismiss(n)} className="rounded-md px-2 py-1 text-[12px] text-muted-foreground ring-1 ring-border hover:text-foreground">
                    {n.act ? "Not now" : "Clear"}
                  </button>
                </span>
              </div>
            ))}
            {conflicts.map((e) => (
              <button key={`${e.from}>${e.to}`} type="button" onClick={() => onOpen(e.from)} className="flex w-full items-center gap-2 rounded-item px-3 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection">
                <span className="h-0.5 w-4 shrink-0 rounded bg-destructive" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">
                  {labelOf(nodes, e.from)} <span className="text-muted-foreground">and</span> {labelOf(nodes, e.to)}
                </span>
                <span className="shrink-0 text-xs text-destructive">{e.says ?? "disagree"}</span>
              </button>
            ))}
          </section>
        )}
        {group("Notes", notes, "bg-(--note) ring-1 ring-black/5")}
        {group("Ideas", ideas, "ring-1 ring-dashed ring-muted-foreground/50")}
        {!think && group("Being built", building, "bg-warning")}
        {!think && group("Live", live, "bg-success")}
        {!notes.length && !ideas.length && !comments.length && (think || (!building.length && !live.length)) && <p className="px-3 text-sm text-muted-foreground">Nothing here yet. Press N on the Map to leave a note, or ask Claude to think with you.</p>}
      </div>
    </div>
  );
}
