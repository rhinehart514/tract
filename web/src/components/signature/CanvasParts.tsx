// What the canvas draws: frames, links, a card's place, Claude's cursor, the picked link's
// popup and the tools. Each is told where things are; FreeCanvas owns the state.

import { Toolbar } from "@base-ui/react/toolbar";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { MousePointer2, Plus, StickyNote, X } from "lucide-react";
import type { PointerEvent as RPointerEvent, ReactNode } from "react";
import { frameOf } from "@core/shapes.ts";
import type { ArchEdge, BoardFrame, NodeKind } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { CARD_W, edgeKey, linkPath, sameEdge, type FreeItem, type Rect } from "./canvas";

export type Tool = { t: "move" } | { t: "hand" } | { t: "place"; kind: NodeKind };
// What's picked besides cards: a link or a frame by its name. Backspace removes it.
export type Picked = { kind: "none" } | { kind: "link"; edge: ArchEdge } | { kind: "frame"; id: string };
// Cards glide on a soft spring; your own drags follow the hand exactly.
const GLIDE = { type: "spring", stiffness: 260, damping: 30, mass: 0.9, opacity: { duration: 0.2 } } as const;

export function Frames({ frames, items, picked, renaming, offset, onDown, onRename, onRenamed }: { frames: BoardFrame[]; items: FreeItem[]; picked: Picked; renaming: string | null; offset: (id: string) => [number, number]; onDown: (e: RPointerEvent, f: BoardFrame) => void; onRename: (id: string | null) => void; onRenamed: (id: string, label: string) => void }) {
  return frames.map((f) => {
    const [dx, dy] = offset(f.id);
    const on = picked.kind === "frame" && picked.id === f.id;
    return (
      <div key={f.id} className="absolute" style={{ left: f.at[0] + dx, top: f.at[1] + dy, width: f.size[0], height: f.size[1] }}>
        <div aria-hidden="true" className={cn("absolute inset-0 rounded-[14px] border bg-background/35", on ? "border-selection" : "border-dashed border-(--frame-line)")} />
        {!items.some((i) => frameOf(i.at, [f])) && <span className="pointer-events-none absolute inset-0 grid place-items-center text-xs text-muted-foreground">Drag cards in, or press C here</span>}
        {renaming === f.id ? (
          <input
            autoFocus
            defaultValue={f.label}
            aria-label="Frame name"
            onFocus={(e) => e.currentTarget.select()}
            onPointerDown={(e) => e.stopPropagation()}
            onBlur={(e) => {
              const v = e.currentTarget.value.trim();
              if (v && v !== f.label) onRenamed(f.id, v);
              onRename(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") onRename(null);
            }}
            className="absolute -top-6 left-0 h-5 w-56 rounded-[4px] bg-background px-1 text-xs text-foreground ring-1 ring-selection outline-none"
          />
        ) : (
          <button
            type="button"
            data-frame={f.id}
            aria-pressed={on}
            aria-label={`Frame ${f.label}. Drag to move it with its cards, double-click to rename.`}
            onPointerDown={(e) => onDown(e, f)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onRename(f.id);
            }}
            className={cn("absolute -top-6 left-0 max-w-full cursor-grab truncate rounded-[4px] px-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-selection", on ? "bg-selection text-background" : "text-muted-foreground hover:text-foreground")}
          >
            {f.label}
          </button>
        )}
      </div>
    );
  });
}

const stroke = (on: boolean, anySelected: boolean): string => {
  if (on) return "stroke-selection";
  return anySelected ? "stroke-muted-foreground/15" : "stroke-muted-foreground/30";
};

