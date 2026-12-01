/**
 * SegmentedControl
 * Adapted from Klyv (https://github.com/Klyv-UI/klyv) via 21st.dev, © 2026 Klyv contributors, MIT License.
 * Changes: gtm tokens, a thumb that slides between options, counts on options.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions: The above copyright notice and this
 * permission notice shall be included in all copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
 */

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: string;
  // Shown after the label, for a count or a dot.
  extra?: ReactNode;
}

// Single-select from a few options: a radiogroup with roving focus, so arrow keys
// move between options and only the selected one is a tab stop.
export function SegmentedControl<T extends string = string>({
  options,
  value,
  onValueChange,
  label,
  size = "md",
  className,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  label: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);
  const index = options.findIndex((o) => o.value === value);

  // The thumb sits under the selected option and slides when it changes.
  useLayoutEffect(() => {
    const el = refs.current[index];
    if (!el) return;
    const place = () => setThumb({ left: el.offsetLeft, width: el.offsetWidth });
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [index, options.length]);

  const move = (event: KeyboardEvent, i: number) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = (i + (event.key === "ArrowRight" ? 1 : -1) + options.length) % options.length;
    const opt = options[next];
    if (!opt) return;
    onValueChange(opt.value);
    refs.current[next]?.focus();
  };

  return (
    <div role="radiogroup" aria-label={label} className={cn("relative inline-flex items-center gap-0.5 rounded-full bg-muted p-1", className)}>
      {thumb && (
        <span
          aria-hidden="true"
          className="absolute top-1 bottom-1 rounded-full bg-surface shadow-tile ring-1 ring-border transition-all duration-200 ease-out"
          style={{ left: thumb.left, width: thumb.width }}
        />
      )}
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            ref={(node) => {
              refs.current[i] = node;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onValueChange(o.value)}
            onKeyDown={(e) => move(e, i)}
            className={cn(
              "relative inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full font-medium transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
              size === "sm" ? "h-7 px-3 text-sm" : "h-8 px-4 text-sm",
              selected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {o.label}
            {o.extra}
          </button>
        );
      })}
    </div>
  );
}
