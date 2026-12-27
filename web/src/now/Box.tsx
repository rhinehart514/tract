// The one place to type. It knows where you are and what you've picked: words that name a thing go to
// it, anything else is asked of your agent, about that. ⌘K or / from anywhere.

import { ArrowUp, CornerDownLeft } from "lucide-react";
import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { cn } from "@/lib/utils";

export type Choice = { id: string; label: string; meta: string; run: () => void };
export type BoxHandle = { focus: (words?: string) => void };

export function Box({ about, things, asks, note, ref }: { about: string; things: Choice[]; asks: { id: string; label: string; run: (words: string) => Promise<void> }[]; note: string | null; ref: Ref<BoxHandle> }) {
  const [text, setText] = useState("");
  const [on, setOn] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ({
    focus: (words) => {
      if (words !== undefined) setText(words);
      input.current?.focus();
    },
  }));
  const q = text.trim().toLowerCase();
  const found = q.length > 0 && q.length < 40 ? things.filter((t) => q.split(/\s+/).every((w) => `${t.label} ${t.meta}`.toLowerCase().includes(w))).slice(0, 5) : [];
  const ask = (a: (typeof asks)[number]) => () => {
    setBusy(true);
    setError(null);
    a.run(text.trim()).then(
      () => setText(""),
      // What was typed stays in the box: a failure never costs the words.
      (e: Error) => setError(e.message),
    ).finally(() => setBusy(false));
  };
  const rows: { id: string; label: string; meta: string; run: () => void }[] = [
    ...found.map((t) => ({ ...t, run: () => (setText(""), input.current?.blur(), t.run()) })),
    ...(q ? asks.map((a) => ({ id: a.id, label: a.label, meta: "", run: ask(a) })) : []),
  ];
  const at = Math.min(cursor, Math.max(0, rows.length - 1));
  const open = on && rows.length > 0 && !busy;
  return (
    <div className="relative">
      {open && (
        <ul id="box-choices" role="listbox" aria-label="What this could do" className="absolute inset-x-0 bottom-full z-popover mb-2 overflow-hidden rounded-tile bg-background p-1 shadow-float ring-1 ring-border">
          {rows.map((r, i) => (
            <li
              key={r.id}
              id={`box-${i}`}
              role="option"
              aria-selected={i === at}
              onPointerEnter={() => setCursor(i)}
              onPointerDown={(e) => {
                e.preventDefault();
                r.run();
              }}
              className={cn("flex cursor-pointer items-center gap-3 rounded-item px-3 py-2 text-sm", i === at && "bg-muted")}
            >
              <span className="min-w-0 flex-1 truncate text-foreground">{r.label}</span>
              <span className="text-xs text-muted-foreground">{r.meta}</span>
              {i === at && <CornerDownLeft className="size-3.5 text-muted-foreground" aria-hidden="true" />}
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          rows[at]?.run();
        }}
        className="flex items-end gap-2 rounded-panel bg-background p-2 pl-4 shadow-float ring-1 ring-border focus-within:ring-ring/40"
      >
        <textarea
          ref={input}
          rows={1}
          value={text}
          role="combobox"
          aria-expanded={open}
          aria-controls="box-choices"
          aria-activedescendant={open ? `box-${at}` : undefined}
          aria-label={`Ask or find: ${about}`}
          placeholder={`Ask about ${about}, or find anything`}
          onChange={(e) => {
            setText(e.target.value);
            setCursor(0);
          }}
          onFocus={() => setOn(true)}
          onBlur={() => setOn(false)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && open) setCursor(Math.min(at + 1, rows.length - 1));
            else if (e.key === "ArrowUp" && open) setCursor(Math.max(at - 1, 0));
            else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) rows[at]?.run();
            else if (e.key === "Escape") return e.stopPropagation(), input.current?.blur();
            else return;
            e.preventDefault();
          }}
          className="field-sizing-content max-h-40 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
        <button type="submit" aria-label="Send" disabled={!rows.length || busy} className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-25">
          <ArrowUp className="size-4" aria-hidden="true" />
        </button>
      </form>
      {(error ?? note) && (
        <p role="status" className={cn("px-4 pt-2 text-xs", error ? "text-destructive" : "text-muted-foreground")}>
          {error ?? note}
        </p>
      )}
    </div>
  );
}