// Links between cards, each with its name at its middle; the one being drawn follows the pointer.
export function Edges({ edges, rect, sel, picked, drawing, onPick }: { edges: ArchEdge[]; rect: (id: string) => Rect | null; sel: ReadonlySet<string>; picked: ArchEdge | null; drawing: { from: Rect; x: number; y: number } | null; onPick: (e: ArchEdge) => void }) {
  const paths = edges.flatMap((e) => {
    const a = rect(e.from);
    const b = rect(e.to);
    if (!a || !b) return [];
    const on = (picked !== null && sameEdge(picked, e)) || sel.has(e.from) || sel.has(e.to);
    return [{ e, on, p: linkPath(a, b), tag: e.label ?? "" }];
  });
  return (
    <>
      <svg className="pointer-events-none absolute top-0 left-0 overflow-visible" width="1" height="1" aria-hidden="true">
        {paths.map(({ e, on, p }) => (
          <g key={edgeKey(e)}>
            <path d={p.d} fill="none" strokeWidth={on ? 2 : 1.25} className={stroke(on, sel.size > 0)} />
            <path
              d={p.d}
              fill="none"
              strokeWidth={14}
              className="pointer-events-auto cursor-pointer stroke-transparent"
              onPointerDown={(ev) => {
                ev.stopPropagation();
                onPick(e);
              }}
            />
          </g>
        ))}
        {drawing && <path d={`M${drawing.from.x + CARD_W},${drawing.from.y + 28} L${drawing.x},${drawing.y}`} fill="none" strokeWidth={1.5} strokeDasharray="5 4" className="stroke-foreground" />}
      </svg>
      {paths
        .filter((x) => x.tag)
        .map(({ e, on, p, tag }) => (
          <span key={`tag-${edgeKey(e)}`} aria-hidden="true" className={cn("pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full px-1.5 py-px text-[10px] whitespace-nowrap shadow-card", on ? "bg-selection text-background" : "bg-background text-muted-foreground")} style={{ left: p.mx, top: p.my }}>
            {tag}
          </span>
        ))}
    </>
  );
}

// One card's place on the board. It glides to where it's put (Tidy, Claude), follows your hand
// exactly while you drag it, rises in when it's new and fades out when it's deleted. `face`
// goes on the card inside (fading, rings), so motion's own opacity never fights it.
export function CardShell({ it, r, held, on, className, face, onDown, onPort, children }: { it: FreeItem; r: Rect; held: boolean; on: boolean; className?: string; face?: string; onDown: (e: RPointerEvent) => void; onPort: (e: RPointerEvent) => void; children: ReactNode }) {
  const present = useIsPresent();
  return (
    <motion.div
      data-card={present ? it.id : undefined}
      onPointerDown={present ? onDown : undefined}
      initial={{ opacity: 0, scale: 0.98, x: r.x, y: r.y + 8 }}
      animate={{ opacity: 1, scale: 1, x: r.x, y: r.y }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.16, ease: "easeIn" } }}
      transition={held ? { duration: 0 } : GLIDE}
      className={cn("group absolute top-0 left-0", !present && "pointer-events-none", className)}
      style={{ width: CARD_W }}
    >
      <div className={cn("relative transition-opacity duration-200", face)}>{children}</div>
      <Tooltip label="Drag to another card to link them">
        <span role="button" tabIndex={-1} aria-label={`Link “${it.label}” to another card`} onPointerDown={onPort} className={cn("absolute top-5 -right-1.5 size-3 cursor-crosshair rounded-full border-2 border-muted-foreground/60 bg-background transition-opacity duration-150 group-hover:opacity-100 before:absolute before:-inset-2 before:content-[''] hover:border-foreground", on ? "opacity-100" : "opacity-0")} />
      </Tooltip>
    </motion.div>
  );
}

// Below this zoom a card's own text drops under about 11px: it shows just its name and number.
export const READABLE = 0.75;

// A card zoomed out past reading: its name, and its number when there's room for a second line,
// set at screen size inside the card's own box. The card itself stays under it, unseen.
export function CompactFace({ label, figure, k, h, on }: { label: string; figure: string | null; k: number; h: number; on: boolean }) {
  const roomy = h * k >= 34;
  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 overflow-hidden rounded-panel bg-background shadow-card", on && "ring-2 ring-selection")}>
      <div className="flex origin-top-left flex-col justify-center px-2" style={{ width: CARD_W * k, height: h * k, transform: `scale(${1 / k})` }}>
        <p className={cn("text-xs leading-4 font-medium text-foreground", roomy && !figure ? "line-clamp-2" : "truncate")}>{label}</p>
        {figure && roomy && <p className="truncate text-xs leading-4 text-muted-foreground tabular-nums">{figure}</p>}
      </div>
    </div>
  );
}

