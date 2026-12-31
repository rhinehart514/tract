// Where a number came from, shown where it was touched. One at a time; Escape or a click elsewhere
// puts it away.

import { useEffect, useRef, type ReactNode } from "react";

export interface Told {
  x: number;
  y: number;
  title: string;
  lines: string[];
  // Something to do about it, under the lines.
  action?: ReactNode;
}

export function Source({ told, width, onClose }: { told: Told; width: number; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    const out = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onClose(), before?.focus());
    window.addEventListener("pointerdown", out);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", out);
      window.removeEventListener("keydown", key, true);
    };
  }, [onClose]);
  const w = Math.min(268, width - 8);
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-label={told.title} className="absolute z-popover rounded-tile bg-background p-3 text-xs shadow-float outline-none" style={{ left: Math.max(4, Math.min(told.x - 12, width - w - 4)), top: told.y + 8, width: w }}>
      <p className="text-sm font-medium tabular-nums">{told.title}</p>
      {told.lines.map((l) => (
        <p key={l} className="mt-1 text-muted-foreground">
          {l}
        </p>
      ))}
      {told.action && <div className="mt-2">{told.action}</div>}
    </div>
  );
}
