// The numbers and formulas themselves: change one, add one, take one away. A formula Cofork can't read
// stays where it was typed, with what's wrong under it, and nothing changes.

import { X } from "lucide-react";
import { useState } from "react";
import { ModelError, monthsOf, ready, type Model } from "@core/model.ts";
import { Button } from "@/components/ui/button";
import { Field } from "./Model.Field";
import { newId, readNumber } from "./Model.data";

type Patch = Record<string, unknown>;

// What the model would be after a change to it, to try before saying it.
const after = (m: Model, part: "inputs" | "outputs", id: string, to: Record<string, unknown> | null): Model => {
  const list = m[part] as { id: string }[];
  const next = to === null ? list.filter((x) => x.id !== id) : list.some((x) => x.id === id) ? list.map((x) => (x.id === id ? { ...x, ...to } : x)) : [...list, { id, ...to }];
  const out: Model = { ...m };
  if (part === "inputs") out.inputs = next as Model["inputs"];
  else out.outputs = next as Model["outputs"];
  return out;
};
const wrong = (m: Model): string | null => {
  try {
    ready(m);
    return null;
  } catch (e) {
    if (e instanceof ModelError) return e.message;
    throw e;
  }
};

export function ModelNumbers({ model, onChange }: { model: Model; onChange: (p: Patch) => void }) {
  const [bad, setBad] = useState<{ key: string; says: string; text: string } | null>(null);
  const [adding, setAdding] = useState<"inputs" | "outputs" | null>(null);
  const [name, setName] = useState("");
  const say = (part: "inputs" | "outputs", id: string, to: Record<string, unknown> | null, key: string, text = "") => {
    const says = wrong(after(model, part, id, to));
    if (says) return setBad({ key, says, text });
    setBad(null);
    onChange({ model: { [part]: [to === null ? { id, gone: true } : { id, ...to }] } });
  };
  const add = () => {
    const part = adding;
    const n = name.trim();
    if (!part || !n) return setAdding(null);
    const taken = [...model.inputs, ...model.outputs].map((x) => x.id);
    const base = n.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[_0-9]+|_+$/g, "").slice(0, 30) || (part === "inputs" ? "input" : "output");
    const id = taken.includes(base) || ["month", "was", "min", "max", "round", "floor", "ceil", "abs", "sqrt", "if"].includes(base) ? newId(`${base}_`, taken) : base;
    say(part, id, part === "inputs" ? { name: n.slice(0, 80), value: 1 } : { name: n.slice(0, 80), is: "0" }, "add");
    setAdding(null);
    setName("");
  };
  const optional = (s: string): number | null => (s.trim() ? readNumber(s) : null);
  const small = "w-full text-xs text-foreground";
  const remove = (part: "inputs" | "outputs", id: string, n: string) => (
    <Button size="icon" variant="ghost" aria-label={`Take ${n} away`} className="size-7 shrink-0 pointer-coarse:size-11" onClick={() => say(part, id, null, id)}>
      <X />
    </Button>
  );
  const why = (key: string) => bad?.key === key && <p role="alert" className="px-1 pt-1 text-xs text-destructive">{bad.says}</p>;
  return (
    <div className="space-y-4 text-sm">
      <div>
        {model.outputs.map((o) => (
          <div key={o.id} className="border-t border-border py-2">
            <div className="flex items-center gap-2">
              <Field label={`Name of ${o.name}`} value={o.name} onSay={(v) => v.trim() && say("outputs", o.id, { name: v.trim() }, o.id)} className="w-36 shrink-0 font-medium" />
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{o.id} =</span>
              <Field label={`Unit of ${o.name}`} placeholder="unit" value={o.unit ?? ""} onSay={(v) => say("outputs", o.id, { unit: v.trim().slice(0, 20) || null }, o.id)} className="w-12 text-right text-xs" />
              {remove("outputs", o.id, o.name)}
            </div>
            <Field label={`Formula for ${o.name}`} spellCheck={false} value={bad?.key === o.id && bad.text ? bad.text : o.is} onSay={(v) => say("outputs", o.id, { is: v.trim() }, o.id, v)} aria-invalid={bad?.key === o.id} className={`${small} font-mono aria-invalid:ring-2 aria-invalid:ring-destructive`} />
            {why(o.id)}
          </div>
        ))}
      </div>
      <div>
        {model.inputs.map((x) => (
          <div key={x.id} className="border-t border-border py-2">
            <div className="flex items-center gap-2">
              <Field label={`Name of ${x.name}`} value={x.name} onSay={(v) => v.trim() && say("inputs", x.id, { name: v.trim() }, x.id)} className="w-36 shrink-0 font-medium" />
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{x.id}</span>
              <Field label={`Unit of ${x.name}`} placeholder="unit" value={x.unit ?? ""} onSay={(v) => say("inputs", x.id, { unit: v.trim().slice(0, 20) || null }, x.id)} className="w-12 text-right text-xs" />
              {remove("inputs", x.id, x.name)}
            </div>
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Field label={`Lowest ${x.name} could be`} placeholder="lowest" inputMode="decimal" value={x.min === undefined ? "" : String(x.min)} onSay={(v) => say("inputs", x.id, { min: optional(v) }, x.id)} className="w-20 text-xs" />
              <span>to</span>
              <Field label={`Highest ${x.name} could be`} placeholder="highest" inputMode="decimal" value={x.max === undefined ? "" : String(x.max)} onSay={(v) => say("inputs", x.id, { max: optional(v) }, x.id)} className="w-20 text-xs" />
              <Field label={`Where ${x.name} comes from`} placeholder="where it’s from" value={x.from ?? ""} onSay={(v) => say("inputs", x.id, { from: v.trim().slice(0, 300) || null }, x.id)} className={`${small} flex-1`} />
            </div>
            {why(x.id)}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2">
        {adding ? (
          <>
            <input
              autoFocus
              aria-label={adding === "inputs" ? "Name of the new input" : "Name of the new output"}
              placeholder={adding === "inputs" ? "Name of the input" : "Name of the output"}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") add();
                else if (e.key === "Escape") setAdding(null);
              }}
              className="min-w-0 flex-1 rounded-item bg-muted px-2 py-1 outline-none focus-visible:ring-2 focus-visible:ring-selection"
            />
            <Button size="sm" variant="secondary" onClick={add}>
              Add
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" variant="ghost" className="-ml-3 pointer-coarse:min-h-11" onClick={() => setAdding("inputs")}>
              Add input
            </Button>
            <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setAdding("outputs")}>
              Add output
            </Button>
            <label className="ml-auto flex items-center gap-1 text-muted-foreground">
              Months
              <Field label="Months it runs" inputMode="numeric" value={String(monthsOf(model))} onSay={(v) => ((n) => n !== null && onChange({ model: { months: Math.max(1, Math.min(60, Math.round(n))) } }))(readNumber(v))} className="w-12 text-right text-foreground" />
            </label>
          </>
        )}
        {why("add")}
      </div>
    </div>
  );
}
