// The one input. It says where it is and what's picked, and what's typed into it becomes a short list
// of what that could mean: work for an agent, or something done at once. Arrows and Enter; Command
// Enter always hands it to an agent; "/" lists everything.

import { X } from "lucide-react";
import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import type { Address } from "@protocol/types.ts";
import type { Shows } from "@core/workspace.ts";
import { Say } from "@/components/patterns/Say";
import { Button } from "@/components/ui/button";
import { find, nameOf, type Hit } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { KINDS, labelOf, read, VERBS, type Choice, type Command, type VerbId } from "./intent";
import type { Here } from "./here";
import type { Act } from "./useActs";

export interface BarHandle {
  focus: () => void;
  write: (text: string) => void;
}
export interface Armed {
  verb: VerbId;
  to?: Shows;
}
export interface Chip {
  id: string;
  says: string;
  off?: (() => void) | undefined;
}
// What's chosen from the list, ready to be done.
export type Done = Exclude<Choice, { is: "go" }> | { is: "go"; words: string; to: Address } | { is: "reuse"; words: string; business: Address };

interface Row {
  key: string;
  says: string;
  meta?: string | undefined;
  // What will happen, read before it's pressed.
  then?: string | undefined;
  go: () => void;
}

const useHits = (words: string, space: string): Hit[] => {
  const [got, setGot] = useState<{ words: string; hits: Hit[] }>({ words: "", hits: [] });
  useEffect(() => {
    if (!words) return;
    const stop = new AbortController();
    const t = window.setTimeout(() => void find(words, space, stop.signal, (hits) => setGot({ words, hits })).catch(() => undefined), 140);
    return () => {
      window.clearTimeout(t);
      stop.abort();
    };
  }, [words, space]);
  return got.words === words ? got.hits : [];
};

