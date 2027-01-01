// Many of one thing: rows, cards or a chart. It recomposes for its width, draws only what's in sight
// so thousands stay smooth, and answers to the keyboard: up and down walk, Space picks, Enter opens.

import { ArrowDown, ArrowUp, ChartNoAxesColumn, LayoutGrid, Rows3, Search } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { dayWords, numberWords, valueText } from "@protocol/words.ts";
import type { Thing } from "@protocol/types.ts";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { Shape } from "@/now/Tone";
import { pickKey, type SurfaceProps } from "../types";
import { ListChart } from "./listChart";
import { columnsOf, emptyWords, inSight, matching, sorted, type Column, type Order } from "./listData";

const AS = [
  { as: "rows", label: "Rows", Icon: Rows3 },
  { as: "cards", label: "Cards", Icon: LayoutGrid },
  { as: "chart", label: "Chart", Icon: ChartNoAxesColumn },
] as const;
const CARD = 92;
const said = (t: Thing, c: Column): string => {
  const v = t.values?.find((x) => x.id === c.id);
  return v && v.value !== null ? valueText({ ...v, over: undefined }) : "";
};
const state = (t: Thing) => (t.waits ? { label: "Waiting for your yes", tone: "wait" as const } : t.state);

export function List(p: SurfaceProps) {
  const id = useId();
  const scroll = useRef<HTMLDivElement>(null);
  const [find, setFind] = useState("");
  const [top, setTop] = useState(0);
  const [on, setOn] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  // Kept on the surface when it has a query to keep it in; a fixed set of things sorts just here.
  const [local, setLocal] = useState<Order | undefined>(undefined);
  const look = p.surface.look;
  const order = look?.order ?? local;
  const as = p.surface.as ?? "rows";

  const things = sorted(matching(p.things, find), order);
  const wide = p.width >= 560;
  const narrow = p.width < 420;
  const columns = columnsOf(p.things, order, narrow ? 1 : wide ? 2 : 1);
  const row = narrow ? 52 : 40;
  const across = as === "cards" ? Math.max(1, Math.floor(p.width / 232)) : 1;
  const tall = as === "cards" ? CARD : row;
  const cursor = Math.max(0, things.findIndex((t) => t.at === on));
  const room = p.height - 40 - (as === "rows" && wide ? 28 : 0);

  const sortBy = (by: string) => {
    const next = { by, up: order?.by === by ? !order.up : by === "name" || by === "state" };
    if (look) p.change({ look: { order: next } });
    else setLocal(next);
  };
  const picked = (t: Thing) => p.picked.has(pickKey({ at: t.at }));
  const pick = (t: Thing, more: boolean) => p.onPick({ at: t.at, name: t.name }, more);
  const open = (t: Thing) => p.onOpen({ at: t.at, name: t.name });
  const click = (e: MouseEvent, t: Thing) => {
    const more = e.shiftKey || e.metaKey || e.ctrlKey;
    setOn(t.at);
    // What waits for a yes is read and answered in the inspector; so is a second tap on a picked one.
    if (!more && (t.waits || picked(t))) {
      if (!picked(t)) pick(t, false);
      open(t);
    } else pick(t, more);
  };
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const page = Math.max(1, Math.floor(room / tall) - 1) * across;
    const steps: Record<string, number> = { ArrowDown: across, ArrowUp: -across, ...(across > 1 ? { ArrowRight: 1, ArrowLeft: -1 } : {}), PageDown: page, PageUp: -page, Home: -things.length, End: things.length };
    const step = steps[e.key];
    const t = things[cursor];
    if (step !== undefined) {
      e.preventDefault();
      e.stopPropagation();
      const i = Math.max(0, Math.min(things.length - 1, on === null && step > 0 && step <= across ? 0 : cursor + step));
      const next = things[i];
      if (!next) return;
      setOn(next.at);
      if (e.shiftKey && !picked(next)) pick(next, true);
      const y = Math.floor(i / across) * tall;
      const el = scroll.current;
      if (el && y < el.scrollTop) el.scrollTop = y;
      else if (el && y + tall > el.scrollTop + el.clientHeight) el.scrollTop = y + tall - el.clientHeight;
    } else if (e.key === " " && t) {
      e.preventDefault();
      e.stopPropagation();
      setOn(t.at);
      pick(t, true);
    } else if (e.key === "Enter" && t) {
      e.preventDefault();
      e.stopPropagation();
      setOn(t.at);
      if (!picked(t)) pick(t, false);
      open(t);
    }
  };

  if (!p.things.length)
    return (
      <p className="grid place-items-center px-6 text-center text-sm text-muted-foreground" style={{ width: p.width, height: p.height }}>
        {emptyWords(look?.kind)}
      </p>
    );

  const lines = Math.ceil(things.length / across);
  const { from, to } = inSight(top, room, tall, lines);
  const shown = things.slice(from * across, to * across);
  const value = p.width >= 900 ? "minmax(0,9rem)" : "minmax(0,6rem)";
  // A column nothing fills would only take room from the names.
  const states = p.things.some((t) => state(t));
  const days = wide && p.things.some((t) => t.day);
  const grid = { gridTemplateColumns: `minmax(0,1fr) ${!states || narrow ? "" : p.width >= 720 ? "minmax(0,9rem) " : "minmax(0,7rem) "}${narrow ? "auto" : columns.map(() => value).join(" ")}${days ? " 5rem" : ""}` };
  const sortables = [{ id: "name", label: "Name" }, ...(states ? [{ id: "state", label: "State" }] : []), ...columnsOf(p.things, order, 6), ...(p.things.some((t) => t.day) ? [{ id: "day", label: "Day" }] : [])];
  const head = (c: { id: string; label: string }, end = false) => (
    <button key={c.id} type="button" onClick={() => sortBy(c.id)} aria-label={`Sort by ${c.label}${order?.by === c.id ? (order.up ? ", now lowest first" : ", now highest first") : ""}`} className={cn("flex h-7 min-w-0 items-center gap-1 rounded-item outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection", end && "justify-end", order?.by === c.id && "text-foreground")}>
      <span className="truncate">{c.label}</span>
      {order?.by === c.id && (order.up ? <ArrowUp className="size-3 shrink-0" aria-hidden="true" /> : <ArrowDown className="size-3 shrink-0" aria-hidden="true" />)}
    </button>
  );

  return (
    <div className="flex flex-col" style={{ width: p.width, height: p.height }}>
      <div className="flex h-10 shrink-0 items-center gap-2 px-4">
        <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          type="search"
          value={find}
          aria-label={`Filter ${p.surface.name}`}
          placeholder="Filter"
          onChange={(e) => {
            setFind(e.target.value);
            setTop(0);
            if (scroll.current) scroll.current.scrollTop = 0;
          }}
          onKeyDown={(e) => {
            if (e.metaKey || e.ctrlKey) return;
            if (e.key === "ArrowDown" || e.key === "Enter") {
              e.preventDefault();
              scroll.current?.focus();
              setOn(things[0]?.at ?? null);
            } else if (e.key === "Escape" && find) setFind("");
            else if (e.key === "Escape") return;
            e.stopPropagation();
          }}
          className="h-8 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground pointer-coarse:h-10"
        />
        {(p.total > p.things.length || find) && (
          <span aria-live="polite" className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {numberWords(things.length)} of {numberWords(Math.max(p.total, p.things.length))}
          </span>
        )}
        {as !== "chart" && (!wide || as === "cards") && (
          <Menu>
            <MenuTrigger aria-label="Sort" className="grid size-7 shrink-0 place-items-center rounded-item text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-11">
              {order?.up ? <ArrowUp className="size-3.5" aria-hidden="true" /> : <ArrowDown className="size-3.5" aria-hidden="true" />}
            </MenuTrigger>
            <MenuContent align="end">
              {sortables.map((c) => (
                <MenuItem key={c.id} onClick={() => sortBy(c.id)} className={cn(order?.by === c.id && "font-medium")}>{c.label}</MenuItem>
              ))}
            </MenuContent>
          </Menu>
        )}
        <div role="radiogroup" aria-label="Shown as" className="flex shrink-0">
          {AS.map(({ as: a, label, Icon }) => (
            <Tooltip key={a} label={label}>
              <button type="button" role="radio" aria-checked={as === a} aria-label={label} onClick={() => p.change({ as: a })} className={cn("grid size-7 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-9", as === a ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}>
                <Icon className="size-3.5" aria-hidden="true" />
              </button>
            </Tooltip>
          ))}
        </div>
      </div>
      {as === "rows" && wide && (
        <div className="grid h-7 shrink-0 gap-3 border-b border-border px-4 text-xs text-muted-foreground" style={grid}>
          {head({ id: "name", label: "Name" })}
          {states && head({ id: "state", label: "State" })}
          {columns.map((c) => head(c, true))}
          {days && head({ id: "day", label: "Day" }, true)}
        </div>
      )}
      {!things.length && <p className="px-4 py-6 text-center text-sm text-muted-foreground">Nothing matches.</p>}
      {as === "chart" ? (
        <div data-scroll className="min-h-0 flex-1 overflow-y-auto">
          <ListChart p={p} things={things} by={order?.by} onBy={(by) => (look ? p.change({ look: { order: { by } } }) : setLocal({ by }))} />
        </div>
      ) : (
        <div
          ref={scroll}
          data-scroll
          data-first
          role="listbox"
          aria-multiselectable="true"
          aria-label={p.surface.name}
          aria-activedescendant={focused && things[cursor] ? `${id}-${cursor}` : undefined}
          tabIndex={0}
          onScroll={(e) => setTop(e.currentTarget.scrollTop)}
          onKeyDown={keys}
          onFocus={(e) => setFocused(e.currentTarget.matches(":focus-visible"))}
          onBlur={() => setFocused(false)}
          className="group/list min-h-0 flex-1 overflow-y-auto outline-none"
        >
          <div role="presentation" style={{ height: lines * tall, paddingTop: from * tall }}>
            <div role="presentation" className="grid" style={{ gridTemplateColumns: `repeat(${across}, minmax(0, 1fr))` }}>
              {shown.map((t, k) => {
                const i = from * across + k;
                const s = state(t);
                const common = {
                  id: `${id}-${i}`,
                  role: "option",
                  "aria-selected": picked(t),
                  "aria-setsize": things.length,
                  "aria-posinset": i + 1,
                  onClick: (e: MouseEvent) => click(e, t),
                  onDoubleClick: () => open(t),
                };
                const look = cn("cursor-default select-none", picked(t) ? "bg-selection/8" : "hover:bg-muted/60", focused && i === cursor && "ring-2 ring-selection ring-inset");
                const marked = s && (
                  <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <Shape tone={s.tone} className="size-2.5" />
                    <span className={cn("truncate", t.waits && "font-medium text-foreground")}>{s.label}</span>
                  </span>
                );
                if (as === "cards")
                  return (
                    <div key={t.at} {...common} className={cn("flex min-w-0 flex-col justify-between border-r border-b border-border px-4 py-3", look)} style={{ height: CARD }}>
                      <span className="line-clamp-2 text-sm leading-5 text-foreground">{t.name}</span>
                      <span className="flex min-w-0 items-center justify-between gap-2">
                        {marked ?? <span />}
                        <span className="shrink-0 text-xs text-foreground tabular-nums">{columns[0] && said(t, columns[0])}{columns[0] && said(t, columns[0]) && !columns[0].unit ? ` ${columns[0].label.toLowerCase()}` : ""}</span>
                      </span>
                    </div>
                  );
                if (narrow)
                  return (
                    <div key={t.at} {...common} className={cn("flex items-center gap-3 border-b border-border px-4", look)} style={{ height: row }}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-foreground">{t.name}</span>
                        {marked}
                      </span>
                      {columns[0] && said(t, columns[0]) && <span className="max-w-24 shrink-0 truncate text-xs text-foreground tabular-nums">{said(t, columns[0])}</span>}
                    </div>
                  );
                return (
                  <div key={t.at} {...common} className={cn("grid items-center gap-3 border-b border-border px-4", look)} style={{ ...grid, height: row }}>
                    <span className="truncate text-sm text-foreground">{t.name}</span>
                    {states && (marked ?? <span />)}
                    {columns.map((c) => (
                      <span key={c.id} className="truncate text-right text-xs text-foreground tabular-nums">
                        {!wide && <span className="sr-only">{c.label} </span>}
                        {said(t, c)}
                      </span>
                    ))}
                    {days && <span className="truncate text-right text-xs text-muted-foreground tabular-nums">{t.day ? dayWords(t.day) : ""}</span>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
