// One surface on the canvas: a white card with a quiet head and whatever its kind draws. It's placed
// by hand, not by React's style, so a card following the pointer costs nothing but its own transform.

import { ChevronDown, ChevronUp, Ellipsis, GripVertical, Maximize2, Minimize2 } from "lucide-react";
import { memo, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as Press } from "react";
import type { Brief } from "@core/brief.ts";
import type { Surface } from "@core/workspace.ts";
import type { Address, Thing } from "@protocol/types.ts";
import { ErrorBoundary } from "@/components/patterns/ErrorBoundary";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { cn } from "@/lib/utils";
import { useOnce } from "@/lib/protocol";
import { Shape } from "@/now/Tone";
import { FOLD_MUST } from "./grid";
import { VERBS, type VerbId } from "./intent";
import { VIEWS } from "./surfaces";
import type { Picked, SurfaceProps } from "./types";

export const HEAD = 44;

export interface CardHandlers {
  grab: (id: string, e: Press) => void;
  size: (id: string, e: Press, edge: "x" | "y" | "xy") => void;
  pick: (p: Picked | null, more?: boolean) => void;
  open: (p: Picked) => void;
  change: (id: string, patch: Record<string, unknown>, o?: { key?: string }) => void;
  arrange: SurfaceProps["arrange"];
  ask: SurfaceProps["ask"];
  verb: (verb: VerbId, surface: string) => void;
  move: (id: string, by: -1 | 1) => void;
  resize: (id: string, dw: number, dh: number) => void;
  take: (id: string) => void;
  fill: (id: string | null) => void;
  fold: (id: string, to: boolean) => void;
  active: (id: string) => void;
}

interface Props {
  surface: Surface & { long?: true };
  space: string;
  at: Address;
  // The workspace's change count: a long page is read again when it moves.
  n: number;
  box: { x: number; y: number; w: number; h: number };
  things: Thing[];
  total: number;
  // What it comes to, and whether that's all of it that's shown.
  brief: Brief;
  folded: boolean;
  picked: ReadonlySet<string>;
  selected: boolean;
  // The agent that has just been here, and whether it's still on it.
  tag: string | null;
  full: boolean;
  active: boolean;
  dragging: boolean;
  // Off until it has been placed once, so nothing flies in from a corner.
  glide: boolean;
  narrow: boolean;
  verbs: VerbId[];
  renaming: boolean;
  setRenaming: (id: string | null) => void;
  h: CardHandlers;
}

