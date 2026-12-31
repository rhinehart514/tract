// A form's worth of any JSON Schema: what each field is, and turning what was typed into the input the
// act takes. What it can't draw (a choice between shapes, a list of objects) is typed as JSON, so
// every act can be asked for, however unusual. The server checks it all again.

export type Schema = Record<string, unknown>;
export type Raw = string | boolean | { [k: string]: Raw };
export type Drawn = "text" | "long" | "number" | "yes" | "pick" | "lines" | "several" | "group" | "json";

const object = (v: unknown): Schema | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Schema) : null);

// "#/$defs/Page" is looked up in the schema it came in; a loop stops where it starts to repeat.
export const settle = (s: Schema, root: Schema): Schema => {
  let at = s;
  for (let n = 0; n < 8 && typeof at.$ref === "string" && at.$ref.startsWith("#"); n++) {
    const to = at.$ref.split("/").slice(1).reduce<unknown>((o, k) => object(o)?.[decodeURIComponent(k).replaceAll("~1", "/").replaceAll("~0", "~")], root);
    at = { ...(object(to) ?? {}), ...Object.fromEntries(Object.entries(at).filter(([k]) => k !== "$ref")) };
  }
  // "This or nothing" is drawn as this.
  const choices: unknown[] = Array.isArray(at.anyOf) ? at.anyOf : Array.isArray(at.oneOf) ? at.oneOf : [];
  const some = choices.flatMap((x): Schema[] => ((o) => (o && o.type !== "null" ? [o] : []))(object(x)));
  return some.length === 1 ? { ...at, anyOf: undefined, oneOf: undefined, ...some[0] } : at;
};
const typeOf = (s: Schema): unknown => (Array.isArray(s.type) ? s.type.filter((t) => t !== "null").at(0) : s.type);

// A list picked from a few named things: each one's value and what it's called.
export const optionsOf = (s: Schema): { value: string; label: string }[] => {
  const items = object(s.items);
  const from: unknown[] = Array.isArray(items?.oneOf) ? items.oneOf : Array.isArray(items?.anyOf) ? items.anyOf : [];
  const named = from.flatMap((x) => ((o) => (typeof o?.const === "string" ? [{ value: o.const, label: typeof o.title === "string" ? o.title : o.const }] : []))(object(x)));
  if (named.length === from.length && named.length) return named;
  return Array.isArray(items?.enum) && items.enum.every((x) => typeof x === "string") ? items.enum.map((x: string) => ({ value: x, label: x })) : [];
};
export const drawn = (s: Schema, root: Schema): Drawn => {
  if (Array.isArray(s.enum) && s.enum.every((x) => typeof x === "string" || typeof x === "number")) return "pick";
  const type = typeOf(s);
  if (type === "string") return typeof s.maxLength === "number" && s.maxLength > 200 ? "long" : "text";
  if (type === "number" || type === "integer") return "number";
  if (type === "boolean") return "yes";
  if (type === "array" && optionsOf(s).length) return "several";
  if (type === "array") return typeOf(settle(object(s.items) ?? {}, root)) === "string" ? "lines" : "json";
  return type === "object" && fields(s).length ? "group" : "json";
};
export const fields = (s: Schema): { name: string; schema: Schema; required: boolean }[] => {
  const need = Array.isArray(s.required) ? s.required : [];
  return Object.entries(object(s.properties) ?? {})
    .map(([name, x]) => ({ name, schema: object(x) ?? {}, required: need.includes(name) }))
    // What's needed comes first.
    .sort((a, b) => Number(b.required) - Number(a.required));
};
export const labelOf = (name: string, s: Schema): string => {
  const words = name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();
  return typeof s.title === "string" ? s.title : words.charAt(0).toUpperCase() + words.slice(1);
};

// The one field an act needs, when plain words are all it takes: that act can be asked for by typing.
export const wordsField = (input: Schema | undefined): string | null => {
  const need = input ? fields(input).filter((f) => f.required) : [];
  const [only] = need;
  return only && need.length === 1 && typeOf(settle(only.schema, input ?? {})) === "string" && !Array.isArray(only.schema.enum) ? only.name : null;
};

export const start = (given: Schema, root: Schema): Raw => {
  const s = settle(given, root);
  const how = drawn(s, root);
  if (how === "group") return Object.fromEntries(fields(s).map((f) => [f.name, start(f.schema, root)]));
  if (how === "yes") return s.default === true;
  return s.default === undefined || s.default === null ? "" : typeof s.default === "string" || typeof s.default === "number" ? String(s.default) : JSON.stringify(s.default);
};

// What was typed, in the fields of a form that has changed: whatever still has a place of the same kind stays.
export const carry = (typed: Raw, fresh: Raw): Raw => {
  if (typeof typed === "object" && typeof fresh === "object") return Object.fromEntries(Object.entries(fresh).map(([k, v]) => [k, typed[k] === undefined ? v : carry(typed[k], v)]));
  return typeof typed === typeof fresh ? typed : fresh;
};

// The input, or what's wrong and where ("pack.name"). Left empty and not needed, a field isn't sent.
export const readForm = (given: Schema, root: Schema, raw: Raw, required: boolean, at = ""): { value?: unknown; wrong: Map<string, string> } => {
  const s = settle(given, root);
  const wrong = new Map<string, string>();
  const no = (why: string) => (wrong.set(at, why), { wrong });
  const how = drawn(s, root);
  if (typeof raw === "object") {
    const out: Record<string, unknown> = {};
    for (const f of fields(s)) {
      const r = readForm(f.schema, root, raw[f.name] ?? "", f.required, at ? `${at}.${f.name}` : f.name);
      for (const [k, v] of r.wrong) wrong.set(k, v);
      if (r.value !== undefined) out[f.name] = r.value;
    }
    // An optional group nobody touched is left out, and so is what was missing in it.
    if (!required && !Object.keys(out).length) return { wrong: new Map() };
    return { value: out, wrong };
  }
  if (typeof raw === "boolean") return raw || required || s.default === true ? { value: raw, wrong } : { wrong };
  const text = raw.trim();
  if (!text) return required ? no("This is needed.") : { wrong };
  switch (how) {
    case "number": {
      const n = Number(text.replaceAll(",", ""));
      if (!Number.isFinite(n)) return no("A number goes here.");
      if (typeOf(s) === "integer" && !Number.isInteger(n)) return no("A whole number goes here.");
      if (typeof s.minimum === "number" && n < s.minimum) return no(`${s.minimum} or more.`);
      if (typeof s.maximum === "number" && n > s.maximum) return no(`${s.maximum} or less.`);
      return { value: n, wrong };
    }
    case "pick":
      return { value: (s.enum as unknown[]).find((x) => String(x) === text), wrong };
    case "lines":
    case "several":
      return { value: text.split("\n").map((l) => l.trim()).filter(Boolean), wrong };
    case "json":
    case "group":
      try {
        return { value: JSON.parse(text) as unknown, wrong };
      } catch {
        return no("This isn't valid JSON yet.");
      }
    case "yes":
    case "text":
    case "long":
      if (typeof s.maxLength === "number" && text.length > s.maxLength) return no(`${s.maxLength} characters at most: this is ${text.length}.`);
      if (typeof s.minLength === "number" && text.length < s.minLength) return no(`${s.minLength} characters or more.`);
      return { value: text, wrong };
  }
};