export function Bar({ ref, space, chips, armed, onDisarm, acts, commands, businesses, picked, here, first, busy, onDo, onEscape, children }: {
  ref: Ref<BarHandle>;
  space: string;
  chips: Chip[];
  armed: Armed | null;
  onDisarm: () => void;
  acts: Act[];
  commands: Command[];
  businesses: { at: Address; name: string }[];
  picked: number;
  here?: Here;
  // A workspace not made yet: what's typed names it.
  first: boolean;
  busy: boolean;
  onDo: (d: Done) => void;
  onEscape: () => void;
  // What came of the last one, or a plan to read, above the input.
  children?: ReactNode;
}) {
  const [text, setText] = useState("");
  const [on, setOn] = useState(false);
  const [shut, setShut] = useState(false);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  useImperativeHandle(ref, () => ({
    focus: () => {
      setShut(false);
      input.current?.focus();
    },
    write: (t) => {
      setText(t);
      setShut(false);
      input.current?.focus();
    },
  }));
  const words = text.trim();
  const choices = useMemo<Choice[]>(() => {
    if (armed) return [];
    if (first) return words ? [{ is: "workspace", name: words.charAt(0).toUpperCase() + words.slice(1, 80), goal: words.length > 80 ? words : "" }] : [];
    return read(text, { picked, acts, commands, ...(here ? { here } : {}) });
  }, [armed, first, words, text, picked, acts, commands, here]);
  // Looking a name up is only worth it for something short enough to be one.
  const lookFor = choices.find((c) => c.is === "go")?.words ?? "";
  const hits = useHits(lookFor, space);

  const done = (d: Done) => {
    setText("");
    setShut(true);
    setAt(0);
    onDo(d);
  };
  const thenOf = (c: Choice): string | undefined => {
    const a = (i: string) => acts.find((x) => x.id === i)?.then;
    if (c.is === "agent") return a("direct");
    if (c.is === "verb") return c.words ? a(c.verb === "compare" || c.verb === "fork" || c.verb === "simulate" || c.verb === "transform" ? "direct" : c.verb) : VERBS[c.verb].then;
    if (c.is === "act") return a(c.id);
    if (c.is === "bring") return a("bring-in");
    if (c.is === "open") return a("import");
    return undefined;
  };
  const rowOf = (c: Choice, i: number): Row => ({
    key: `${c.is}${i}`,
    says: labelOf(c),
    meta: c.is === "agent" ? (words.length > 40 ? undefined : `“${words}”`) : c.is === "verb" && c.words ? `“${c.words}”` : c.is === "add" ? undefined : c.is === "preview" || c.is === "bring" || (c.is === "open" && "url" in c) ? c.url : undefined,
    then: thenOf(c),
    go: () => done(c as Done),
  });

  // Armed with a verb: the words are its words, and the rows are what it still has to be told.
  const rows: Row[] = [];
  if (armed?.verb === "reuse")
    for (const b of businesses) rows.push({ key: b.at, says: b.name, meta: "Use it there", go: () => done({ is: "reuse", words, business: b.at }) });
  else if (armed?.verb === "transform" && !armed.to)
    for (const k of KINDS.filter((x) => x.shows !== "run")) rows.push({ key: k.shows, says: k.label, then: k.shows === "made" ? "An agent builds it" : undefined, go: () => done({ is: "verb", verb: "transform", to: k.shows, words }) });
  else if (armed) rows.push({ key: armed.verb, says: VERBS[armed.verb].label, meta: words ? `“${words}”` : undefined, then: acts.find((a) => a.id === armed.verb)?.then ?? VERBS[armed.verb].then, go: () => done({ is: "verb", verb: armed.verb, words, ...(armed.to ? { to: armed.to } : {}) }) });
  else {
    choices.forEach((c, i) => {
      if (c.is !== "go") return void rows.push(rowOf(c, i));
      for (const h of hits.slice(0, 6)) rows.push({ key: h.thing.at, says: h.thing.name, meta: [h.label, nameOf(h.thing.at.split("/")[0] ?? "")].filter((m) => m !== h.thing.name).join(" · "), go: () => done({ is: "go", words: c.words, to: h.thing.at }) });
    });
  }
  const open = on && !shut && rows.length > 0;
  // Nobody is using it: it gets out of the way of what's under it.
  const small = !on && !words && !armed && !chips.some((c) => c.off);
  const i = Math.min(at, rows.length - 1);

  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (words && !first) done(armed ? { is: "verb", verb: armed.verb, words, ...(armed.to ? { to: armed.to } : {}) } : { is: "agent", words });
      else rows[i]?.go();
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!open) setShut(false);
      else rows[i]?.go();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!rows.length) return;
      e.preventDefault();
      setShut(false);
      setAt((i + (e.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (open && (words || armed)) {
        setShut(true);
        onDisarm();
      } else {
        input.current?.blur();
        onEscape();
      }
    } else if (e.key === "Backspace" && !text) {
      if (armed) onDisarm();
      else chips.findLast((c) => c.off)?.off?.();
    }
  };

  // Verbs armed from a key or a menu show their row at once.
  const armedKey = armed ? `${armed.verb} ${armed.to ?? ""}` : "";
  const [was, setWas] = useState(armedKey);
  if (was !== armedKey) {
    setWas(armedKey);
    setShut(false);
    setAt(0);
  }

  return (
    <div
      ref={root}
      id="box"
      className="pointer-events-auto relative mx-auto w-full max-w-2xl"
      onFocus={() => setOn(true)}
      onBlur={(e) => {
        if (!root.current?.contains(e.relatedTarget)) setOn(false);
      }}
    >
      {/* One thing above the input at a time: what's being typed, or what came of the last. */}
      <div className={cn(open && "hidden")}>{children}</div>
      {open && (
        <ul id={`${id}l`} role="listbox" aria-label="What that could mean" className="absolute inset-x-0 bottom-full z-popover mb-2 max-h-[min(24rem,50dvh)] overflow-y-auto overscroll-contain rounded-tile bg-background p-1 shadow-float ring-1 ring-border">
          {rows.map((r, j) => (
            <li key={r.key} id={`${id}${j}`} role="option" aria-selected={j === i} onPointerMove={() => j !== i && setAt(j)} onPointerDown={(e) => e.preventDefault()} onClick={r.go} className={cn("cursor-default rounded-item px-3 py-2 text-sm pointer-coarse:min-h-11 pointer-coarse:py-3", j === i && "bg-muted")}>
              <span className="flex items-baseline gap-3">
                <span className="min-w-0 flex-1 truncate text-foreground">{r.says}</span>
                {r.meta && <span className="max-w-1/2 shrink-0 truncate text-xs text-foreground/70">{r.meta}</span>}
              </span>
              {j === i && r.then && <span className="block text-xs text-foreground/70">{r.then}</span>}
            </li>
          ))}
        </ul>
      )}
      <form
        aria-label="Find or ask"
        onSubmit={(e) => {
          e.preventDefault();
          rows[i]?.go();
        }}
        className={cn("mx-auto rounded-panel bg-background shadow-float ring-1 ring-border focus-within:ring-ring/50", small ? "max-w-sm px-4 py-1" : "p-2 pl-4")}
      >
        <ul aria-label="What you're asking about" className={cn(small && "sr-only", !small && "flex flex-wrap items-center gap-1.5 pt-0.5 pb-1")}>
          {chips.map((c) => (
            <li key={c.id} className={cn("flex max-w-full items-center gap-0.5 rounded-full text-xs", c.off ? "bg-muted pl-2.5 text-foreground" : "text-muted-foreground")}>
              <span className="max-w-56 truncate">{c.says}</span>
              {c.off && (
                <button type="button" aria-label={`Leave out ${c.says}`} onClick={() => { c.off?.(); input.current?.focus(); }} className="grid size-6 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:size-11">
                  <X className="size-3" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
        <div className="flex items-end gap-2">
          <textarea
            ref={input}
            rows={1}
            value={text}
            role="combobox"
            aria-expanded={open}
            aria-controls={open ? `${id}l` : undefined}
            aria-activedescendant={open ? `${id}${i}` : undefined}
            aria-autocomplete="list"
            aria-label={first ? "What's it for?" : "Ask, find or do"}
            placeholder={first ? "What's it for?" : armed?.verb === "reuse" ? "Which business?" : armed ? "Add anything, or press Enter" : "Ask, find or do"}
            onChange={(e) => {
              setText(e.target.value);
              setShut(false);
              setAt(0);
            }}
            onKeyDown={keys}
            className="field-sizing-content max-h-40 min-h-8 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground pointer-coarse:min-h-11 pointer-coarse:py-3 pointer-coarse:text-base"
          />
          {(words || armed) && (
            <Button type="submit" size="sm" disabled={busy || !rows.length} className="pointer-coarse:min-h-11">
              {busy ? "Sending…" : "Go"}
            </Button>
          )}
        </div>
      </form>
      <Say>{open ? `${rows.length} ${rows.length === 1 ? "choice" : "choices"}. ${rows[i]?.says ?? ""}` : ""}</Say>
    </div>
  );
}
