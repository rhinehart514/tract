// ⌘K: find any card, piece of copy, GTM, fact or command, and see it before you jump. After the command
// palette with a preview pane on 21st.dev. Type to filter (the matched letters are marked),
// arrows move, Enter runs, ⌘Enter asks Claude about the card under the cursor, Esc closes.

import { Dialog } from "@base-ui/react/dialog";
import { CornerDownLeft, FileText, Hash, MessageCircle, PenLine, Search, Variable } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { stillThere, useOpener } from "@/lib/focus";
import { cn } from "@/lib/utils";

export type PaletteItem = {
  id: string;
  group: "Cards" | "Copy" | "GTMs" | "Facts" | "Commands";
  label: string;
  meta?: string;
  // More words it answers to, never shown: a card's line and kind ("price" finds a pay step).
  terms?: string;
  keys?: string;
  dot?: string;
  icon?: "card" | "copy" | "gtm" | "fact" | "command" | "ask";
  preview?: ReactNode;
  run: () => void;
  // ⌘Enter on this row: ask Claude about it.
  ask?: () => void;
};

const GROUPS: PaletteItem["group"][] = ["Cards", "Copy", "GTMs", "Facts", "Commands"];

// Where the query sits in the label, ignoring case; -1 when it doesn't.
const at = (label: string, q: string) => (q ? label.toLowerCase().indexOf(q.toLowerCase()) : 0);

