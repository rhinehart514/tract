// What may be done without asking (docs/adr/0052): the shape of an authority, what it covers, which of
// two wins, and what an outside call reaches. Pure: no Node imports, nothing read from anywhere.

export type Form = "authority" | "allow" | "hand-over";
export interface Authority {
  // The number of the statement a person said yes to.
  seq: number;
  form: Form;
  // Which came first among answers.
  order: number;
  // Who said yes, and when.
  by: string;
  at: string;
  // Where it was asked.
  space: string;
  // Who may use it: by the name an agent gives, or (a yes given ahead) by the key that asked. Null is anyone.
  agents: string[] | null;
  key: string | null;
  // Null is every business.
  where: string[] | null;
  // Acts of Tract's and packs', outside tools, and channels.
  acts: string[];
  tools: { capability: string; tool?: string | undefined }[];
  channels: string[];
  only: Record<string, string>;
  // Forbids instead of allowing.
  never: boolean;
  spend: number | null;
  spendADay: number | null;
  times: number | null;
  per: "day" | "week";
  hours: { from: string; to: string } | null;
  // Monday to Friday only.
  weekdays?: boolean;
  // Days between two messages to one person, across every business.
  apart: number | null;
  // Rules no machine checks: shown as words.
  words: string[];
  until: string;
}

export interface Action {
  space: string;
  act: string;
  input: Record<string, unknown>;
  // The asker's key and name.
  key: string;
  by: string;
  // For an outside call.
  capability?: string;
  tool?: string;
  channel?: string | undefined;
}

export const OUTSIDE = "do-with";

// Whether the agent a person named is this one: "codex" is Codex, and "Claude" is Claude Code and any other Claude.
export const sameAgent = (named: string, by: string): boolean => {
  const [n, b] = [named, by].map((s) => s.trim().toLowerCase().replace(/[\s_-]+/g, " ")) as [string, string];
  return n !== "" && (b === n || b.startsWith(`${n} `));
};

// Whether it speaks about this action at all, whatever its limits say.
export const covers = (a: Authority, x: Action): boolean => {
  if (a.where !== null && !a.where.includes(x.space)) return false;
  if (a.key !== null && a.key !== x.key) return false;
  if (a.agents !== null && !a.agents.some((n) => sameAgent(n, x.by))) return false;
  if (Object.entries(a.only).some(([k, v]) => x.input[k] !== v)) return false;
  // A never that names nothing is never anything.
  const everything = a.never && !a.acts.length && !a.tools.length && !a.channels.length;
  if (everything) return true;
  if (x.act !== OUTSIDE) return a.acts.includes(x.act);
  const tool = a.tools.some((t) => t.capability === x.capability && (t.tool === undefined || t.tool === x.tool));
  const channel = x.channel !== undefined && a.channels.some((c) => c.toLowerCase() === x.channel?.toLowerCase());
  // A yes given ahead for one tool named it in `only`.
  if (a.form === "allow") return a.acts.includes(OUTSIDE) && Boolean(a.only.capability && a.only.tool);
  if (a.never) return tool || channel || a.acts.includes(OUTSIDE);
  if (!a.tools.length && !a.channels.length) return false;
  return (!a.tools.length || tool) && (!a.channels.length || channel);
};

