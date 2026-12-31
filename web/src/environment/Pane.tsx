// One pane: a hairline cell of the environment. Its name picks it, the grip moves it, its edges size it,
// the menu changes how it's shown, and the cross takes it away. All of it works from the keyboard.

import { GripVertical, Maximize2, Minimize2, MoreHorizontal, X } from "lucide-react";
import type { ReactNode, CSSProperties } from "react";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { cn } from "@/lib/utils";
import { snapSpan } from "./drawings/geometry";
import { FOCUS_RING } from "./parts.tsx";

export type Drop = { id: string; where: "before" | "after" | "onto"; says: string };

export function Pane({ id, name, count, narrowed, picked, touched, over, dragging, full, forms, form, style, className, bodyStyle, onPick, onGrip, onSpan, onTall, onRemove, onNudge, onFull, onForm, tools, children }: {
  id: string;
  name: string;
  count: string;
  narrowed: boolean;
  picked: boolean;
  touched: string | null;
  over: Drop | null;
  dragging: boolean;
  full: boolean;
  forms: { value: string; label: string }[];
  form: string;
  style?: CSSProperties;
  className?: string;
  bodyStyle?: CSSProperties;
  onPick: (more: boolean) => void;
  onGrip: ((e: React.PointerEvent) => void) | null;
  onSpan: (span: number) => void;
  onTall: (by: -2 | 2) => void;
  onRemove: () => void;
  onNudge: (by: -1 | 1) => void;
  onFull: () => void;
  onForm: (form: string) => void;
  tools?: ReactNode;
  children: ReactNode;
}) {
  const tool = cn("flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:size-9", FOCUS_RING);
  const resize = (e: React.PointerEvent) => {
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    const card = el.closest<HTMLElement>("[data-surface]");
    const bench = el.closest<HTMLElement>("[data-bench]");
    if (!card || !bench) return;
    el.setPointerCapture(e.pointerId);
    let last = 0;
    const move = (ev: Event) => {
      const span = snapSpan((((ev as PointerEvent).clientX - card.getBoundingClientRect().left) / bench.clientWidth) * 12);
      if (span !== last) onSpan((last = span));
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  return (
    <section data-surface={id} aria-label={name} style={style} className={cn("group/pane relative flex min-w-0 flex-col bg-background", narrowed && "shadow-[inset_0_2px_0_var(--selection)]", picked && "ring-2 ring-selection ring-inset", touched && "lab-touched", dragging && "opacity-40", className)}>
      {over && (
        <div aria-hidden className={cn("pointer-events-none absolute z-card-drag", over.where === "before" && "inset-y-0 left-0 w-1 bg-selection", over.where === "after" && "inset-y-0 right-0 w-1 bg-selection", over.where === "onto" && "inset-0 flex items-center justify-center bg-selection/10 ring-2 ring-selection ring-inset")}>
          {over.where === "onto" && <span className="rounded-full bg-background px-3 py-1.5 text-sm font-medium shadow-float">{over.says}</span>}
        </div>
      )}
      <header className="flex min-h-9 items-center gap-2 border-b border-border/70 pr-1 pl-3">
        <h2 className="min-w-0 truncate text-[0.8125rem] font-medium">
          <button type="button" aria-pressed={picked} onClick={(e) => onPick(e.shiftKey || e.metaKey)} className={cn("min-h-6 max-w-full truncate rounded-item text-left", FOCUS_RING)}>{name}</button>
        </h2>
        <span className={cn("shrink-0 text-xs tabular-nums", narrowed ? "text-selection-ink" : "text-muted-foreground")}>{count}</span>
        {touched && <span className="truncate text-xs text-claude">{touched} just changed this</span>}
        <div className="ml-auto flex shrink-0 items-center">
          {tools}
          <div className="flex items-center opacity-0 group-focus-within/pane:opacity-100 group-hover/pane:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:opacity-100">
            {onGrip && (
              <button type="button" aria-label={`Move ${name}`} onPointerDown={onGrip} onKeyDown={(e) => {
                const by = e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : 0;
                if (!by) return;
                e.preventDefault();
                onNudge(by);
              }} className={cn(tool, "cursor-grab touch-none max-sm:hidden")}><GripVertical className="size-3.5" /></button>
            )}
            <Menu>
              <MenuTrigger aria-label={`Change ${name}`} className={tool}><MoreHorizontal className="size-3.5" /></MenuTrigger>
              <MenuContent>
                {forms.map((f) => <MenuItem key={f.value} onClick={() => onForm(f.value)}>{form === f.value ? "✓ " : ""}{f.label}</MenuItem>)}
                <MenuItem onClick={() => onSpan(12)}>Full width</MenuItem>
                <MenuItem onClick={() => onSpan(6)}>Half width</MenuItem>
                <MenuItem onClick={() => onSpan(4)}>A third wide</MenuItem>
                <MenuItem onClick={() => onTall(2)}>Taller</MenuItem>
                <MenuItem onClick={() => onTall(-2)}>Shorter</MenuItem>
                <MenuItem onClick={() => onNudge(-1)}>Move earlier</MenuItem>
                <MenuItem onClick={() => onNudge(1)}>Move later</MenuItem>
              </MenuContent>
            </Menu>
            <button type="button" aria-label={full ? `Show the others beside ${name}` : `Open ${name} full`} onClick={onFull} className={cn(tool, "max-sm:hidden")}>{full ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}</button>
            <button type="button" aria-label={`Take away ${name}`} onClick={onRemove} className={tool}><X className="size-3.5" /></button>
          </div>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-auto" style={bodyStyle}>{children}</div>
      <div aria-hidden onPointerDown={resize} className="absolute top-9 right-0 bottom-0 hidden w-1.5 cursor-ew-resize touch-none hover:bg-selection/30 lg:block" />
    </section>
  );
}