// Claude at work, as a cursor with what it's doing, on the card it's on (else mid-view).
export function ClaudeCursor({ at, label, k }: { at: { x: number; y: number } | null; label: string; k: number }) {
  return (
    <AnimatePresence>
      {at && (
        <motion.div key="claude-cursor" aria-live="polite" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1, x: at.x, y: at.y }} exit={{ opacity: 0, scale: 0.8 }} transition={{ type: "spring", stiffness: 160, damping: 22 }} className="pointer-events-none absolute top-0 left-0 z-card-drag flex items-start" style={{ scale: 1 / Math.max(k, 0.5) }}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="drop-shadow-sm">
            <path d="M2 1.5 L15 8 L9 9.5 L6.5 16 Z" className="fill-claude stroke-background" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
          <span className="mt-3 -ml-1 rounded-full bg-claude px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-background shadow-card">{label}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// The picked link's popup: remove it.
export function LinkPopup({ at, k, onRemove }: { at: { x: number; y: number }; k: number; onRemove: () => void }) {
  return (
    <div className="absolute z-card-drag rounded-full bg-background p-1 shadow-float ring-1 ring-border" style={{ left: at.x, top: at.y, transform: `translate(-50%, -50%) scale(${1 / k})` }} onPointerDown={(e) => e.stopPropagation()}>
      <Tooltip label="Remove this link" keys="⌫">
        <Button size="sm" variant="ghost" className="h-7 rounded-full" aria-label="Remove link" onClick={onRemove}>
          <X />
        </Button>
      </Tooltip>
    </div>
  );
}

function ToolButton({ on, label, keys, onClick, children }: { on: boolean; label: string; keys: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip label={label} keys={keys}>
      <Toolbar.Button render={<Button variant={on ? "default" : "ghost"} size="icon" className="size-8 rounded-tile" />} aria-label={`${label} (${keys})`} aria-pressed={on} onClick={onClick}>
        {children}
      </Toolbar.Button>
    </Tooltip>
  );
}

// The tools: select, place a card or a note, and the zoom, whose menu also fits and tidies.
export function Tools({ tool, space, kinds, k, onTool, zoom }: { tool: Tool; space: boolean; kinds: { kind: NodeKind; label: string }[]; k: number; onTool: (t: Tool) => void; zoom: { fit: () => void; actual: () => void; tidy: () => void } }) {
  const placing = tool.t === "place" ? tool.kind : null;
  return (
    <Toolbar.Root aria-label="Tools" className="flex shrink-0 items-center gap-0.5">
      <ToolButton on={tool.t === "move" && !space} label="Select and move" keys="V" onClick={() => onTool({ t: "move" })}>
        <MousePointer2 />
      </ToolButton>
      <Menu>
        <Tooltip label="Card" keys="C">
          <Toolbar.Button render={<MenuTrigger render={<Button variant={placing && placing !== "note" ? "default" : "ghost"} size="icon" className="size-8 rounded-tile" aria-label="Place a card (C)" />} />}>
            <Plus />
          </Toolbar.Button>
        </Tooltip>
        <MenuContent side="top">
          {kinds.map((x) => (
            <MenuItem key={x.kind} onClick={() => onTool({ t: "place", kind: x.kind })}>
              {x.label}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
      <ToolButton on={placing === "note"} label="Note" keys="N" onClick={() => onTool({ t: "place", kind: "note" })}>
        <StickyNote />
      </ToolButton>
      <Menu>
        <Tooltip label="Zoom and fit">
          <Toolbar.Button render={<MenuTrigger render={<Button variant="ghost" size="sm" className="h-8 w-12 rounded-tile px-0 text-xs font-normal tabular-nums" />} />} aria-label={`Zoom ${Math.round(k * 100)}%`}>
            {Math.round(k * 100)}%
          </Toolbar.Button>
        </Tooltip>
        <MenuContent side="top">
          <MenuItem onClick={zoom.fit}>
            Fit everything <kbd className="ml-auto font-sans text-xs text-muted-foreground">⇧1</kbd>
          </MenuItem>
          <MenuItem onClick={zoom.actual}>Zoom to 100%</MenuItem>
          <MenuSeparator />
          <MenuItem onClick={zoom.tidy}>Tidy into frames</MenuItem>
        </MenuContent>
      </Menu>
    </Toolbar.Root>
  );
}
