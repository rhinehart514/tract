// A right-click menu at the pointer: every action for what was clicked, each with its key, so the
// keys are learnable from the menu. Arrows move, Enter runs, Esc or a click elsewhere closes.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useKeys } from "@/hooks/useKeys";
import { cn } from "@/lib/utils";

export type MenuAction = { label: string; keys?: string; run: () => void; danger?: boolean; disabled?: boolean } | "-";

export function ContextMenu({ x, y, title, actions, onClose }: { x: number; y: number; title?: string; actions: MenuAction[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const runnable = actions.flatMap((a, i) => (a !== "-" && !a.disabled ? [i] : []));
  const [at, setAt] = useState(runnable[0] ?? 0);
  // Keep it inside the window.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({ x: Math.min(x, window.innerWidth - r.width - 8), y: Math.min(y, window.innerHeight - r.height - 8) });
  }, [x, y]);
  useEffect(() => {
    box.current?.focus();
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && onClose();
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);
  const run = (i: number) => {
    const a = actions[i];
    if (!a || a === "-" || a.disabled) return;
    onClose();
    a.run();
  };
  useKeys(
    (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        const k = runnable.indexOf(at);
        setAt(runnable[(k + (e.key === "ArrowDown" ? 1 : -1) + runnable.length) % runnable.length] ?? at);
      } else if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        run(at);
      } else {
        // Every other key belongs to the menu while it's open.
        e.stopPropagation();
      }
    },
    { capture: true },
  );
  return (
    <div
      ref={box}
      role="menu"
      tabIndex={-1}
      aria-label={title ?? "Actions"}
      className="fixed z-popover min-w-56 rounded-tile bg-background p-1 text-sm shadow-float ring-1 ring-border outline-none"
      style={{ left: pos.x, top: pos.y }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {title && <p className="truncate px-2.5 pt-1.5 pb-1 text-xs text-muted-foreground">{title}</p>}
      {actions.map((a, i) =>
        a === "-" ? (
          <div key={`sep-${i}`} role="separator" className="my-1 h-px bg-border" />
        ) : (
          <button
            key={a.label}
            type="button"
            role="menuitem"
            disabled={a.disabled}
            onPointerEnter={() => setAt(i)}
            onClick={() => run(i)}
            className={cn("flex w-full items-center gap-6 rounded-item px-2.5 py-1.5 text-left outline-none disabled:opacity-40", i === at && "bg-muted", a.danger ? "text-destructive" : "text-foreground")}
          >
            <span className="flex-1">{a.label}</span>
            {a.keys && <kbd className="font-mono text-[11px] text-muted-foreground">{a.keys}</kbd>}
          </button>
        ),
      )}
    </div>
  );
}
