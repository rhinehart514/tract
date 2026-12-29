// Options side by side: a column each, a row for each thing that matters. It fills itself from what
// the things already say, and is edited like a sheet: walk with the arrows, type, Tab or Enter. On a
// narrow screen one option sits beside the row names and a swipe brings the next.

import { Check, ExternalLink, GripVertical, Plus } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as Press, type ReactNode } from "react";
import type { Row } from "@core/workspace.ts";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { Shape } from "@/now/Tone";
import { pickKey, type SurfaceProps } from "../types";
import { allSame, bestIn, idFrom, moved, numberIn, shown, tableOf, typed, type Col } from "./compareData";

// `typing` is a cell opened by a letter, which the next letter mustn't replace.
type Editing = { kind: "cell"; col: string; row: string; draft: string; typing?: boolean } | { kind: "row" | "col"; id: string | null; draft: string };
const HOST = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").split("/")[0] ?? u;
const ICON = "grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-9";

export function Compare(p: SurfaceProps) {
  const root = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [on, setOn] = useState<[number, number]>([0, 0]);
  const [differ, setDiffer] = useState(false);
  const [dragging, setDragging] = useState<{ kind: "row" | "col"; id: string; over: string } | null>(null);
  const t = tableOf(p.surface, p.things);
  const narrow = p.width < 520;
  const head = narrow ? Math.round(Math.min(150, p.width * 0.36)) : 168;
  const col = narrow ? Math.floor((p.width - head) / Math.max(1, Math.min(t.cols.length, Math.floor((p.width - head) / 104)))) : Math.max(168, Math.min(280, Math.floor((p.width - head - 44) / Math.max(1, t.cols.length))));
  const same = t.cols.length > 1 ? t.rows.filter((r) => allSame(t, r)) : [];
  const rows = differ ? t.rows.filter((r) => !same.includes(r)) : t.rows;
  const blanks = rows.flatMap((r) => t.cols.filter((c) => !t.cell(c, r.id)).map((c) => ({ r, c })));

  const colPick = (c: Col) => (c.thing ? { at: c.thing.at, name: c.name } : { at: p.at, part: `option:${c.id}`, name: c.name });
  const rowPick = (r: Row) => ({ at: p.at, part: `row:${r.id}`, name: r.name });
  const colOn = (c: Col) => p.picked.has(pickKey(colPick(c)));
  const rowOn = (r: Row) => p.picked.has(pickKey(rowPick(r)));
  const chosen = (c: Col) => p.surface.pick === c.id || (!!c.at && p.surface.pick === c.at);

  // The cell the keyboard goes to once it's drawn.
  const [want, setWant] = useState<{ r: number; c: number } | null>(null);
  const focus = (i: number, j: number) => {
    const r = Math.max(0, Math.min(rows.length - 1, i));
    const c = Math.max(0, Math.min(t.cols.length - 1, j));
    setOn([r, c]);
    setWant({ r, c });
  };
  useEffect(() => {
    if (!want) return;
    const el = root.current?.querySelector<HTMLElement>(`[data-cell="${want.r}:${want.c}"]`);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [want]);
  const fill = (what: string) => void p.ask("compare", p.at, { how: `${what} Say where each answer came from; leave a cell empty rather than guess.`.slice(0, 1800) });

  // ---- writing

  // Surface rows as they're drawn, so renaming or moving one never shuffles the rest.
  const allRows = (): Row[] => t.rows.map((r) => ({ ...r }));
  // Options as they're drawn, each with an id a surface may keep.
  const allCols = () => {
    const ids: string[] = (p.surface.options ?? []).map((o) => o.id);
    return t.cols.map((c) => {
      const kept = p.surface.options?.find((o) => o.id === c.id);
      if (kept) return kept;
      const id = idFrom(c.id, ids);
      ids.push(id);
      return { id, name: c.name.slice(0, 80) || id, ...(c.at ? { at: c.at } : {}), ...(c.url ? { url: c.url } : {}) };
    });
  };
  // A new order replaces the surface, so Command Z puts the old one back exactly.
  const put = (patch: { rows?: Row[]; options?: ReturnType<typeof allCols> }) => {
    const surface = { ...p.surface, ...patch };
    delete surface.long;
    p.arrange([{ put: surface }]);
  };
  const move = (kind: "row" | "col", from: string, to: string) => {
    if (from === to) return;
    if (kind === "row") {
      const list = allRows();
      put({ rows: moved(list, list.findIndex((r) => r.id === from), list.findIndex((r) => r.id === to)) });
    } else {
      const i = t.cols.findIndex((c) => c.id === from);
      const j = t.cols.findIndex((c) => c.id === to);
      put({ options: moved(allCols(), i, j) });
    }
  };

  const commit = (e: Editing) => {
    setEditing(null);
    const text = e.draft.trim();
    if (e.kind === "cell") {
      const c = t.cols.find((x) => x.id === e.col);
      const r = t.rows.find((x) => x.id === e.row);
      if (!c || !r) return;
      const was = t.cell(c, r.id);
      if (text === (was ? String(was.value) : "")) return;
      // Cleared, it goes back to what the thing says.
      const keys = [`${c.id}.${r.id}`, ...(c.at && c.at !== c.id ? [`${c.at}.${r.id}`] : [])];
      const value = typed(text);
      p.change({ cells: Object.fromEntries(keys.map((k, i) => [k, !text || i ? null : { value, why: null, url: null }])) });
    } else if (e.kind === "row") {
      if (!text) return;
      if (e.id === null) p.change({ rows: [...allRows(), { id: idFrom(text, t.rows.map((r) => r.id)), name: text.slice(0, 80) }] });
      else if (t.rows.find((r) => r.id === e.id)?.name !== text) p.change({ rows: allRows().map((r) => (r.id === e.id ? { ...r, name: text.slice(0, 80) } : r)) });
    } else {
      if (!text) return;
      if (e.id === null) p.change({ options: [...allCols(), { id: idFrom(text, allCols().map((o) => o.id)), name: text.slice(0, 80) }] });
      else {
        const i = t.cols.findIndex((c) => c.id === e.id);
        if (i < 0 || t.cols[i]?.name === text) return;
        p.change({ options: allCols().map((o, j) => (j === i ? { ...o, name: text.slice(0, 80) } : o)) });
      }
    }
  };

  const field = (e: Editing, label: string, then: (key: string, shift: boolean) => void) => (
    <input
      autoFocus
      aria-label={label}
      value={e.draft}
      maxLength={e.kind === "cell" ? 300 : 80}
      onChange={(x) => setEditing({ ...e, draft: x.target.value })}
      onFocus={(x) => {
        if (!(e.kind === "cell" && e.typing)) x.currentTarget.select();
      }}
      onBlur={() => commit(e)}
      onKeyDown={(x) => {
        if (!x.metaKey && !x.ctrlKey) x.stopPropagation();
        if (x.key !== "Enter" && x.key !== "Tab" && x.key !== "Escape") return;
        x.preventDefault();
        x.stopPropagation();
        if (x.key === "Escape") setEditing(null);
        else commit(e);
        then(x.key, x.shiftKey);
      }}
      className="w-full min-w-0 rounded-sm bg-background text-sm text-foreground outline-2 outline-offset-2 outline-selection"
    />
  );

  const cellKeys = (e: KeyboardEvent, i: number, j: number, c: Col, r: Row) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target !== e.currentTarget) return;
    const ways: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const way = ways[e.key];
    const was = t.cell(c, r.id);
    if (way) focus(i + way[0], j + way[1]);
    else if (e.key === "Enter") setEditing({ kind: "cell", col: c.id, row: r.id, draft: was ? String(was.value) : "" });
    else if (e.key === "Backspace" || e.key === "Delete") {
      if (was?.own) commit({ kind: "cell", col: c.id, row: r.id, draft: "" });
    } else if (e.key.length === 1 && e.key !== " " && e.key !== "/") setEditing({ kind: "cell", col: c.id, row: r.id, draft: e.key, typing: true });
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  // Dragged by its grip, onto another of its kind.
  const grab = (e: Press<HTMLElement>, kind: "row" | "col", id: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const under = (x: PointerEvent) => document.elementFromPoint(x.clientX, x.clientY)?.closest<HTMLElement>(`[data-${kind}]`)?.dataset[kind];
    let over = id;
    const moving = (x: PointerEvent) => {
      over = under(x) ?? over;
      setDragging({ kind, id, over });
    };
    const up = (x: PointerEvent) => {
      window.removeEventListener("pointermove", moving);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setDragging(null);
      if (x.type === "pointerup") move(kind, id, under(x) ?? over);
    };
    window.addEventListener("pointermove", moving);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  const grip = (kind: "row" | "col", id: string, name: string, i: number, ids: string[]) => (
    <button
      type="button"
      aria-label={`Move ${name}: drag, or Alt and arrows`}
      onPointerDown={(e) => grab(e, kind, id)}
      onKeyDown={(e) => {
        const step = kind === "row" ? { ArrowUp: -1, ArrowDown: 1 }[e.key] : { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!step || !e.altKey) return;
        e.preventDefault();
        e.stopPropagation();
        const to = ids[i + step];
        if (to) move(kind, id, to);
      }}
      className={cn(ICON, "absolute top-1/2 left-0 h-7 w-3 -translate-y-1/2 cursor-grab touch-none rounded-sm opacity-0 group-hover/head:opacity-100 pointer-coarse:w-6 pointer-coarse:opacity-40")}
    >
      <GripVertical className="size-3.5" aria-hidden="true" />
    </button>
  );
  const over = (kind: "row" | "col", id: string) => dragging?.kind === kind && dragging.over === id && dragging.id !== id;

  const adding = (kind: "row" | "col", label: string): ReactNode =>
    editing && editing.kind === kind && editing.id === null ? (
      field(editing, label, () => undefined)
    ) : (
      <button type="button" aria-label={label} onClick={() => setEditing({ kind, id: null, draft: "" })} className="flex min-h-8 items-center gap-1 rounded-item text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11">
        <Plus className="size-3.5" aria-hidden="true" />
        {kind === "row" ? "Row" : ""}
      </button>
    );

  if (!t.cols.length)
    return (
      <div className="flex flex-col items-center justify-center gap-2 px-6 text-center text-sm text-muted-foreground" style={{ width: p.width, height: p.height }}>
        <p>Pick things and press C, or add an option.</p>
        <div className="w-48">
          {editing?.kind === "col" ? (
            field(editing, "Add an option", () => undefined)
          ) : (
            <button type="button" onClick={() => setEditing({ kind: "col", id: null, draft: "" })} className="min-h-8 rounded-full px-3 text-xs text-foreground ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11">
              Add an option
            </button>
          )}
        </div>
      </div>
    );

  const [ci, cj] = [Math.min(on[0], Math.max(0, rows.length - 1)), Math.min(on[1], t.cols.length - 1)];
  const sticky = "sticky left-0 border-r border-b border-border bg-background";
  return (
    <div ref={root} data-scroll className={cn("overflow-auto overscroll-x-contain", narrow && "snap-x snap-mandatory")} style={{ width: p.width, height: p.height, scrollPaddingLeft: head }}>
      <table role="grid" aria-label={p.surface.name} className="table-fixed border-separate border-spacing-0 text-sm" style={{ width: head + col * t.cols.length + 44 }}>
        <thead>
          <tr>
            <td className={cn(sticky, "top-0 z-bar px-3 align-bottom")} style={{ width: head }}>
              <div className="flex flex-col items-start gap-0.5 py-1.5">
                {same.length > 0 && (
                  <button type="button" aria-pressed={differ} onClick={() => setDiffer(!differ)} className={cn("min-h-6 rounded-full text-xs outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-9", differ ? "bg-muted px-2 text-foreground" : "text-muted-foreground hover:text-foreground")}>
                    Differences only
                  </button>
                )}
                {blanks.length > 0 && t.cols.length > 1 && (
                  <button type="button" onClick={() => fill(`Fill the empty cells: ${[...new Set(blanks.map((b) => b.r.name))].join(", ")}.`)} className="min-h-6 rounded-full text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-9">
                    Fill {blanks.length} blank{blanks.length === 1 ? "" : "s"}
                  </button>
                )}
              </div>
            </td>
            {t.cols.map((c, j) => (
              <th key={c.id} scope="col" data-col={c.id} className={cn("group/head sticky top-0 z-raised border-b border-border bg-background px-3 py-2 text-left align-bottom font-normal", narrow ? "snap-start" : "pointer-coarse:pl-7", colOn(c) && "bg-[color-mix(in_oklch,var(--selection)_8%,var(--background))]", over("col", c.id) && "bg-muted", dragging?.id === c.id && "opacity-50")} style={{ width: col }}>
                <div className={cn("flex min-w-0 gap-1", narrow ? "flex-col items-start" : "items-center")}>
                  {!narrow && grip("col", c.id, c.name, j, t.cols.map((x) => x.id))}
                  {editing?.kind === "col" && editing.id === c.id ? (
                    field(editing, "Name of the option", () => undefined)
                  ) : (
                    <button
                      type="button"
                      aria-pressed={colOn(c)}
                      aria-label={`${c.name}${chosen(c) ? ", chosen" : ""}`}
                      onClick={(e) => (colOn(c) && !e.shiftKey ? (c.thing ? p.onOpen(colPick(c)) : setEditing({ kind: "col", id: c.id, draft: c.name })) : p.onPick(colPick(c), e.shiftKey || e.metaKey))}
                      onDoubleClick={() => setEditing({ kind: "col", id: c.id, draft: c.name })}
                      onKeyDown={(e) => {
                        if (e.key !== "F2") return;
                        e.preventDefault();
                        setEditing({ kind: "col", id: c.id, draft: c.name });
                      }}
                      className="flex min-h-6 min-w-0 flex-1 items-center gap-1.5 rounded-item text-left font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-9"
                    >
                      {c.thing?.state && <Shape tone={c.thing.state.tone} className="size-2.5" />}
                      <span className="line-clamp-3 min-w-0 wrap-break-word">{c.name}</span>
                    </button>
                  )}
                  <Tooltip label={chosen(c) ? "Chosen" : "Choose this one"}>
                    <button type="button" aria-pressed={chosen(c)} aria-label={`Choose ${c.name}`} onClick={() => p.change({ pick: chosen(c) ? null : c.id })} className={cn(ICON, chosen(c) ? "bg-foreground text-background hover:text-background" : "absolute top-1 right-1 bg-background opacity-0 group-hover/head:opacity-100 pointer-coarse:static pointer-coarse:opacity-60")}>
                      <Check className="size-3.5" aria-hidden="true" />
                    </button>
                  </Tooltip>
                </div>
                {c.url && (
                  <a href={c.url} target="_blank" rel="noreferrer noopener" className="block truncate text-xs text-muted-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-selection">{HOST(c.url)}</a>
                )}
              </th>
            ))}
            <td className="sticky top-0 border-b border-border bg-background px-2 align-middle" style={{ width: 44 }}>
              {editing?.kind === "col" && editing.id === null ? <div className="absolute top-1/2 right-2 w-44 -translate-y-1/2">{adding("col", "Add an option")}</div> : adding("col", "Add an option")}
            </td>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const best = bestIn(t, r);
            return (
              <tr key={r.id} className={cn(dragging?.id === r.id && "opacity-50")}>
                <th scope="row" data-row={r.id} className={cn(sticky, "group/head z-raised px-3 py-2 text-left align-top text-xs font-normal text-muted-foreground pointer-coarse:pl-7", rowOn(r) && "bg-[color-mix(in_oklch,var(--selection)_8%,var(--background))]", over("row", r.id) && "bg-muted")}>
                  <div className="flex items-start gap-1">
                    {grip("row", r.id, r.name, i, rows.map((x) => x.id))}
                    {editing?.kind === "row" && editing.id === r.id ? (
                      field(editing, "Name of the row", () => undefined)
                    ) : (
                      <button
                        type="button"
                        aria-pressed={rowOn(r)}
                        onClick={(e) => (rowOn(r) && !e.shiftKey ? setEditing({ kind: "row", id: r.id, draft: r.name }) : p.onPick(rowPick(r), e.shiftKey || e.metaKey))}
                        onDoubleClick={() => setEditing({ kind: "row", id: r.id, draft: r.name })}
                        className="min-h-6 min-w-0 flex-1 rounded-item text-left wrap-anywhere outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection"
                      >
                        {r.name}
                      </button>
                    )}
                  </div>
                </th>
                {t.cols.map((c, j) => {
                  const x = t.cell(c, r.id);
                  const here = editing?.kind === "cell" && editing.col === c.id && editing.row === r.id;
                  const top = best.has(c.id);
                  const source = x?.url || x?.why;
                  return (
                    <td
                      key={c.id}
                      data-cell={`${i}:${j}`}
                      data-col={c.id}
                      role="gridcell"
                      tabIndex={i === ci && j === cj ? 0 : -1}
                      {...(i === ci && j === cj ? { "data-first": true } : {})}
                      aria-label={`${c.name}, ${r.name}: ${x ? shown(x, r.unit) : "blank"}${top ? ", best" : ""}${x?.why ? `. ${x.why}` : ""}`}
                      onFocus={() => setOn([i, j])}
                      onClick={(e) => {
                        if (here || (e.target instanceof Element && e.target.closest("a,button"))) return;
                        setEditing({ kind: "cell", col: c.id, row: r.id, draft: x ? String(x.value) : "" });
                      }}
                      onKeyDown={(e) => cellKeys(e, i, j, c, r)}
                      className={cn("group/cell relative cursor-text border-b border-border px-3 py-2 align-top wrap-anywhere text-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection focus-visible:ring-inset", colOn(c) || rowOn(r) ? "bg-selection/8" : "hover:bg-muted/40")}
                    >
                      {here ? (
                        field(editing, `${c.name}, ${r.name}`, (key, shift) => (key === "Enter" ? focus(i + (shift ? -1 : 1), j) : key === "Tab" ? focus(i, j + (shift ? -1 : 1)) : focus(i, j)))
                      ) : x ? (
                        <>
                          <span className={cn("leading-5", numberIn(x.value) !== null && "tabular-nums", top && "font-semibold")}>
                            {shown(x, r.unit)}
                            {top && <span aria-hidden="true" className="ml-1.5 inline-block size-1.5 rounded-full bg-foreground align-middle" />}
                          </span>
                          {source && (
                            <span className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground opacity-0 group-focus-within/cell:opacity-100 group-hover/cell:opacity-100 pointer-coarse:opacity-100">
                              {x.url ? (
                                <a href={x.url} target="_blank" rel="noreferrer noopener" className="inline-flex min-w-0 items-center gap-1 rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-selection">
                                  <span className="truncate">{HOST(x.url)}</span>
                                  <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                                  {x.why && <span className="sr-only">{x.why}</span>}
                                </a>
                              ) : (
                                <span className="truncate">{x.why}</span>
                              )}
                            </span>
                          )}
                        </>
                      ) : (
                        <button type="button" tabIndex={i === ci && j === cj ? 0 : -1} onClick={() => fill(`Fill one cell: “${r.name}” for “${c.name}” (cell ${c.id}.${r.id}).`)} className="min-h-5 rounded-full text-xs text-muted-foreground opacity-0 outline-none group-focus-within/cell:opacity-100 group-hover/cell:opacity-100 focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:opacity-70">
                          Fill<span className="sr-only"> {r.name} for {c.name}</span>
                        </button>
                      )}
                    </td>
                  );
                })}
                <td className="border-b border-border" />
              </tr>
            );
          })}
          <tr>
            <td className="sticky left-0 z-raised bg-background px-3 py-1">{t.rows.length < 60 && adding("row", "Add a row")}</td>
            <td colSpan={t.cols.length + 1} className="px-3 text-xs text-muted-foreground">
              {!t.rows.length && "Add what matters, or ask below."}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
