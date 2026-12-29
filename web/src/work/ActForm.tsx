// An act that needs more than words, asked for in a form drawn from its own schema (now/Fields).

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/now/Fields";
import { readForm, start, type Raw } from "@/now/schema";
import type { Act } from "./useActs";

export const needsWords = (act: Act): boolean => Array.isArray(act.input.required) && (act.input.required as unknown[]).length > 0;

export function ActForm({ act, about, busy, onSend, onClose }: { act: Act; about: string; busy: boolean; onSend: (input: Record<string, unknown>) => void; onClose: () => void }) {
  const [raw, setRaw] = useState<Raw>(() => start(act.input, act.input));
  const [wrong, setWrong] = useState(new Map<string, string>());
  const id = useId();
  return (
    <form
      aria-labelledby={id}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        const r = readForm(act.input, act.input, raw, true);
        setWrong(r.wrong);
        if (!r.wrong.size) onSend((r.value ?? {}) as Record<string, unknown>);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onClose();
      }}
      className="max-h-[60dvh] space-y-4 overflow-y-auto overscroll-contain rounded-panel bg-background p-4 shadow-float ring-1 ring-border"
    >
      <div>
        <h2 id={id} className="text-sm font-medium text-foreground">{act.label}</h2>
        {about && <p className="text-xs text-muted-foreground">{about}</p>}
      </div>
      <Field name="" given={{ ...act.input, title: "" }} root={act.input} required raw={raw} onRaw={setRaw} wrong={wrong} at="" />
      <p className="text-xs text-muted-foreground">{act.then}</p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" autoFocus aria-disabled={busy} className="aria-disabled:opacity-50 pointer-coarse:min-h-11">{act.label}</Button>
        <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