export const Card = memo(function Card({ surface, space, at, n, box, things, total, brief, folded, picked, selected, tag, full, active, dragging, glide, narrow, verbs, renaming, setRenaming, h }: Props) {
  const el = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!dragging && el.current) el.current.style.transform = `translate3d(${box.x}px, ${box.y}px, 0)`;
  }, [box.x, box.y, dragging]);
  // Built only once it has come near the screen, and then kept.
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (near || !el.current) return;
    const o = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), { root: el.current.closest("#main"), rootMargin: "900px" });
    o.observe(el.current);
    return () => o.disconnect();
  }, [near]);
  const rename = (name: string) => {
    setRenaming(null);
    if (name.trim() && name.trim() !== surface.name) h.change(surface.id, { name: name.trim().slice(0, 80) });
    requestAnimationFrame(() => el.current?.focus());
  };
  const tool = "grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:size-11";
  return (
    <section
      ref={el}
      tabIndex={0}
      data-surface={surface.id}
      aria-label={surface.name}
      onFocus={() => h.active(surface.id)}
      onPointerDownCapture={() => h.active(surface.id)}
      style={{ width: box.w, height: box.h }}
      className={cn(
        "group/card absolute top-0 left-0 scroll-mt-4 scroll-mb-28 flex flex-col rounded-panel bg-background shadow-card outline-none",
        glide && !dragging && "transition-[transform,width,height] duration-200 ease-out motion-reduce:transition-none",
        selected ? "ring-2 ring-selection" : "focus-visible:ring-2 focus-visible:ring-ring/60",
        tag && !selected && "ring-2 ring-claude/45",
        dragging && "z-card-drag cursor-grabbing shadow-float select-none",
        full && "z-card-selected",
      )}
    >
      {tag && (
        <span data-agent={tag} className={cn("pointer-events-none absolute -top-2.5 right-4 z-raised max-w-1/2 truncate rounded-full rounded-bl-none px-2 py-0.5 text-xs text-primary-foreground", /claude/i.test(tag) ? "bg-claude" : "bg-(--agent-1)")}>
          {tag}
        </span>
      )}
      <header
        className={cn("flex h-11 shrink-0 items-center gap-1 pr-1.5 pl-4", !full && !narrow && "cursor-grab")}
        onPointerDown={(e) => {
          // A finger on a head scrolls the page; it drags by the grip.
          if (e.pointerType !== "touch" && !full && !(e.target as Element).closest("button,input,[role=menuitem]")) h.grab(surface.id, e);
        }}
        onClick={(e) => {
          if (!(e.target as Element).closest("button,input,[role=menuitem]")) h.pick({ at, name: surface.name }, e.shiftKey || e.metaKey);
        }}
        onDoubleClick={(e) => {
          if (!(e.target as Element).closest("button,input")) setRenaming(surface.id);
        }}
      >
        {!full && (
          <button type="button" aria-label={`Move ${surface.name}`} onPointerDown={(e) => h.grab(surface.id, e)} onKeyDown={(e) => { if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); e.stopPropagation(); h.move(surface.id, -1); } else if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); h.move(surface.id, 1); } }} className={cn(tool, "-ml-3 hidden touch-none pointer-coarse:grid")}>
            <GripVertical className="size-4" aria-hidden="true" />
          </button>
        )}
        {renaming ? (
          <input
            autoFocus
            aria-label="Name"
            defaultValue={surface.name}
            onFocus={(e) => e.target.select()}
            onBlur={(e) => rename(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              else if (e.key === "Escape") { e.currentTarget.value = surface.name; e.currentTarget.blur(); }
              e.stopPropagation();
            }}
            className="min-w-0 flex-1 rounded-item bg-surface px-1.5 py-0.5 text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          />
        ) : (
          <h2 className="min-w-0 flex-1 truncate text-sm font-medium text-foreground select-none">{surface.name}</h2>
        )}
        <div className="flex shrink-0 opacity-0 transition-opacity duration-150 group-focus-within/card:opacity-100 group-hover/card:opacity-100 pointer-coarse:opacity-100">
          {!full && !folded && (
            <button type="button" aria-label={`Fold ${surface.name}`} aria-expanded onClick={() => h.fold(surface.id, true)} className={tool}>
              <ChevronUp className="size-4" aria-hidden="true" />
            </button>
          )}
          <button type="button" aria-label={full ? `Leave full screen` : `Fill the screen with ${surface.name}`} onClick={() => h.fill(full ? null : surface.id)} className={cn(tool, "pointer-coarse:hidden", folded && "hidden")}>
            {full ? <Minimize2 className="size-3.5" aria-hidden="true" /> : <Maximize2 className="size-3.5" aria-hidden="true" />}
          </button>
          <Menu>
            <MenuTrigger aria-label={`What to do with ${surface.name}`} className={tool}>
              <Ellipsis className="size-4" aria-hidden="true" />
            </MenuTrigger>
            <MenuContent align="end" className="max-h-[min(26rem,70dvh)] overflow-y-auto">
              {verbs.map((v) => (
                <MenuItem key={v} onClick={() => h.verb(v, surface.id)} className="pointer-coarse:min-h-11">
                  <span className="flex-1">{VERBS[v].label}</span>
                  <kbd className="text-xs text-muted-foreground pointer-coarse:hidden">{VERBS[v].key.toUpperCase()}</kbd>
                </MenuItem>
              ))}
              <div role="separator" className="my-1 h-px bg-border" />
              <MenuItem className="pointer-coarse:min-h-11" onClick={() => setRenaming(surface.id)}>Rename</MenuItem>
              <MenuItem className="pointer-coarse:min-h-11" onClick={() => h.fill(full ? null : surface.id)}>{full ? "Leave full screen" : "Full screen"}</MenuItem>
              <MenuItem className="pointer-coarse:min-h-11" onClick={() => h.move(surface.id, -1)}>Move earlier</MenuItem>
              <MenuItem className="pointer-coarse:min-h-11" onClick={() => h.move(surface.id, 1)}>Move later</MenuItem>
              {!narrow && <MenuItem onClick={() => h.resize(surface.id, 2, 0)}>Wider</MenuItem>}
              {!narrow && <MenuItem onClick={() => h.resize(surface.id, -2, 0)}>Narrower</MenuItem>}
              <MenuItem className="pointer-coarse:min-h-11" onClick={() => h.resize(surface.id, 0, 1)}>Taller</MenuItem>
              <MenuItem className="pointer-coarse:min-h-11" onClick={() => h.resize(surface.id, 0, -1)}>Shorter</MenuItem>
              <MenuItem className="pointer-coarse:min-h-11" onClick={() => h.take(surface.id)}>Take away</MenuItem>
            </MenuContent>
          </Menu>
        </div>
        {folded && (
          <button type="button" aria-label={`Open ${surface.name}`} aria-expanded={false} onClick={() => h.fold(surface.id, false)} className={tool}>
            <ChevronDown className="size-4" aria-hidden="true" />
          </button>
        )}
      </header>
      {folded ? (
        <Folded brief={brief} narrow={narrow} onOpen={() => h.fold(surface.id, false)} onMust={(at, name) => h.open({ at, name })} />
      ) : (
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain rounded-b-panel">
        {near && (
          <Body surface={surface} space={space} at={at} n={n} things={things} total={total} picked={picked} full={full} active={active} width={box.w} height={box.h - HEAD} h={h} />
        )}
      </div>
      )}
      {!full && !narrow && !folded && (
        <>
          <span aria-hidden="true" onPointerDown={(e) => h.size(surface.id, e, "x")} className="absolute top-11 right-0 bottom-4 w-2 cursor-ew-resize touch-none pointer-coarse:w-4" data-edge="x" />
          <span aria-hidden="true" onPointerDown={(e) => h.size(surface.id, e, "y")} className="absolute right-4 bottom-0 left-4 h-2 cursor-ns-resize touch-none pointer-coarse:h-4" data-edge="y" />
          <span aria-hidden="true" onPointerDown={(e) => h.size(surface.id, e, "xy")} className="absolute right-0 bottom-0 size-4 cursor-nwse-resize touch-none pointer-coarse:size-8" data-edge="xy" />
        </>
      )}
    </section>
  );
});

