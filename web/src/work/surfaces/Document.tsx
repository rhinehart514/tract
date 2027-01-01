// Words, edited where they're read: click a block, type, and it's kept when you leave it (and while
// you pause). The text is Markdown that people and agents both change, so what's saved is the one
// block that was touched, put into whatever the text says by then.
//
// Built by hand, not on an editor package: Milkdown and its like own one whole document, so an agent's
// change arriving while somebody types means replacing their editor's state or running a shared-editing
// server. A textarea over one block needs neither, and adds almost nothing to the page.

import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { Thing } from "@protocol/types.ts";
import { cn } from "@/lib/utils";
import { Shape } from "@/now/Tone";
import { pickKey, type SurfaceProps } from "../types";
import { asking, blocksOf, caretIn, itemParts, nextMarker, patchText, spansOf, tableRows, ticked, type Block, type Edit, type Span } from "./documentBlocks";

const LOOKS = {
  h1: "text-2xl font-medium tracking-tight",
  h2: "pt-2 text-base font-semibold",
  h3: "pt-1 text-sm font-semibold",
  code: "font-mono text-xs leading-5",
  body: "text-sm leading-6",
};
const lookOf = (b: { kind: Block["kind"]; src: string }): string => {
  if (b.kind === "code") return LOOKS.code;
  if (b.kind !== "heading") return LOOKS.body;
  const n = /^\s*(#+)/.exec(b.src)?.[1]?.length ?? 1;
  return n === 1 ? LOOKS.h1 : n === 2 ? LOOKS.h2 : LOOKS.h3;
};

type Writing = Edit & { draft: string; caret: number; n: number };
// A name for each time somebody starts writing, so each is one thing to undo.
let session = 0;

export function Document(p: SurfaceProps) {
  const text = p.surface.text ?? "";
  const [writing, setWriting] = useState<Writing | null>(null);
  const [choice, setChoice] = useState(0);
  const [hidden, setHidden] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const latest = useRef(text);
  const open = useRef<Writing | null>(null);
  const timer = useRef(0);
  const change = useRef(p.change);
  useEffect(() => {
    latest.current = text;
    change.current = p.change;
    open.current = writing;
  });

  // Puts what's typed into the latest text. Returns the edit as it now stands.
  const save = (w: Writing): Writing => {
    clearTimeout(timer.current);
    if (w.draft.trim() === w.base.trim()) return w;
    const next = patchText(latest.current, { base: w.base, mine: w.draft, line: w.line, after: w.after });
    if (next.text !== latest.current) {
      latest.current = next.text;
      change.current({ text: next.text }, { key: `words:${w.n}` });
    }
    return { ...w, base: w.draft, line: next.line };
  };
  const leaving = useRef(save);
  useEffect(() => {
    leaving.current = save;
  });
  // Whatever's half typed is kept if the surface goes away under it.
  useEffect(
    () => () => {
      if (open.current) leaving.current(open.current);
    },
    [],
  );

  const set = (w: Writing | null) => {
    open.current = w;
    setWriting(w);
  };
  const type = (draft: string, caret: number) => {
    const w = open.current;
    if (!w) return;
    set({ ...w, draft, caret });
    setChoice(0);
    setHidden(false);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      // Not while a thing is being looked for: the half-typed "[[" isn't words.
      const now = open.current;
      if (now && !asking(now.draft, now.caret)) set(save(now));
    }, 900);
  };
  const close = () => {
    const w = open.current;
    if (!w) return;
    save(w);
    set(null);
  };
  const begin = (w: Omit<Writing, "n" | "draft" | "caret" | "base" | "mine"> & { base: string; draft?: string; caret?: number }) => {
    const draft = w.draft ?? w.base;
    set({ ...w, mine: "", draft, caret: w.caret ?? draft.length, n: ++session });
    setHidden(false);
  };

  const blocks = blocksOf(text);
  const editBlock = (i: number, caret?: number) => {
    const w = open.current;
    // Saving the one being left can move this one: find it again by its words.
    const target = blocks[i];
    if (w) save(w);
    if (!target) return set(null);
    const fresh = blocksOf(latest.current);
    const b = fresh.filter((x) => x.src === target.src).sort((a, c) => Math.abs(a.from - target.from) - Math.abs(c.from - target.from))[0];
    if (!b) return set(null);
    begin({ base: b.src, line: b.from, after: fresh[fresh.indexOf(b) - 1]?.src ?? null, ...(caret === undefined ? {} : { caret }) });
  };
  // A new block under `w`, or at the end.
  const newAfter = (w: Writing | null, draft: string) => {
    const saved = w ? save(w) : null;
    const lines = latest.current ? latest.current.split("\n").length : 0;
    begin({ base: "", draft, line: saved ? saved.line + saved.base.split("\n").length : lines, after: saved?.base || blocksOf(latest.current).at(-1)?.src || null });
  };

  // ---- the block being written

  const editing = writing ? (writing.base ? blocks.find((b) => b.from === writing.line && b.src === writing.base.replace(/\s+$/, "")) : undefined) : undefined;
  // Where the textarea goes: over its block, or where a new one will be.
  const slot = writing ? (editing ? blocks.indexOf(editing) : blocks.filter((b) => b.from < writing.line).length) : -1;
  const covers = (b: Block) => !!writing?.base && b.from >= writing.line && b.to <= writing.line + writing.base.split("\n").length;

  const ask = writing && !hidden ? asking(writing.draft, writing.caret) : null;
  const offers = ask ? p.things.filter((t) => t.name.toLowerCase().includes(ask.find)).slice(0, 6) : [];
  const insert = (t: Thing) => {
    const w = open.current;
    if (!w || !ask) return;
    const put = `[[${t.at}]] `;
    const draft = w.draft.slice(0, ask.from) + put + w.draft.slice(w.caret);
    type(draft, ask.from + put.length);
    // So its name and state come with the document from now on.
    const at = p.surface.at ?? [];
    if (!at.includes(t.at) && at.length < 100) p.change({ at: [...at, t.at] });
    requestAnimationFrame(() => field.current?.setSelectionRange(ask.from + put.length, ask.from + put.length));
  };

  useEffect(() => {
    const el = field.current;
    if (!el || writing === null) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(writing.caret, writing.caret);
    el.scrollIntoView({ block: "nearest" });
    // Only when a different block is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [writing?.n]);

  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const w = open.current;
    const el = e.currentTarget;
    // Typing here is words, never a key of the workspace's; Command keys still pass.
    if (!e.metaKey && !e.ctrlKey) e.stopPropagation();
    if (!w) return;
    if (offers.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        return setChoice((choice + (e.key === "ArrowDown" ? 1 : offers.length - 1)) % offers.length);
      }
      const t = offers[choice];
      if ((e.key === "Enter" || e.key === "Tab") && t) {
        e.preventDefault();
        return insert(t);
      }
      if (e.key === "Escape") {
        e.preventDefault();
        return setHidden(true);
      }
    }
    const kind = blocksOf(w.draft)[0]?.kind ?? "paragraph";
    const several = kind === "code" || kind === "table" || kind === "quote";
    if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) {
      e.preventDefault();
      e.stopPropagation();
      const line = w.line;
      close();
      requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-line="${line}"]`)?.focus());
    } else if (e.key === "Enter" && !e.shiftKey && !several && el.selectionStart === el.value.length) {
      e.preventDefault();
      if (kind === "item") {
        // Enter on an empty item ends the list.
        if (!itemParts(w.draft).rest.trim()) {
          save({ ...w, draft: "" });
          return newAfter({ ...w, base: "", draft: "" }, "");
        }
        return newAfter(w, nextMarker(w.draft));
      }
      if (w.draft.trim()) newAfter(w, "");
    } else if (e.key === "Backspace" && !w.draft) {
      e.preventDefault();
      save(w);
      set(null);
      if (slot > 0) editBlock(slot - 1);
    } else if (e.key === "ArrowUp" && el.selectionStart === 0 && el.selectionEnd === 0 && slot > 0) {
      e.preventDefault();
      editBlock(slot - 1);
    } else if (e.key === "ArrowDown" && el.selectionStart === el.value.length) {
      const next = editing ? slot + 1 : slot;
      if (!blocks[next]) return;
      e.preventDefault();
      editBlock(next, 0);
    }
  };

  // ---- reading

  const known = new Map(p.things.map((t) => [t.at, t]));
  const draw = (spans: Span[]): ReactNode =>
    spans.map((s, i) => {
      if (s.is === "text") return <Fragment key={i}>{s.text}</Fragment>;
      if (s.is === "code") return <code key={i} className="rounded-sm bg-muted px-1 font-mono text-xs">{s.text}</code>;
      if (s.is === "strong") return <strong key={i} className="font-semibold">{draw(s.inner)}</strong>;
      if (s.is === "em") return <em key={i}>{draw(s.inner)}</em>;
      if (s.is === "gone") return <del key={i} className="text-muted-foreground">{draw(s.inner)}</del>;
      if (s.is === "link")
        return (
          <a key={i} href={s.url} target="_blank" rel="noreferrer noopener" className="rounded-sm underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-selection">
            {draw(s.inner)}
          </a>
        );
      const t = known.get(s.at);
      const name = t?.name ?? s.at.split("/").slice(1).join(" ");
      const picked = p.picked.has(pickKey({ at: s.at }));
      return (
        <button
          key={i}
          type="button"
          data-chip={s.at}
          aria-pressed={picked}
          aria-label={[name, t?.state?.label].filter(Boolean).join(", ")}
          onClick={(e) => (picked && !e.shiftKey ? p.onOpen({ at: s.at, name }) : p.onPick({ at: s.at, name }, e.shiftKey || e.metaKey))}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            e.stopPropagation();
            p.onOpen({ at: s.at, name });
          }}
          className={cn("mx-px inline-flex max-w-full items-center gap-1 rounded-item px-2 align-baseline text-sm ring-1 outline-none focus-visible:ring-2 focus-visible:ring-selection", picked ? "ring-2 ring-selection" : "ring-border")}
        >
          {t?.state && <Shape tone={t.state.tone} className="size-2.5" />}
          <span className="truncate">{name}</span>
          {t?.state && <span className="shrink-0 text-xs text-muted-foreground">{t.state.label}</span>}
        </button>
      );
    });
  const lines = (s: string) => s.split("\n").map((l, i) => <Fragment key={i}>{i > 0 && " "}{draw(spansOf(l))}</Fragment>);

  const body = (b: Block): ReactNode => {
    switch (b.kind) {
      case "heading": {
        const n = /^\s*(#+)/.exec(b.src)?.[1]?.length ?? 1;
        const H = n === 1 ? "h2" : n === 2 ? "h3" : "h4";
        return <H>{draw(spansOf(b.src.replace(/^\s*#+\s*/, "")))}</H>;
      }
      case "item": {
        const item = itemParts(b.src);
        return (
          <div className="flex gap-2" style={{ paddingLeft: item.indent * 20 }}>
            {item.done === null ? (
              <span aria-hidden="true" className="w-4 shrink-0 text-center text-muted-foreground tabular-nums">{item.number ? `${item.number}.` : "•"}</span>
            ) : (
              <input
                type="checkbox"
                checked={item.done}
                aria-label={item.rest || "Item"}
                onChange={() => {
                  close();
                  const next = patchText(latest.current, { base: b.src, mine: ticked(b.src), line: b.from, after: null });
                  latest.current = next.text;
                  p.change({ text: next.text });
                }}
                className="mt-1 size-4 shrink-0 accent-foreground pointer-coarse:size-5"
              />
            )}
            <span className={cn("min-w-0 flex-1", item.done && "text-muted-foreground line-through")}>{lines(item.rest)}</span>
          </div>
        );
      }
      case "quote":
        return <blockquote className="border-l-2 border-border pl-3 text-muted-foreground">{lines(b.src.replace(/^\s*>\s?/gm, ""))}</blockquote>;
      case "code":
        return (
          <pre data-scroll className="overflow-x-auto py-1 font-mono text-xs leading-5">
            <code>{b.src.split("\n").slice(1).filter((l, i, a) => i < a.length - 1 || !/^\s*(```|~~~)/.test(l)).join("\n")}</code>
          </pre>
        );
      case "table": {
        const [head = [], ...rest] = tableRows(b.src);
        return (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>{head.map((c, i) => <th key={i} className="border-b border-border py-1.5 pr-4 text-xs font-medium text-muted-foreground">{draw(spansOf(c))}</th>)}</tr>
              </thead>
              <tbody>
                {rest.map((r, i) => (
                  <tr key={i}>{r.map((c, j) => <td key={j} className="border-b border-border py-1.5 pr-4 align-top tabular-nums">{draw(spansOf(c))}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      case "rule":
        return <hr className="my-2 border-border" />;
      case "paragraph":
        return <p>{lines(b.src)}</p>;
    }
  };

  const clicked = (e: MouseEvent<HTMLDivElement>, i: number, b: Block) => {
    if (e.target instanceof Element && e.target.closest("a,button,input")) return;
    // Words being selected to copy aren't a wish to edit.
    if (window.getSelection()?.toString()) return;
    const hit = window.document.caretPositionFromPoint?.(e.clientX, e.clientY);
    let caret: number | undefined;
    if (hit) {
      const range = window.document.createRange();
      range.selectNodeContents(e.currentTarget);
      range.setEnd(hit.offsetNode, hit.offset);
      caret = caretIn(b.src, e.currentTarget.textContent, range.toString().length);
    }
    editBlock(i, caret);
  };

  const area = writing && (
    <div key="writing" className="relative">
      <textarea
        ref={field}
        aria-label="Markdown"
        value={writing.draft}
        rows={1}
        placeholder={writing.base ? undefined : "Write, or / for a thing"}
        onChange={(e) => type(e.target.value, e.target.selectionStart)}
        onSelect={(e) => {
          const at = e.currentTarget.selectionStart;
          if (at !== writing.caret && at === e.currentTarget.selectionEnd) set({ ...writing, caret: at });
        }}
        onKeyDown={keys}
        onBlur={(e) => {
          if (!e.currentTarget.parentElement?.contains(e.relatedTarget)) close();
        }}
        className={cn("field-sizing-content block w-full resize-none bg-transparent text-foreground outline-none placeholder:text-muted-foreground", lookOf({ kind: blocksOf(writing.draft)[0]?.kind ?? "paragraph", src: writing.draft }), blocksOf(writing.draft)[0]?.kind === "table" && "font-mono text-xs leading-5")}
      />
      {offers.length > 0 && (
        <ul role="listbox" aria-label="Things" className="absolute top-full left-0 z-popover mt-1 w-64 max-w-full rounded-tile bg-background p-1 shadow-float ring-1 ring-border">
          {offers.map((t, i) => (
            <li
              key={t.at}
              role="option"
              aria-selected={i === choice}
              onPointerDown={(e) => {
                e.preventDefault();
                insert(t);
              }}
              onPointerEnter={() => setChoice(i)}
              className={cn("flex cursor-default items-center gap-2 rounded-item px-2.5 py-1.5 text-sm pointer-coarse:min-h-11", i === choice && "bg-muted")}
            >
              {t.state && <Shape tone={t.state.tone} className="size-2.5" />}
              <span className="truncate">{t.name}</span>
              <span className="ml-auto text-xs text-muted-foreground">{t.kind}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  const shown: ReactNode[] = [];
  blocks.forEach((b, i) => {
    if (i === slot && writing) shown.push(area);
    if (covers(b)) return;
    shown.push(
      <div
        key={`${b.from}:${b.src}`}
        data-line={b.from}
        tabIndex={0}
        onClick={(e) => clicked(e, i, b)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            editBlock(i);
          } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            e.stopPropagation();
            const to = e.key === "ArrowDown" ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling;
            if (to instanceof HTMLElement) to.focus();
          }
        }}
        className={cn("-mx-1.5 cursor-text rounded-item px-1.5 wrap-anywhere text-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection", lookOf(b), b.kind !== "item" && "py-0.5")}
      >
        {body(b)}
      </div>,
    );
  });
  if (writing && slot >= blocks.length) shown.push(area);

  return (
    <div ref={list} data-scroll className="overflow-y-auto" style={{ width: p.width, height: p.height }}>
      <div className="mx-auto flex min-h-full max-w-[72ch] flex-col gap-1.5 px-5 pt-2 pb-4">
        {shown}
        <button
          type="button"
          aria-label={blocks.length ? "Write at the end" : "Start writing"}
          // Before the open block's blur, so it's saved and this opens under it.
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            const w = open.current;
            if (w && !w.draft.trim()) return field.current?.focus();
            newAfter(w, "");
          }}
          className="min-h-11 flex-1 cursor-text rounded-item text-left align-top text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection"
        >
          {!blocks.length && !writing && <span className="block self-start">Write here</span>}
        </button>
      </div>
    </div>
  );
}
