// A form drawn from an act's JSON Schema, so an act nobody here has heard of can be asked for.

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { drawn, fields, labelOf, optionsOf, settle, type Raw, type Schema } from "./schema.ts";

export function Field({ name, given, root, required, raw, onRaw, wrong, at }: { name: string; given: Schema; root: Schema; required: boolean; raw: Raw; onRaw: (r: Raw) => void; wrong: Map<string, string>; at: string }) {
  const id = useId();
  const s = settle(given, root);
  const how = drawn(s, root);
  const label = labelOf(name || "What to send", s);
  const help = typeof s.description === "string" ? s.description : how === "lines" ? "One on each line" : how === "json" ? "As JSON" : "";
  const bad = wrong.get(at);
  if (how === "group" && typeof raw === "object") {
    // A pick with one thing in it isn't a choice: it was filled in by whatever offered the act, so it's
    // sent as it is and never shown.
    const inside = fields(s).filter((f) => !(f.required && f.schema.enum && (f.schema.enum as unknown[]).length === 1 && f.schema.default !== undefined)).map((f) => <Field key={f.name} name={f.name} given={f.schema} root={root} required={f.required} raw={raw[f.name] ?? ""} onRaw={(r) => onRaw({ ...raw, [f.name]: r })} wrong={wrong} at={at ? `${at}.${f.name}` : f.name} />);
    // The form itself is a group with no name of its own.
    if (!name) return <div className="space-y-3">{inside}</div>;
    return (
      <fieldset className="space-y-3">
        <legend className="pb-2 text-sm font-medium text-foreground">{label}</legend>
        {inside}
      </fieldset>
    );
  }
  const described = [help && `${id}h`, bad && `${id}b`].filter(Boolean).join(" ") || undefined;
  const shared = { id, "aria-describedby": described, "aria-invalid": bad ? true : undefined, "aria-required": required || undefined };
  const value = typeof raw === "string" ? raw : "";
  const helped = help && <p id={`${id}h`} className="text-xs text-muted-foreground">{help}</p>;
  const said = bad && <p id={`${id}b`} className="text-xs text-destructive">{bad}</p>;
  if (how === "yes")
    return (
      <div className="flex items-start gap-2.5 pointer-coarse:py-2">
        <input type="checkbox" {...shared} aria-required={undefined} checked={raw === true} onChange={(e) => onRaw(e.target.checked)} className="mt-0.5 size-4 accent-foreground pointer-coarse:size-6" />
        <div>
          <label htmlFor={id} className="text-sm text-foreground">{label}</label>
          {helped}
        </div>
      </div>
    );
  if (how === "several") {
    // Kept as lines, in the order they're offered.
    const picked = new Set(value.split("\n").filter(Boolean));
    const options = optionsOf(s);
    return (
      <fieldset aria-describedby={described} className="space-y-1">
        <legend className="text-sm text-foreground">
          {label}
          {!required && <span className="text-muted-foreground"> (if you like)</span>}
        </legend>
        {helped}
        {options.map((o, i) => (
          <label key={o.value} className="flex items-start gap-2.5 py-0.5 text-sm text-foreground pointer-coarse:py-2">
            <input type="checkbox" id={i ? undefined : id} checked={picked.has(o.value)} onChange={(e) => onRaw(options.filter((x) => (x.value === o.value ? e.target.checked : picked.has(x.value))).map((x) => x.value).join("\n"))} className="mt-0.5 size-4 accent-foreground pointer-coarse:size-6" />
            {o.label}
          </label>
        ))}
        {said}
      </fieldset>
    );
  }
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm text-foreground">
        {label}
        {!required && <span className="text-muted-foreground"> (if you like)</span>}
      </label>
      {helped}
      {how === "pick" ? (
        <select {...shared} value={value} onChange={(e) => onRaw(e.target.value)} className="h-10 w-full rounded-tile bg-surface px-3 text-sm text-foreground ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/50 aria-invalid:ring-destructive pointer-coarse:h-11">
          <option value="">{required ? "Choose one" : "Not said"}</option>
          {(s.enum as (string | number)[]).map((x) => <option key={x} value={String(x)}>{x}</option>)}
        </select>
      ) : how === "text" || how === "number" ? (
        <Input {...shared} type="text" inputMode={how === "number" ? "decimal" : undefined} value={value} onChange={(e) => onRaw(e.target.value)} className="pointer-coarse:h-11" />
      ) : (
        <Textarea {...shared} value={value} spellCheck={how !== "json"} onChange={(e) => onRaw(e.target.value)} className={cn("min-h-20 aria-invalid:ring-destructive", how === "json" && "font-mono text-xs")} />
      )}
      {said}
    </div>
  );
}