// How narrowly it was drawn: of two that cover an action, the narrower one's limits hold. Yeses given
// ahead for one act are all as narrow as each other, so the newest holds, as it always did.
export const narrowness = (a: Authority): number => {
  if (a.form === "allow") return 3 + (a.acts.includes(OUTSIDE) ? 8 : 2);
  const where = a.where === null ? 0 : a.where.length === 1 ? 3 : 1;
  const what = a.tools.some((t) => t.tool !== undefined) ? 8 : a.tools.length ? 4 : 2;
  return where + what + (a.tools.length && a.channels.length ? 2 : 0) + (a.agents ? 1 : 0) + (Object.keys(a.only).length ? 1 : 0);
};
// Whether everything one allows, the other allows too.
const within = (a: Authority, b: Authority): boolean => {
  const all = <T>(xs: T[] | null, ys: T[] | null, same: (x: T, y: T) => boolean) => ys === null || (xs !== null && xs.every((x) => ys.some((y) => same(x, y))));
  const some = <T>(xs: T[]): T[] | null => (xs.length ? xs : null);
  return (
    all(a.where, b.where, (x, y) => x === y) &&
    all(a.agents, b.agents, (x, y) => sameAgent(y, x)) &&
    (b.key === null || a.key === b.key) &&
    a.acts.every((x) => b.acts.includes(x)) &&
    all(some(a.tools), some(b.tools), (x, y) => x.capability === y.capability && (y.tool === undefined || x.tool === y.tool)) &&
    all(some(a.channels), some(b.channels), (x, y) => x.toLowerCase() === y.toLowerCase()) &&
    Object.entries(b.only).every(([k, v]) => a.only[k] === v)
  );
};
const breadth = (a: Authority): number => a.tools.length + a.channels.length + a.acts.length + (a.where?.length ?? 0) + (a.agents?.length ?? 0);
// One drawn wholly inside another always comes before it, however new the wider one is. Between two that
// only overlap, the more exact, then the shorter; the newest only settles two drawn the same.
export const narrowest = <T extends Authority>(of: T[]): T | undefined => {
  const drawn = (a: T) => a.form === "authority";
  const left = of.filter((a) => !of.some((b) => b !== a && drawn(a) && drawn(b) && within(b, a) && !within(a, b)));
  return left.sort((a, b) => narrowness(b) - narrowness(a) || (drawn(a) && drawn(b) ? breadth(a) - breadth(b) : 0) || b.order - a.order)[0];
};

export const atWeekend = (now: Date): boolean => now.getDay() === 0 || now.getDay() === 6;
export const inHours = (h: { from: string; to: string }, now: Date): boolean => {
  const t = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return h.from <= h.to ? t >= h.from && t < h.to : t >= h.from || t < h.to;
};

// ---- what an outside call reaches

// What a connected tool's input means, declared when it's connected and read by the person then.
export interface Mapping {
  channel: string;
  // Parts of the input, like "to" or "body.to".
  to?: string[] | undefined;
  says?: string[] | undefined;
  // Parts that reach nobody and say nothing.
  other?: string[] | undefined;
  cost?: { each: number } | { in: string } | undefined;
  undo?: string | undefined;
}

// ---- who's reached

