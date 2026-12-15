/**
 * SegmentedControl
 * Adapted from Klyv (https://github.com/Klyv-UI/klyv) via 21st.dev, © 2026 Klyv contributors, MIT License.
 * Changes: Tract tokens, one compact size, a thumb that slides between options.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions: The above copyright notice and this
 * permission notice shall be included in all copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
 */

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: string;
}

// Single-select from a few options: a radiogroup with roving focus, so arrow keys
// move between options and only the selected one is a tab stop.
export function SegmentedControl<T extends string = string>({
  options,
  value,
  onValueChange,
  label,
  className,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);
  const index = options.findIndex((o) => o.value === value);
  // A move made with the arrow keys lands at once; only a click glides the thumb.
  const [byKey, setByKey] = useState(false);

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
    setByKey(true);
    onValueChange(opt.value);
    refs.current[next]?.focus();
  };

  return (
    <div role="radiogroup" aria-label={label} className={cn("relative inline-flex items-center gap-0.5 rounded-full bg-muted p-0.5", className)}>
      {thumb && (
        <span
          aria-hidden="true"
          className={cn("absolute top-0.5 bottom-0.5 left-0 rounded-full bg-background ring-1 ring-border", byKey ? "transition-none" : "transition-[translate,width] duration-150 ease-out")}
          style={{ translate: `${thumb.left}px 0`, width: thumb.width }}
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
            onClick={() => {
              setByKey(false);
              onValueChange(o.value);
            }}
            onKeyDown={(e) => move(e, i)}
            className={cn(
              "relative inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full font-medium transition-colors duration-150 outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
              "h-7 px-3 text-sm",
              selected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
