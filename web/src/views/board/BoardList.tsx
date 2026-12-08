// The board as one list, to get through it: what Claude raised first, then your comments, then the
// cards by kind (values, facts, copy, numbers). The same cards as the Map; a row opens its card.
import type { ArchNode } from "@core/types.ts";
import { cn } from "@/lib/utils";

type Row = { node: ArchNode; section: string };

export function BoardList({
  nodes,
  nameOf,
  sectionOf,
  selected,
  think,
  onOpen,
  onAct,
  onDismiss,
}: {
  nodes: ArchNode[];
  // A card's name as the board shows it (a lens card's words come from what it points at).
  nameOf: (n: ArchNode) => string;
  // The frame a card sits in, by name ("" outside every frame).
  sectionOf: (n: ArchNode) => string;
  selected: string[];
  think: boolean;
  onOpen: (id: string) => void;
  onAct: (n: ArchNode) => void;
  onDismiss: (n: ArchNode) => void;
}) {
  const labelOf = (id: string) => {
    const n = nodes.find((x) => x.id === id);
    return n ? nameOf(n) : id;
  };
  const comments = nodes.filter((n) => n.kind === "note" && n.by === "claude");
  const rows = (pick: (n: ArchNode) => boolean): Row[] => nodes.filter(pick).map((node) => ({ node, section: sectionOf(node) }));
  const notes = rows((n) => n.kind === "note" && n.by !== "claude");
  const values = rows((n) => n.kind === "named");
  const facts = rows((n) => n.kind === "fact");
  const copy = rows((n) => n.kind === "copy");
  const numbers = rows((n) => n.kind === "number");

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
                <span className="min-w-0 flex-1 truncate text-foreground">{nameOf(n)}</span>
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
        {comments.length > 0 && (
          <section aria-label="Claude raised" className="space-y-2">
            <h3 className="px-3 text-xs font-medium text-muted-foreground">Claude raised</h3>
            {comments.map((n) => (
              <div key={n.id} className="rounded-[14px_14px_14px_4px] bg-background px-3.5 py-3 shadow-card ring-1 ring-claude/30">
                <button type="button" onClick={() => onOpen(n.on ?? n.id)} className="block w-full text-left text-[13px] leading-snug text-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection">
                  <span className="font-medium text-claude">Claude</span> · {n.label}
                  {n.on && <span className="text-muted-foreground"> · on {labelOf(n.on)}</span>}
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
          </section>
        )}
        {group("Comments", notes, "bg-(--note) ring-1 ring-black/5")}
        {group("Values", values)}
        {group("Facts", facts)}
        {group("Copy", copy)}
        {!think && group("Numbers", numbers)}
        {!nodes.length && <p className="px-3 text-sm text-muted-foreground">Nothing here yet. Place a value, a fact or copy on the Map, or ask Claude to think with you.</p>}
      </div>
    </div>
  );
}
