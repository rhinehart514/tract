// ⌘K: find any card, copy, GTM, fact or command. Type to filter (the matched letters are
// marked), arrows move, Enter runs, ⌘Enter asks Claude about the card under the cursor, Esc closes.

import { Dialog } from "@base-ui/react/dialog";
import { CornerDownLeft, FileText, Hash, LayoutGrid, Search, Variable } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type PaletteItem = {
  id: string;
  group: "Cards" | "Copy" | "GTMs" | "Facts" | "Commands";
  label: string;
  meta?: string;
  keys?: string;
  // A card's area, as its dot; else the group's icon.
  dot?: string;
  run: () => void;
  // ⌘Enter on this row: ask Claude about it.
  ask?: () => void;
};

const GROUPS: PaletteItem["group"][] = ["Cards", "Copy", "GTMs", "Facts", "Commands"];
const ICON = { Cards: Hash, Copy: FileText, GTMs: LayoutGrid, Facts: Variable, Commands: Hash };

// Where the query sits in the label, ignoring case; -1 when it doesn't.
const at = (label: string, q: string) => (q ? label.toLowerCase().indexOf(q.toLowerCase()) : 0);

function Marked({ text, q }: { text: string; q: string }) {
  const i = at(text, q);
  if (!q || i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-[3px] bg-warning/20 px-px font-semibold text-foreground">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

function Row({ item: i, q, on }: { item: PaletteItem; q: string; on: boolean }) {
  const Icon = ICON[i.group];
  return (
    <>
      {i.dot ? <span className={cn("size-2 shrink-0 rounded-full", i.dot)} aria-hidden="true" /> : <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
      <span className="min-w-0 flex-1 truncate">
        <Marked text={i.label} q={q} />
      </span>
      {i.meta && <span className="max-w-[40%] shrink-0 truncate text-[11.5px] text-muted-foreground">{i.meta}</span>}
      {i.keys && <kbd className="shrink-0 font-mono text-[11px] text-muted-foreground">{i.keys}</kbd>}
      {on && <CornerDownLeft className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />}
    </>
  );
}

export function CommandPalette({ open, onOpenChange, items }: { open: boolean; onOpenChange: (open: boolean) => void; items: PaletteItem[] }) {
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const t = q.trim();
  // Grouped in a fixed order, the best match (earliest in the label) first within each group.
  const shown = useMemo(() => {
    const hits = items.filter((i) => at(i.label, t) >= 0 || (t && i.meta?.toLowerCase().includes(t.toLowerCase())));
    return GROUPS.flatMap((g) =>
      hits
        .filter((i) => i.group === g)
        .sort((a, b) => Math.max(0, at(a.label, t)) - Math.max(0, at(b.label, t)))
        .slice(0, g === "Commands" ? 8 : 6),
    );
  }, [items, t]);
  const current = shown[Math.min(cursor, shown.length - 1)];
  const close = () => {
    onOpenChange(false);
    setQ("");
    setCursor(0);
  };
  const run = (i: PaletteItem | undefined, ask = false) => {
    if (!i) return;
    // Let go of the search box first: while the palette fades out it would still count as typing.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    close();
    (ask && i.ask ? i.ask : i.run)();
  };
  const move = (d: number) => {
    if (!shown.length) return;
    const next = (Math.min(cursor, shown.length - 1) + d + shown.length) % shown.length;
    setCursor(next);
    list.current?.querySelector(`[data-row="${next}"]`)?.scrollIntoView({ block: "nearest" });
  };
  const onKey = (e: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) move(step);
    else if (e.key === "Enter") run(current, e.metaKey || e.ctrlKey);
    else return;
    e.preventDefault();
  };
  return (
    <Dialog.Root open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-overlay bg-foreground/10 backdrop-blur-[2px] transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup data-palette aria-label="Find anything" className="fixed top-[12vh] left-1/2 z-popover flex w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 flex-col overflow-hidden rounded-[18px] bg-background shadow-float ring-1 ring-border outline-none transition duration-150 ease-out data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0">
          <div className="flex h-14 items-center gap-3 border-b border-border px-4">
            <Search className="size-4.5 text-muted-foreground" aria-hidden="true" />
            <input
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setCursor(0);
              }}
              onKeyDown={onKey}
              placeholder="Find a card, copy, a GTM, a fact, or a command"
              role="combobox"
              aria-expanded="true"
              aria-controls="palette-list"
              aria-activedescendant={current ? `palette-${current.id}` : undefined}
              className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
            />
            <kbd className="rounded-[5px] px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground ring-1 ring-border">esc</kbd>
          </div>
          <div ref={list} id="palette-list" role="listbox" aria-label="Results" className="h-[min(380px,60vh)] overflow-y-auto p-2">
            {shown.length === 0 && <p className="px-3 py-6 text-sm text-muted-foreground">Nothing matches “{q}”.</p>}
            {GROUPS.map((g) => {
              const rows = shown.flatMap((i, idx) => (i.group === g ? [{ i, idx }] : []));
              if (!rows.length) return null;
              return (
                <div key={g} role="group" aria-label={g}>
                  <p className="px-3 pt-2.5 pb-1 text-[11px] font-medium text-muted-foreground">{g}</p>
                  {rows.map(({ i, idx }) => (
                    <div key={i.id} id={`palette-${i.id}`} data-row={idx} role="option" aria-selected={idx === cursor} onMouseMove={() => idx !== cursor && setCursor(idx)} onClick={() => run(i)} className={cn("flex h-9 cursor-default items-center gap-2.5 rounded-[10px] px-3 text-[13px] text-foreground", idx === cursor && "bg-muted")}>
                      <Row item={i} q={t} on={idx === cursor} />
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          <div className="flex h-10 items-center gap-4 border-t border-border px-4 text-xs text-muted-foreground">
            <span>↑↓ move · ↵ open · ⌘↵ ask Claude</span>
            <span className="ml-auto">{shown.length} results</span>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
