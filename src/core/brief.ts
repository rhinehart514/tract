// What any surface comes to in a line, and what in it may never be put out of sight (docs/adr/0045).
// Every kind of surface answers this the same way, so a glance at a business, a folded card, a terminal
// and an agent all read one thing, and a new kind of surface has all three depths without drawing them.
// Pure, and the server and the app both run it.

import { ModelError, ready, run } from "./model.ts";
import { readOffer, setOf, tally } from "./offer.ts";
import type { Query, Surface } from "./workspace.ts";

// As much of a thing as this needs to know.
export interface Told {
  at: string;
  kind: string;
  name: string;
  says: string;
  day?: string | undefined;
  state?: { id: string; label: string; tone: string } | undefined;
  values?: { id: string; label: string; value: number | string | null; unit?: string | undefined }[] | undefined;
  waits?: unknown;
}
// Why something stays in sight: a decision, a failure, a day that's coming, or a guess a decision rests on.
export type Why = "yes" | "failed" | "due" | "unsure";
export interface Must {
  why: Why;
  says: string;
  at?: string;
}
export interface Brief {
  says: string;
  must: Must[];
  // Nothing in it needs anyone now, so it can fold itself.
  quiet: boolean;
  // The work an agent is at now, by address, so one shown twice is counted once.
  working: string[];
}

const AT_WORK = new Set(["running", "open", "queued"]);
const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const count = (n: number): string => n.toLocaleString("en-US");
const of = (n: number, one: string, more = `${one}s`): string => `${count(n)} ${n === 1 ? one : more}`;
const sentence = (parts: string[]): string => ((s) => (s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : ""))(parts.filter(Boolean).join(", "));
const NOUN: Record<string, [string, string]> = { idea: ["idea", "ideas"], goal: ["goal", "goals"], flow: ["loop", "loops"], work: ["piece of work", "pieces of work"], page: ["page", "pages"], evidence: ["piece of evidence", "pieces of evidence"], person: ["person", "people"], item: ["row", "rows"], product: ["business", "businesses"], version: ["version", "versions"] };
const nounOf = (q: Query | undefined, things: Told[], total: number): string => {
  const kind = q?.kind ?? (new Set(things.map((t) => t.kind)).size === 1 ? things[0]?.kind : undefined);
  const [one, more] = NOUN[kind ?? ""] ?? ["thing", "things"];
  return of(total, one, more);
};
// The two states most of them are in, by name: "3 backed, 1 being tried".
const states = (things: Told[]): string[] => {
  const by = new Map<string, number>();
  for (const t of things) if (t.state) by.set(t.state.label, (by.get(t.state.label) ?? 0) + 1);
  return by.size > 6 ? [] : [...by].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([label, n]) => `${count(n)} ${label.charAt(0).toLowerCase()}${label.slice(1)}`);
};
const spent = (things: Told[]): number => Math.round(things.reduce((n, t) => n + ((v) => (typeof v === "number" ? v : 0))(t.values?.find((x) => x.id === "cost")?.value), 0) * 100) / 100;
const money = (n: number, unit = "$"): string => `${unit}${n.toLocaleString("en-US", { maximumFractionDigits: n < 100 ? 2 : 0 })}`;

const SOON = 7;
// A run that failed days ago and nobody touched since isn't waiting on anyone.
const STALE = 3;
const plus = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
// The last day something runs for, when that's close: it stops then unless somebody says more.
const endOf = (t: Told, today: string): string | null => {
  const v = t.values?.find((x) => x.id === "until")?.value;
  if (typeof v !== "string" || !v || t.state?.tone === "quiet" || t.state?.tone === "bad") return null;
  const at = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : `${v} UTC`);
  const day = Number.isNaN(at) ? "" : new Date(at).toISOString().slice(0, 10);
  return day >= today && day <= plus(today, SOON) ? day : null;
};
// The same for every kind: what needs a yes, what failed, what's due.
const mustOf = (things: Told[], today: string): Must[] =>
  things.flatMap((t): Must[] =>
    t.waits || t.state?.id === "post" ? [{ why: "yes", says: t.name, at: t.at }]
    : t.state?.tone === "bad" && t.kind !== "page" && !(t.kind === "work" && (t.day ?? today) < plus(today, -STALE)) ? [{ why: "failed", says: `${t.name}: ${t.state.label.charAt(0).toLowerCase()}${t.state.label.slice(1)}`, at: t.at }]
    : t.kind !== "item" && t.day !== undefined && t.day >= today && t.day <= plus(today, SOON) && t.day !== today ? [{ why: "due", says: `${t.name}, ${t.day}`, at: t.at }]
    : ((end) => (end ? [{ why: "due" as const, says: `${t.name}: ends ${end === today ? "today" : end}`, at: t.at }] : []))(endOf(t, today)),
  );

