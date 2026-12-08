// The box you ask Claude in, wherever you ask: the Claude tab, a card's panel, a card's sheet on a
// phone. Type @ to name a card or a section; what you name joins what the ask is about. While Claude
// works, ↵ queues the next ask and ⌘↵ stops the run and sends this one instead.

import { ArrowUp, LayoutGrid, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Something @ can name: a card, or a whole section.
export interface Mentionable {
  id: string;
  label: string;
  // Its area's dot class, when it has one.
  dot?: string | null;
  section?: boolean;
}

// An @ and what follows it, spaces too (card names have them), while it still names something.
const AT = /(^|\s)@([^@\n]{0,40})$/;

export function Composer({
  id,
  value,
  onChange,
  onSend,
  placeholder,
  scope,
  onClearScope,
  candidates,
  busy,
  label = "Ask Claude",
}: {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  // `named`: the ids picked with @ that are still in the words. `stop`: end the run in flight first.
  onSend: (text: string, named: string[], stop: boolean) => void;
  placeholder: string;
  // What the ask is about already (the selection), shown as a chip; none is the whole board.
  scope: Mentionable[];
  onClearScope?: () => void;
  candidates: Mentionable[];
  busy: boolean;
  label?: string;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [named, setNamed] = useState<Mentionable[]>([]);
  const [query, setQuery] = useState<string | null>(null);
  const [pick, setPick] = useState(0);
  const q = query?.toLowerCase() ?? "";
  const matches = query === null ? [] : candidates.filter((c) => c.label.toLowerCase().includes(q)).sort((a, b) => Number(b.label.toLowerCase().startsWith(q)) - Number(a.label.toLowerCase().startsWith(q)) || Number(Boolean(b.section)) - Number(Boolean(a.section))).slice(0, 6);

  const look = (text: string, caret: number) => {
    const m = AT.exec(text.slice(0, caret));
    setQuery(m ? (m[2] ?? "") : null);
    setPick(0);
  };
  const choose = (c: Mentionable) => {
    const el = box.current;
    const caret = el?.selectionStart ?? value.length;
    const before = value.slice(0, caret).replace(AT, (_, lead: string) => `${lead}@${c.label} `);
    onChange(before + value.slice(caret));
    setNamed((n) => (n.some((x) => x.id === c.id) ? n : [...n, c]));
    setQuery(null);
    requestAnimationFrame(() => el?.setSelectionRange(before.length, before.length));
  };
  const send = (stop: boolean) => {
    const t = value.trim();
    if (!t) return;
    onSend(t, named.filter((n) => t.includes(`@${n.label}`)).map((n) => n.id), stop);
    setNamed([]);
    setQuery(null);
  };
  const first = scope[0];

  return (
    <form
      className="p-3 pt-2"
      onSubmit={(e) => {
        e.preventDefault();
        send(false);
      }}
    >
      <div className="relative rounded-[16px] bg-background shadow-card ring-1 ring-border transition-shadow focus-within:ring-selection/60">
        {matches.length > 0 && (
          <ul role="listbox" aria-label="Name a card" className="absolute inset-x-1.5 bottom-full z-popover mb-1.5 overflow-hidden rounded-tile bg-background p-1 shadow-float ring-1 ring-border">
            {matches.map((c, i) => (
              <li key={c.id} role="option" aria-selected={i === pick}>
                <button type="button" onMouseDown={(e) => (e.preventDefault(), choose(c))} onMouseEnter={() => setPick(i)} className={cn("flex w-full items-center gap-2 rounded-item px-2 py-1.5 text-left text-[13px] outline-none", i === pick && "bg-muted")}>
                  {c.section ? <LayoutGrid className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" /> : <span className={cn("size-1.5 shrink-0 rounded-full", c.dot ?? "bg-border")} aria-hidden="true" />}
                  <span className="min-w-0 flex-1 truncate">{c.label}</span>
                  {c.section && <span className="text-[11px] text-muted-foreground">Section</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={box}
          id={id}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            look(e.target.value, e.target.selectionStart);
          }}
          onKeyDown={(e) => {
            if (matches.length) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setPick((p) => (p + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                const c = matches[pick];
                if (c) choose(c);
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setQuery(null);
                return;
              }
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(busy && (e.metaKey || e.ctrlKey));
            }
          }}
          rows={1}
          placeholder={placeholder}
          aria-label={label}
          className="field-sizing-content block max-h-40 min-h-[48px] w-full resize-none bg-transparent px-3.5 pt-3 text-[13px] leading-snug text-foreground outline-none placeholder:text-muted-foreground"
        />
        <div className="flex items-center gap-2 px-2 pt-1 pb-2">
          {first ? (
            <span className="flex h-6 max-w-[60%] min-w-0 items-center gap-1.5 rounded-full bg-selection/10 pr-1 pl-2 text-[11px] text-foreground">
              {first.dot && <span className={cn("size-1.5 shrink-0 rounded-full", first.dot)} aria-hidden="true" />}
              <span className="truncate">{first.label}</span>
              {scope.length > 1 && <span className="shrink-0 text-muted-foreground">+{scope.length - 1}</span>}
              {onClearScope && (
                <button type="button" aria-label="Ask about the whole board" onClick={onClearScope} className="grid size-4 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
                  <X className="size-2.5" />
                </button>
              )}
            </span>
          ) : (
            <span className="flex h-6 items-center gap-1.5 rounded-full px-2 text-[11px] text-muted-foreground ring-1 ring-border">
              <LayoutGrid className="size-3" aria-hidden="true" />
              Whole board
            </span>
          )}
          <span className="ml-auto truncate text-[11px] text-muted-foreground">{busy ? "↵ queues · ⌘↵ stops and sends" : value.trim() ? "↵ to send" : "@ names a card"}</span>
          <Button type="submit" size="icon" disabled={!value.trim()} className="size-7 shrink-0 rounded-full" aria-label="Send">
            <ArrowUp />
          </Button>
        </div>
      </div>
    </form>
  );
}
