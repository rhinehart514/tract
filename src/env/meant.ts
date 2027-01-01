// What an agent plainly meant, put right before it's checked. The same few slips cost agents a turn or
// three each time (docs/adr/0058): what an act takes said beside `input` and not in it, words where an
// address goes, one thing where a list goes. Nothing is guessed at: only where a thing was put changes.

import { actOf, canDo } from "./acts.ts";

type Obj = Record<string, unknown>;
const obj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
// A statement's own (../env/index.ts StatementIn), and never an act's.
const OWN = new Set(["id", "space", "is", "act", "on", "input", "why", "for", "spends", "read", "signed"]);

// Signed by a person's own key, it's over exactly what was written, so nothing of it is touched.
export const meant = (raw: unknown): unknown => {
  // What was done names what it was for in words: it's part of what was done.
  if (obj(raw) && raw.is === "did" && typeof raw.for === "string" && /\s/.test(raw.for.trim()) && typeof raw.says === "string") return { ...raw, for: undefined, says: `${raw.says} (for ${raw.for.trim()})`.slice(0, Math.max(raw.says.length, 2000)) };
  if (!obj(raw) || raw.is !== "want" || typeof raw.act !== "string" || raw.signed !== undefined || !actOf(raw.act)) return raw;
  const s: Obj = {};
  const beside: Obj = {};
  for (const [k, v] of Object.entries(raw)) (OWN.has(k) ? s : beside)[k] = v;
  if (s.input !== undefined && !obj(s.input)) return raw;
  const fields = (canDo(raw.act).input?.properties ?? {}) as Obj;
  // An address never has a space in it: words there say why.
  const words: string[] = [];
  for (const k of ["for", "on"])
    if (typeof s[k] === "string" && /\s/.test(s[k].trim())) {
      words.push(s[k].trim());
      s[k] = undefined;
    }
  if (words.length) s.why = [...(typeof s.why === "string" ? [s.why] : []), ...words].join(". ").slice(0, 1000);
  let input: Obj = { ...beside, ...s.input };
  if ("why" in fields && input.why === undefined && typeof s.why === "string") input.why = s.why;
  input = actOf(raw.act)?.reads?.(input) ?? input;
  return Object.keys(input).length || s.input !== undefined ? { ...s, input } : s;
};

// What an act takes, as something to copy: {"rows":[{"ask":"…","says":"…"}]}. Only what it can't do without.
export const shapeOf = (act: string): string => {
  const root = (canDo(act).input ?? {}) as Obj;
  const show = (s: unknown, depth: number): unknown => {
    if (!obj(s) || depth > 5) return "…";
    if (Array.isArray(s.enum)) return s.enum[0];
    if (s.const !== undefined) return s.const;
    const any = (s.anyOf ?? s.oneOf) as unknown[] | undefined;
    if (any) return show(any[0], depth + 1);
    if (s.type === "array") return [show(s.items, depth + 1)];
    if (s.type === "object" || s.properties) return Object.fromEntries(((s.required as string[] | undefined) ?? []).map((k) => [k, show((s.properties as Obj | undefined)?.[k], depth + 1)]));
    return s.type === "number" || s.type === "integer" ? 1 : s.type === "boolean" ? true : "…";
  };
  const need = JSON.stringify(show(root, 0));
  const more = Object.keys((root.properties ?? {}) as Obj).filter((k) => !((root.required as string[] | undefined) ?? []).includes(k));
  return `\`input\` is ${need.length > 400 ? `{${((root.required as string[] | undefined) ?? []).join(", ")}}` : need}${more.length ? `, and it may have ${more.slice(0, 12).join(", ")}` : ""}.`;
};