// `things`: everything it's of, not only what it draws, or something that needs a person could go unsaid.
export const briefOf = (s: Surface, things: Told[], total: number, today: string, tells = ""): Brief => ({ ...saysOf(s, things, total, today, tells), working: things.filter((t) => t.kind === "work" && t.state?.id === "running").map((t) => t.at) });
const saysOf = (s: Surface, things: Told[], total: number, today: string, tells: string): Omit<Brief, "working"> => {
  const all = Math.max(total, things.length);
  const must = mustOf(things, today);
  switch (s.shows) {
    case "run": {
      const on = things.filter((t) => t.state?.id === "running").length;
      const open = things.filter((t) => AT_WORK.has(t.state?.id ?? "")).length - on;
      const held = things.filter((t) => t.state?.id === "paused").length;
      const done = things.filter((t) => t.state?.id === "done").length;
      const cost = spent(things);
      return { says: all ? `${sentence([on ? `${count(on)} working` : "", open ? `${count(open)} waiting to start` : "", held ? `${count(held)} paused` : "", done ? `${count(done)} finished` : ""]) || "Nothing at work"}${cost ? `. ${money(cost)} spent` : ""}.` : "Nobody is working.", must, quiet: !on && !open && !held && !must.length };
    }
    case "compare": {
      const names = new Map([...(s.options ?? []).map((o) => [o.id, o.name] as const), ...things.map((t) => [t.at, t.name] as const)]);
      const picked = s.pick ? names.get(s.pick) : undefined;
      return { says: picked ? `Picked ${picked} of ${count(names.size)}.` : names.size ? `${of(names.size, "option")}, none picked yet.` : "Nothing to compare yet.", must, quiet: false };
    }
    case "model": {
      if (!s.model) return { says: "No numbers yet.", must, quiet: false };
      const guessed = s.model.inputs.filter((i) => !i.from).length;
      const unsure: Must[] = guessed && s.model.goal ? [{ why: "unsure", says: `${count(guessed)} of its ${count(s.model.inputs.length)} numbers ${guessed === 1 ? "is a guess" : "are guesses"}` }] : [];
      try {
        const m = ready(s.model);
        const g = s.model.goal;
        const out = s.model.outputs.find((o) => o.id === g?.out) ?? s.model.outputs[0];
        const got = out ? run(m)[out.id]?.at(-1) : undefined;
        if (!out || got === undefined) return { says: "No result yet.", must: [...must, ...unsure], quiet: false };
        const say = (n: number) => (out.unit && /^[$€£]$/.test(out.unit) ? money(n, out.unit) : `${n.toLocaleString("en-US", { maximumFractionDigits: 1 })}${out.unit === "%" ? "%" : ""}`);
        const there = g ? (g.under ? got <= g.at : got >= g.at) : null;
        return { says: `${out.name} ${say(got)}${s.model.months > 1 ? ` in month ${s.model.months}` : ""}${g ? `, ${there ? "past" : "short of"} the goal of ${say(g.at)}` : ""}.`, must: [...must, ...unsure], quiet: false };
      } catch (e) {
        if (!(e instanceof ModelError)) throw e;
        return { says: "It doesn't add up yet.", must: [{ why: "failed", says: e.message }, ...must], quiet: false };
      }
    }
    case "offer": {
      if (!s.offer || !s.model) return { says: "No offer yet.", must, quiet: false };
      try {
        const t = tally(readOffer(s.offer, s.model), setOf(s.model, s.pick), things);
        const way = s.model.cases?.find((c) => c.id === s.pick)?.name;
        return { says: `${way ? `${way}: pays` : "Pays"} off for ${count(t.yes)} of ${count(things.length)}${t.unknown ? `, ${count(t.unknown)} can't be told yet` : ""}.`, must, quiet: false };
      } catch (e) {
        if (!(e instanceof ModelError)) throw e;
        return { says: "It doesn't add up yet.", must: [{ why: "failed", says: e.message }, ...must], quiet: false };
      }
    }
    case "document": {
      const words = (s.text ?? "").replace(/\[\[[^\]]*\]\]/g, "").split("\n").map((l) => l.replace(/^[#>\s*-]+/, "").replace(/[*_`]/g, "").trim()).filter(Boolean);
      const first = words.find((l) => l !== s.name);
      return { says: s.says ?? (first ? clip(first, 140) : words.length ? of(words.length, "line") : "Empty."), must, quiet: false };
    }
    case "proof": {
      const v = (id: string) => ((x) => (typeof x === "number" ? x : 0))(things[0]?.values?.find((y) => y.id === id)?.value);
      const [yes, no] = [v("for"), v("against")];
      return { says: yes || no ? `${of(yes, "page")} for it, ${count(no)} against.` : "Nothing backs it yet.", must: yes || no ? must : [...must, { why: "unsure", says: "Nothing backs it yet" }], quiet: false };
    }
    case "preview":
      return { says: s.says ?? things[0]?.name ?? (s.url ? s.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") : "A page, before anyone else sees it."), must, quiet: false };
    case "system":
      return { says: s.says ?? things[0]?.says ?? "How it works.", must, quiet: false };
    case "made":
      return { says: s.says ?? "Something to use.", must, quiet: false };
    case "loop":
      return { says: things[0] ? (things[0].state ? `${things[0].state.label}. ${things[0].says}` : things[0].says) : "Nothing runs yet.", must, quiet: false };
    case "list":
    case "canvas": {
      if (s.look?.kind === "waiting") {
        // A yes to give and something only they can finish are counted apart, as the rail counts them.
        const yours = must.length ? all - must.length : 0;
        const n = all - yours;
        return { says: all ? `${of(n, "thing")} ${n === 1 ? "waits" : "wait"} on you${yours ? `, ${count(yours)} more to finish` : ""}.` : "Nothing waits on you.", must: must.length ? must : things.map((t) => ({ why: "yes" as const, says: t.name, at: t.at })), quiet: !all };
      }
      const notes = s.notes?.length ?? 0;
      if (tells) return { says: tells, must, quiet: false };
      if (!all && !notes) return { says: s.look?.kind === "flow" ? "Nothing runs by itself yet." : "Nothing here yet.", must, quiet: s.look !== undefined };
      return { says: `${sentence([all ? nounOf(s.look, things, all) : "", ...states(things), notes ? of(notes, "note") : ""])}.`, must, quiet: false };
    }
  }
};

// Out of the way when nothing in it needs anyone, unless somebody said how they want it.
export const foldsOf = (s: Surface, b: Brief): boolean => s.fold ?? b.quiet;

// The whole of it in one breath: "3 agents working · 1 waits on you".
export interface Glance {
  working: number;
  yes: number;
  failed: number;
  says: string;
}
export const glanceOf = (all: { surface: Surface; brief: Brief }[]): Glance => {
  const working = new Set(all.flatMap((x) => x.brief.working)).size;
  const musts = new Map(all.flatMap((x) => x.brief.must.map((m) => [m.at ?? `${x.surface.id} ${m.says}`, m] as const)));
  const n = (why: Why) => [...musts.values()].filter((m) => m.why === why).length;
  const [yes, failed] = [n("yes"), n("failed")];
  return { working, yes, failed, says: [working ? `${of(working, "agent")} working` : "", yes ? `${count(yes)} ${yes === 1 ? "waits" : "wait"} on you` : "", failed ? `${count(failed)} failed` : ""].filter(Boolean).join(" · ") };
};