function Marked({ text, q }: { text: string; q: string }) {
  const i = at(text, q);
  if (!q || i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-[3px] bg-warning/20 px-px font-semibold text-foreground">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

function RowIcon({ item }: { item: PaletteItem }) {
  if (item.dot) return <span className={cn("size-2 shrink-0 rounded-full", item.dot)} aria-hidden="true" />;
  const cls = "size-3.5 shrink-0 text-muted-foreground";
  if (item.icon === "gtm") return <FileText className={cls} aria-hidden="true" />;
  if (item.icon === "copy") return <PenLine className={cls} aria-hidden="true" />;
  if (item.icon === "fact") return <Variable className={cls} aria-hidden="true" />;
  if (item.icon === "ask") return <MessageCircle className={cls} aria-hidden="true" />;
  return <Hash className={cls} aria-hidden="true" />;
}

export function CommandPalette({ open, onOpenChange, items: given, commands = [], hide = [] }: { open: boolean; onOpenChange: (open: boolean) => void; items: PaletteItem[]; commands?: { id: string; label: string; keys?: string; run: () => void }[]; hide?: string[] }) {
  const items = useMemo(() => [...given, ...commands.filter((c) => !hide.includes(c.id)).map((c): PaletteItem => ({ id: `cmd-${c.id}`, group: "Commands", label: c.label, keys: c.keys, icon: "command", run: c.run }))], [given, commands, hide]);
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  // Esc puts focus back where it was; a row that ran moves it where it goes itself.
  const opener = useOpener(open);
  const ran = useRef(false);
  const shown = useMemo(() => {
    const query = q.trim().toLowerCase();
    // Every word typed has to be somewhere in the row: its name, its meta, or the words it answers to.
    const words = query.split(/\s+/).filter(Boolean);
    const said = (i: PaletteItem) => `${i.label} ${i.meta ?? ""} ${i.terms ?? ""}`.toLowerCase();
    const hits = items.filter((i) => at(i.label, query) >= 0 || words.every((w) => said(i).includes(w)));
    // Where it matched: in the name first (the earlier the better), then anywhere else.
    const rank = (i: PaletteItem) => {
      const n = at(i.label, query);
      return n >= 0 ? n : 1000;
    };
    // Grouped in a fixed order, the best match first within each group.
    return GROUPS.flatMap((g) =>
      hits
        .filter((i) => i.group === g)
        .sort((a, b) => rank(a) - rank(b))
        .slice(0, g === "Commands" ? 8 : 6),
    );
  }, [items, q]);
  const current = shown[Math.min(cursor, shown.length - 1)];
  const close = () => {
    onOpenChange(false);
    setQ("");
    setCursor(0);
  };
  const run = (i: PaletteItem | undefined, ask = false) => {
    if (!i) return;
    // Let go of the search box first: while the palette fades out it would still count as typing.
    (document.activeElement as HTMLElement | null)?.blur();
    ran.current = true;
    close();
    (ask && i.ask ? i.ask : i.run)();
    // A command that doesn't take focus somewhere itself (one that only shows a toast) leaves it
    // where ⌘K was opened from, not on the page.
    const from = opener.current;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (document.activeElement === document.body) stillThere(from)?.focus();
    }));
  };
  const move = (d: number) => {
    if (!shown.length) return;
    const next = (Math.min(cursor, shown.length - 1) + d + shown.length) % shown.length;
    setCursor(next);
    list.current?.querySelector(`[data-row="${next}"]`)?.scrollIntoView({ block: "nearest" });
  };
  return (
    <Dialog.Root open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-overlay bg-foreground/10" />
        <Dialog.Popup
          data-palette
          finalFocus={() => {
            const back = ran.current ? false : (stillThere(opener.current) ?? true);
            ran.current = false;
            return back;
          }}
          aria-label="Find anything"
          className="fixed inset-x-0 top-[12vh] z-popover mx-auto flex w-[min(800px,calc(100vw-2rem))] flex-col overflow-hidden rounded-panel bg-background shadow-float ring-1 ring-border outline-hidden"
        >
          <div className="flex h-14 items-center gap-3 border-b border-border px-4">
            <Search className="size-4.5 text-muted-foreground" aria-hidden="true" />
            <input
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setCursor(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  move(1);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  move(-1);
                } else if (e.key === "Tab") {
                  // The search box keeps focus, like the arrows: Tab walks the results instead of
                  // leaving through Base UI's guard onto the page.
                  e.preventDefault();
                  move(e.shiftKey ? -1 : 1);
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  run(current, e.metaKey || e.ctrlKey);
                }
              }}
              placeholder="Find a card, copy, a GTM, a fact, or a command"
              role="combobox"
              aria-expanded="true"
              aria-controls="palette-list"
              aria-activedescendant={current ? `palette-${current.id}` : undefined}
              className="h-full min-w-0 flex-1 bg-transparent text-lede text-foreground outline-hidden placeholder:text-muted-foreground"
            />
            <kbd className="rounded-item px-1.5 py-0.5 font-mono text-xs text-muted-foreground ring-1 ring-border">esc</kbd>
          </div>
          <div className="flex h-[min(360px,60vh)]">
            <div ref={list} id="palette-list" role="listbox" aria-label="Results" tabIndex={-1} className="w-[54%] shrink-0 overflow-y-auto overscroll-contain border-r border-border p-2">
              {shown.length === 0 && <p className="px-3 py-6 text-sm text-muted-foreground">Nothing matches “{q}”.</p>}
              {GROUPS.map((g) => {
                const rows = shown.map((i, idx) => ({ i, idx })).filter((x) => x.i.group === g);
                if (!rows.length) return null;
                return (
                  <div key={g} role="group" aria-label={g}>
                    <p className="px-3 pt-2.5 pb-1 text-xs font-medium text-muted-foreground">{g}</p>
                    {rows.map(({ i, idx }) => (
                      <div
                        key={i.id}
                        id={`palette-${i.id}`}
                        data-row={idx}
                        role="option"
                        aria-selected={idx === cursor}
                        onMouseMove={() => idx !== cursor && setCursor(idx)}
                        onClick={() => run(i)}
                        className={cn("flex min-h-9 cursor-default items-center gap-2.5 rounded-item px-3 py-1.5 text-sm text-foreground", idx === cursor && "bg-muted")}
                      >
                        <RowIcon item={i} />
                        <span className="min-w-0 flex-1 truncate">
                          <Marked text={i.label} q={q.trim()} />
                        </span>
                        {i.meta && <span className="max-w-[40%] shrink-0 text-right text-xs text-pretty text-muted-foreground tabular-nums">{i.meta}</span>}
                        {i.keys && <kbd className="shrink-0 font-mono text-xs text-muted-foreground">{i.keys}</kbd>}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
            <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-3 bg-surface p-6">{current?.preview ?? <p className="text-sm text-muted-foreground">{current?.label}</p>}</div>
          </div>
          <div className="flex h-10 items-center gap-4 border-t border-border px-4 text-xs text-muted-foreground">
            <span>↑↓ move</span>
            <span className="flex items-center gap-1">
              <CornerDownLeft className="size-3" aria-hidden="true" /> open
            </span>
            <span>⌘↵ ask Claude</span>
            <span className="ml-auto tabular-nums">{shown.length} results</span>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