// Down to its line: what it comes to, and under it whatever may never be put out of sight.
const TONES = { yes: "wait", failed: "bad", due: "wait", unsure: "quiet" } as const;
function Folded({ brief, narrow, onOpen, onMust }: { brief: Brief; narrow: boolean; onOpen: () => void; onMust: (at: Address, name: string) => void }) {
  const most = brief.must.length > FOLD_MUST ? FOLD_MUST - 1 : FOLD_MUST;
  const row = "flex h-7 w-full items-center gap-2 rounded-item px-4 text-left text-xs text-foreground";
  return (
    <div className="min-h-0 flex-1">
      <button type="button" tabIndex={-1} onClick={onOpen} className={cn("block w-full truncate px-4 text-left text-sm text-muted-foreground tabular-nums outline-none", narrow && "text-sm")}>{brief.says}</button>
      {brief.must.length > 0 && (
        <ul aria-label="Not to miss" className="pt-1.5">
          {brief.must.slice(0, most).map((m) => {
            const { at } = m;
            const line = (
              <>
                <Shape tone={TONES[m.why]} className="size-2.5" />
                <span className="min-w-0 truncate">{m.says}</span>
              </>
            );
            return <li key={`${m.why} ${m.at ?? m.says}`}>{at ? <button type="button" onClick={() => onMust(at, m.says)} className={cn(row, "outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-selection focus-visible:ring-inset")}>{line}</button> : <span className={row}>{line}</span>}</li>;
          })}
          {brief.must.length > most && <li><button type="button" onClick={onOpen} className={cn(row, "text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection focus-visible:ring-inset")}>And {brief.must.length - most} more</button></li>}
        </ul>
      )}
    </div>
  );
}

interface BodyProps extends Omit<SurfaceProps, "onPick" | "onOpen" | "change" | "arrange" | "ask"> {
  n: number;
  h: CardHandlers;
}
// Its own memo: a card that only moves doesn't draw its surface again.
const Body = memo(function Body({ surface, at, n, h, ...rest }: BodyProps) {
  const View = VIEWS[surface.shows];
  const id = surface.id;
  const change = useCallback((patch: Record<string, unknown>, o?: { key?: string }) => h.change(id, patch, o), [h, id]);
  const long = surface.long === true && surface.html === undefined;
  return (
    <ErrorBoundary>
      <Suspense fallback={<Skeleton className="m-4 h-16" />}>
        {long ? (
          <Long surface={surface} at={at} n={n}>
            {(whole) => <View {...rest} at={at} surface={whole} onPick={h.pick} onOpen={h.open} change={change} arrange={h.arrange} ask={h.ask} />}
          </Long>
        ) : (
          <View {...rest} at={at} surface={surface} onPick={h.pick} onOpen={h.open} change={change} arrange={h.arrange} ask={h.ask} />
        )}
      </Suspense>
    </ErrorBoundary>
  );
});

// A surface whose page is too long to come with the rest: read by its own address, again after a change,
// and the one shown stays until the new one is here so a preview doesn't blink.
function Long({ surface, at, n, children }: { surface: Surface; at: Address; n: number; children: (s: Surface) => React.ReactNode }) {
  const { seen, error } = useOnce({ at }, n);
  const html = (seen?.thing?.data as { html?: string } | undefined)?.html;
  const [held, setHeld] = useState(html);
  if (html !== undefined && html !== held) setHeld(html);
  if (held === undefined) return error ? <p className="p-4 text-sm text-destructive">{error.message}</p> : <Skeleton className="m-4 h-16" />;
  return children({ ...surface, html: held });
}