// Characters nobody sees, which would otherwise make one address read as another.
const UNSEEN = /\p{Cf}/gu;
const EMAILS = /[^\s<>(),;:"'[\]]+@[^\s<>(),;:"'[\]@]+\.[^\s<>(),;:"'[\]@]+/gu;
const NUMBER = /^\+?[\d\s().-]{7,}$/;
const NUMBERS = /(?<![\w.])\+?\(?\d[\d ().-]{8,}\d(?!\w)/g;
// One person the one way: lower case, no +tag, no trailing dot.
const email = (s: string): string => {
  const [local = "", domain = ""] = s.toLowerCase().split("@");
  return `${local.split("+")[0] || local}@${domain.replace(/\.+$/, "")}`;
};
// A number as the world dials it. Ten digits with no country is taken as North American.
const phone = (s: string): string => {
  const d = s.replace(/\D/g, "");
  if (s.trim().startsWith("+")) return `+${d}`;
  if (d.startsWith("00")) return `+${d.slice(2)}`;
  return d.length === 10 ? `+1${d}` : d.length === 11 && d.startsWith("1") ? `+${d}` : d;
};
// Every address and number anywhere in some words.
export const mentioned = (value: unknown): string[] =>
  strings(value).flatMap((raw) => {
    const s = raw.normalize("NFKC").replace(UNSEEN, "");
    return [...(s.match(EMAILS) ?? []).map(email), ...(s.replace(EMAILS, " ").match(NUMBERS) ?? []).filter((n) => n.replace(/\D/g, "").length <= 15).map(phone)];
  });

// Who a "to" part names, every one of them, and whether it can be told for certain that that's all.
export const recipientsIn = (raw: string): { to: string[]; clear: boolean } => {
  let clear = !new RegExp(UNSEEN.source, "u").test(raw);
  const to: string[] = [];
  // A list, split outside quotes, so "Doe, Jane" <j@x.co> stays one.
  for (const piece of raw.normalize("NFKC").replace(UNSEEN, "").split(/[,;](?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
    const part = piece.trim().replace(/^(mailto|tel|sms|whatsapp):/i, "").trim();
    if (!part) continue;
    const found: string[] = part.match(EMAILS) ?? [];
    if (found.length) {
      to.push(...found.map(email));
      // One address, bare or behind a name. Anything else beside it could be read by the tool as more.
      const one = found.length === 1 ? (found[0] as string) : "";
      const named = part.endsWith(">") && part.includes("<") && part.slice(part.lastIndexOf("<") + 1, -1).trim() === one && !/[<>@]/.test(part.slice(0, part.lastIndexOf("<")));
      if (!one || (part !== one && part !== `<${one}>` && !named)) {
        clear = false;
        to.push(...mentioned(part.replace(EMAILS, " ")));
      }
    } else if (NUMBER.test(part) && part.replace(/\D/g, "").length <= 15) to.push(phone(part));
    // A handle or an id: one word.
    else if (/^[^\s@<>]+$/.test(part) || /^@[^\s@<>]+$/.test(part)) to.push(part.toLowerCase().replace(/\.+$/, ""));
    else {
      clear = false;
      to.push(part.toLowerCase(), ...mentioned(part));
    }
  }
  return { to, clear };
};

const at = (input: unknown, path: string): unknown => path.split(".").reduce<unknown>((v, k) => (typeof v === "object" && v !== null ? (v as Record<string, unknown>)[k] : undefined), input);
const strings = (v: unknown): string[] => (typeof v === "string" ? [v] : typeof v === "number" ? [String(v)] : typeof v === "object" && v !== null ? Object.values(v).flatMap(strings) : []);
// The same, leaving out a person's name where their address sits beside it.
const reached = (v: unknown): string[] => {
  if (typeof v !== "object" || v === null) return strings(v);
  if (Array.isArray(v)) return v.flatMap(reached);
  const has = ["email", "address", "phone", "number"].some((k) => k in v);
  return Object.entries(v).flatMap(([k, x]) => (has && /^(display_?)?name$/i.test(k) && typeof x === "string" && !x.includes("@") ? [] : reached(x)));
};
// A cost is a number above nothing. Blank, false or zero would slip under any limit, so it's not known.
const amount = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\s*(\d+(\.\d*)?|\.\d+)\s*$/.test(v) ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};
// Every part of the input that holds something, by its path. A list counts as its own name.
const leaves = (v: unknown, path: string): string[] => {
  if (Array.isArray(v)) return v.flatMap((x) => leaves(x, path));
  if (typeof v === "object" && v !== null) return Object.entries(v).flatMap(([k, x]) => leaves(x, path ? `${path}.${k}` : k));
  return v === undefined || v === null || v === "" ? [] : [path];
};

export interface Reach {
  channel: string;
  to: string[];
  content: string;
  // Who it reaches can't be told for certain: nobody was declared, or nobody is in it.
  blind: boolean;
  // Values that name someone in a way that can't be read for certain.
  unclear: string[];
  // Addresses and numbers found in parts nobody declared.
  strays: string[];
  // Parts of the input nobody declared: any of them could be another recipient.
  unmapped: string[];
  // Null: nothing says what it costs.
  cost: number | null;
}
export const reachOf = (m: Mapping, input: Record<string, unknown>): Reach => {
  const read = (m.to ?? []).flatMap((p) => reached(at(input, p))).map((v) => ({ v, ...recipientsIn(v) }));
  const to = [...new Set(read.flatMap((r) => r.to))].sort();
  const declared = [...(m.to ?? []), ...(m.says ?? []), ...(m.other ?? []), ...(m.cost && "in" in m.cost ? [m.cost.in] : [])];
  const unmapped = [...new Set(leaves(input, "").filter((l) => !declared.some((d) => l === d || l.startsWith(`${d}.`))))];
  return {
    channel: m.channel.toLowerCase(),
    to,
    content: (m.says ?? []).flatMap((p) => strings(at(input, p))).join("\n").trim(),
    blind: Boolean(m.to?.length) && !to.length,
    unclear: read.filter((r) => !r.clear).map((r) => r.v),
    strays: unmapped.flatMap((p) => mentioned(at(input, p) ?? input[p])),
    unmapped,
    cost: !m.cost ? null : "each" in m.cost ? m.cost.each : amount(at(input, m.cost.in)),
  };
};
// The same words, however they were spaced.
export const sameWords = (s: string): string => s.replace(/\s+/g, " ").trim().toLowerCase();
