/**
 * Stepper
 * The look is ReUI's Stepper (https://reui.io/docs/base/stepper, also on 21st.dev), © Keenthemes, MIT License:
 * a numbered dot that becomes a tick, a title and a line under it, joined by a rule.
 * Changes: Base UI Tabs underneath for the roles, ids and arrow keys, so many steppers fit on one page;
 * a step is ticked only when it's done, never because a later one is open; Tract tokens.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions: The above copyright notice and this
 * permission notice shall be included in all copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
 */

import { Tabs } from "@base-ui/react/tabs";
import { Check } from "@/components/ui/icons";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface Step<T extends string = string> {
  value: T;
  title: string;
  // One short fact under the title.
  description: string;
  done: boolean;
}

// Steps you can open in any order. `current` is the one to do now; `value` is the one open.
export function Stepper<T extends string>({ label, steps, value, current, onValueChange, className, children }: { label: string; steps: Step<T>[]; value: T; current: T | null; onValueChange: (value: T) => void; className?: string; children: ReactNode }) {
  return (
    <Tabs.Root value={value} onValueChange={(v) => onValueChange(v as T)} data-slot="stepper" data-open={value === steps[0]?.value ? "first" : value === steps.at(-1)?.value ? "last" : "middle"} className={cn("min-w-0", className)}>
      <Tabs.List aria-label={label} className="flex">
        {steps.map((s, i) => (
          <Tabs.Tab
            key={s.value}
            value={s.value}
            data-step={s.value}
            aria-label={`${s.title}${s.done ? ", done" : ""}: ${s.description}`}
            aria-current={s.value === current ? "step" : undefined}
            className="flex min-w-0 flex-1 flex-col rounded-t-tile px-3 pt-3 pb-2.5 text-left outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-selection focus-visible:ring-inset data-active:bg-surface"
          >
            <span className="flex items-center gap-2">
              <span
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full text-xs font-medium tabular-nums",
                  s.value === current ? "bg-primary text-primary-foreground" : s.done ? "bg-success/15 text-success" : "text-muted-foreground ring-1 ring-border ring-inset",
                )}
              >
                {s.done && s.value !== current ? <Check className="size-3" weight="bold" aria-hidden="true" /> : i + 1}
              </span>
              {i < steps.length - 1 && <span className="h-px flex-1 bg-border" aria-hidden="true" />}
            </span>
            <span className={cn("mt-2 block text-sm font-medium", s.value !== current && !s.done && "text-muted-foreground")}>
              {s.title}
            </span>
            <span className="block text-xs leading-snug text-muted-foreground">{s.description}</span>
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {children}
    </Tabs.Root>
  );
}

export function StepperPanel({ value, className, children }: { value: string; className?: string; children: ReactNode }) {
  return (
    <Tabs.Panel value={value} className={cn("rounded-tile bg-surface p-3 in-data-[open=first]:rounded-tl-none in-data-[open=last]:rounded-tr-none outline-none focus-visible:ring-2 focus-visible:ring-selection focus-visible:ring-inset", className)}>
      {children}
    </Tabs.Panel>
  );
}
