// What somebody typed that Tract can do itself, here and now: change a number, take a card away, go
// somewhere, stop an agent. It's done at once and undone with one press, so nothing this plain waits for
// an agent. Pure: it says what would change; Environment.tsx does it. How it reads is held by tests.

import { amount, type Input } from "../../../src/core/model.ts";
import { newIdIn, type Op, type Surface, type Workspace } from "../../../src/core/workspace.ts";
import type { Address } from "../../../src/protocol/types.ts";
import { tryOf, tryPatch } from "./surfaces/Model.data.ts";

export interface Here {
  surfaces: Surface[];
  // The surface the keyboard is in, or the one picked: what "this" is.
  active: string | null;
  businesses: { at: Address; name: string }[];
  working: { at: Address; name: string; by: string; can: string[] }[];
}
export interface Do {
  is: "do";
  // What will happen, in full: "Price of a cake: $42 to $60".
  says: string;
  ops?: Op[];
  // The surface to bring into sight, or to fill the screen with (null leaves full screen).
  show?: string;
  fill?: string | null;
  take?: string;
  undo?: true;
  hash?: string;
  to?: Address;
  acts?: { act: string; on: Address }[];
}

const DULL = new Set("a an the of to at in on for my our your this that it its is be we i us they each every all and or with by per me one 100 card surface section panel box thing".split(" "));
// Different words for the same sort of number.
const SAME = [["price", "charge", "sell", "fee"], ["leave", "churn", "cancel", "quit", "lose"], ["join", "convert", "subscribe", "conversion", "signup"], ["people", "visit", "visitor", "traffic", "reach"], ["cost", "spend", "expense"], ["agent", "run", "work"]];
const stem = (w: string): string => {
  let s = w.toLowerCase().replace(/['’]s$/, "");
  s = s.length > 4 ? s.replace(/(ing|ed|es)$/, "") : s;
  s = s.replace(/s$/, "").replace(/e$/, "");
  return s;
};
const GROUPS = SAME.map((g) => g.map(stem));
export const wordsOf = (s: string): string[] => [...new Set((s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).filter((w) => !DULL.has(w)).map(stem).map((w) => GROUPS.find((g) => g.includes(w))?.[0] ?? w).filter(Boolean))];

// The ones whose names those words say best: every one that ties, nothing when none is said.
const named = <T>(all: T[], name: (x: T) => string, said: string, whole = false): T[] => {
  const words = wordsOf(said);
  if (!words.length) return [];
  const scored = all.map((x) => {
    const own = wordsOf(name(x));
    const hit = words.filter((w) => own.includes(w)).length;
    return { x, hit, spare: own.length - hit };
  });
  const fit = scored.filter((s) => s.hit > 0 && (!whole || s.hit === words.length));
  const best = Math.max(0, ...fit.map((s) => s.hit));
  const near = fit.filter((s) => s.hit === best);
  const tight = Math.min(...near.map((s) => s.spare));
  // Said by its whole name, it's that one.
  return (tight === 0 ? near.filter((s) => s.spare === 0) : near).map((s) => s.x);
};
const KIND_WORDS: [RegExp, Surface["shows"]][] = [[/^(comparison|table)$/, "compare"], [/^(numbers?|model|calculator)$/, "model"], [/^(notes?|page of notes|doc|document)$/, "document"], [/^(canvas|board|ideas)$/, "canvas"], [/^(agents?|runs?)$/, "run"], [/^(preview|page)$/, "preview"], [/^list$/, "list"], [/^(loop|flow)$/, "loop"], [/^(tool|app)$/, "made"]];
// What stands with nothing in it yet; the rest needs something to show first.
const BLANKS: Partial<Record<Surface["shows"], { name: string; more: Partial<Surface> }>> = {
  canvas: { name: "Ideas laid out", more: { look: { kind: "idea", limit: 60 } } },
  compare: { name: "Comparison", more: { options: [], rows: [] } },
  document: { name: "Page of notes", more: { text: "" } },
  list: { name: "List", more: { look: { kind: "waiting", limit: 50 } } },
  run: { name: "Agents at work", more: { look: { kind: "work", limit: 30 } } },
  model: { name: "Numbers to play with", more: { model: { months: 12, inputs: [{ id: "people", name: "People a month", value: 1000 }, { id: "buy", name: "Buy, of every 100", value: 2, min: 0, max: 20, unit: "%" }, { id: "price", name: "Price", value: 20, unit: "$" }], outputs: [{ id: "revenue", name: "Comes in a month", is: "people * buy / 100 * price", unit: "$" }] } } },
};
const blankOf = (said: string, h: Pick<Here, "surfaces">): Surface | null => {
  const shows = KIND_WORDS.find(([w]) => w.test(said))?.[1];
  const blank = shows ? BLANKS[shows] : undefined;
  if (!shows || !blank) return null;
  const bench: Workspace = { id: "", name: "", goal: "", away: false, from: null, n: 0, surfaces: h.surfaces };
  return { id: newIdIn(bench, blank.name), shows, name: blank.name, ...blank.more };
};
export const surfacesIn = (said: string, h: Pick<Here, "surfaces" | "active">): Surface[] => {
  const s = said.trim().toLowerCase().replace(/^(the|my|our)\s+/, "").replace(/\s+(card|surface|section|panel|box)$/, "");
  if (!s) return [];
  if (/^(this|it|that|this one|that one)$/.test(s)) return h.surfaces.filter((x) => x.id === h.active);
  const by = named(h.surfaces, (x) => x.name, s, true);
  if (by.length) return by;
  const kind = KIND_WORDS.find(([w]) => w.test(s))?.[1];
  return kind ? h.surfaces.filter((x) => x.shows === kind) : [];
};

// ---- a number

const NUMBER = /(-?)\$?\s?(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(k\b|m\b|%|percent\b|per cent\b)?/gi;
const numbersIn = (s: string) => [...s.matchAll(NUMBER)].map((m) => ({ at: m.index, end: m.index + m[0].length, n: Number(`${m[1]}${(m[2] ?? "").replace(/,/g, "")}`) * (/^k$/i.test(m[3] ?? "") ? 1000 : /^m$/i.test(m[3] ?? "") ? 1e6 : 1), percent: /^(%|per)/i.test(m[3] ?? "") }));
const TIMES: [RegExp, number][] = [[/\b(double[ds]?|twice( as (many|much))?|two times|2x)\b/, 2], [/\b(triple[ds]?|three times|3x)\b/, 3], [/\b(half( as (many|much))?|halve[ds]?|cut in half)\b/, 0.5], [/\b(nobody|no ?one|none|zero)\b/, 0]];
const UP = /\b(raise|raised|increase[ds]?|bump(ed)?|up|more|higher|extra|add)\b/;
const DOWN = /\b(lower(ed)?|decrease[ds]?|reduce[ds]?|cut|drop(ped)?|down|less|fewer|cheaper)\b/;
// A sentence that asks for a number to be something, rather than one that happens to hold a number.
const ASKS = /^(what (if|happens if|would happen if|about)|suppose|say|imagine|assume|try|set|make|change|put|move|let|raise|increase|bump|lower|decrease|reduce|cut|drop|double|triple|halve|charge|with)\b/;
const tidy = (n: number): number => Number(n.toPrecision(6));

const numberIn = (text: string, h: Here): Do[] => {
  const low = text.toLowerCase().replace(/(\d)\s+(?:of|out of|in)\s+(?:every\s+|each\s+)?(?:100|hundred)\b/g, "$1");
  const models = [...h.surfaces].filter((s) => s.shows === "model" && s.model).sort((a, b) => Number(b.id === h.active) - Number(a.id === h.active));
  if (!models.length || low.length > 100) return [];
  const times = TIMES.find(([w]) => w.test(low));
  const all = numbersIn(times ? low.replace(times[0], " ") : low);
  // "price 55", "price = $55"
  const bare = /^[\p{L} ]{2,40}?(\s*(=|:|to|at|is)\s*|\s+)\$?[\d.,]+\s*(%|k)?$/u.test(low) && !/^(add|write|send|find|get|compare|post|call|email|explore|give|show|look|draft)\b/.test(low);
  if (!ASKS.test(low) && !bare) return [];
  // The number they mean is the one it goes "to"; else the last said.
  const to = /\b(?:to|at|was|were|is|=|by)\s+(?=\$?[\d.])/g;
  const after = [...low.matchAll(to)].at(-1);
  const n = (after && all.find((x) => x.at >= after.index + after[0].length - 1)) ?? all.at(-1);
  if (!n && !times) return [];
  const about = low
    .replace(ASKS, " ")
    .replace(NUMBER, " ")
    .replace(times?.[0] ?? /$^/, " ")
    .replace(/\b(from|dollars?|bucks|percent|more|less|fewer|higher|lower|up|down|only|just|was|were|had|got|people pay|pay|each)\b/g, (w) => (/pay/.test(w) ? " price " : " "));
  const by = /\bby\s+\$?[\d.]/.test(low) || (n !== undefined && /\b(more|less|fewer|higher|cheaper|extra)\b/.test(low) && !/\b(to|than)\s+\$?[\d.]/.test(low));
  const set = (x: Input, now: number): number | null => {
    if (times && !n) return tidy(now * times[1]);
    if (!n) return null;
    const sign = DOWN.test(low) ? -1 : UP.test(low) ? 1 : 0;
    if (by && sign) return tidy(n.percent && x.unit !== "%" ? now * (1 + (sign * n.n) / 100) : now + sign * n.n);
    return n.n;
  };
  const inputs = models.flatMap((s) => (s.model?.inputs ?? []).map((x) => ({ s, x })));
  return named(inputs, ({ x }) => `${x.name} ${/^[a-z]{3,}$/i.test(x.id) ? x.id : ""}`, about)
    .slice(0, 3)
    .flatMap(({ s, x }): Do[] => {
      const m = s.model;
      if (!m) return [];
      const trying = tryOf(m);
      const now = trying[x.id] ?? x.value;
      const v = set(x, now);
      if (v === null || !Number.isFinite(v) || v === now || (x.unit === "%" && (v < 0 || v > 100)) || (v < 0 && (x.min ?? 0) >= 0)) return [];
      return [{ is: "do", says: `${x.name}: ${amount(now, x.unit)} to ${amount(v, x.unit)}`, ops: [{ set: { id: s.id, ...tryPatch(m, { ...trying, [x.id]: v }) } }], show: s.id }];
    });
};

// ---- everything else

export const doIn = (text: string, h: Here): Do[] => {
  const said = text.trim().replace(/^((please|can you|could you|would you|now|ok|okay|hey|just|let's|lets)[\s,]+)+/i, "").replace(/[.!?\s]+$/, "").replace(/\s+please$/i, "");
  const low = said.toLowerCase();
  if (!low || low.length > 200 || low.includes("\n")) return [];
  let m: RegExpExecArray | null;

  if (/^(undo( (that|it|this|the last( (change|one|thing))?|my last( change)?))?|(take|put) (that|it) back|go back one|revert( (that|it|this))?|never ?mind( that)?)$/.test(low)) return [{ is: "do", says: "Undo your last change", undo: true }];

  // Only where that's all that was asked: "what's waiting and what's overdue" asks for both.
  if (!/\b(and|plus)\b|,/.test(low) && (/^(what('?s| is| are)?|show me( what('?s| is))?|see( what('?s| is))?|anything|is anything) (.* )?(waiting|needs? (me|my|a yes)|(for me )?to (decide|approve|answer|read))\b/.test(low) || /^(approvals?|decisions|waiting on me)$/.test(low))) {
    const s = h.surfaces.find((x) => x.look?.kind === "waiting");
    return [{ is: "do", says: "Show what's waiting on you", ...(s ? { show: s.id } : { hash: "#/waiting" }) }];
  }

  if (/^(leave|exit|close|stop) full ?screen$|^(minimi[sz]e|shrink)( (it|this))?$/.test(low)) return [{ is: "do", says: "Leave full screen", fill: null }];
  m = /^(?:full ?screen|fill the screen with|maximi[sz]e|expand|enlarge|focus on)(?:\s+(.+))?$/.exec(low) ?? /^(?:make|show|open|put)\s+(.+?)\s+(?:in )?full ?screen$/.exec(low);
  if (m) return surfacesIn(m[1] ?? "this", h).slice(0, 4).map((s) => ({ is: "do", says: `Full screen: ${s.name}`, fill: s.id }));
  m = /^make (.+?) (bigger|larger|wider|taller|smaller|narrower|shorter)$/.exec(low);
  if (m && surfacesIn(m[1] ?? "", h).length) {
    const how = m[2] ?? "";
    const by = /bigger|larger|wider|taller/.test(how) ? 1 : -1;
    return surfacesIn(m[1] ?? "", h).slice(0, 3).map((s) => ({ is: "do", says: `Make ${s.name} ${how}`, show: s.id, ops: [{ set: { id: s.id, ...(/taller|shorter/.test(how) ? {} : { w: Math.max(2, Math.min(12, (s.w ?? 6) + 3 * by)) }), ...(/wider|narrower/.test(how) ? {} : { h: Math.max(2, Math.min(24, (s.h ?? 5) + 2 * by)) }) } }] }));
  }

  // An agent at work. Only what it can be told right now is offered.
  m = /^(stop|cancel|kill|pause|hold|halt|resume|continue|carry on|restart)(?: with)?(?:\s+(.+))?$/.exec(low);
  if (m) {
    const act = /^(stop|cancel|kill)$/.test(m[1] ?? "") ? "stop" : /^(pause|hold|halt)$/.test(m[1] ?? "") ? "pause" : "resume-run";
    const word = act === "stop" ? "Stop" : act === "pause" ? "Pause" : "Resume";
    const can = h.working.filter((w) => w.can.includes(act));
    const all = /^(everything|all( of (it|them))?|(all )?(the )?agents|them( all)?|all work)$/.test(m[2] ?? "");
    if (all && can.length) return [{ is: "do", says: `${word} ${can.length === 1 ? (can[0]?.name ?? "") : `all ${can.length}`}`, acts: can.map((w) => ({ act, on: w.at })) }];
    const these = !m[2] || /^(it|this|that)$/.test(m[2]) ? (can.length === 1 ? can : []) : named(can, (w) => `${w.name} ${w.by}`, m[2].replace(/\s+(work|run|agent|job|task)$/, ""), true);
    if (these.length) return these.slice(0, 4).map((w) => ({ is: "do", says: `${word}: ${w.name}`, acts: [{ act, on: w.at }] }));
  }

  m = /^(?:delete|remove|take away|take out|take off|get rid of|close|drop|hide|trash|bin|clear away)\s+(.+)$/.exec(low) ?? /^take (.+) (?:away|off|out)$/.exec(low);
  const gone = m ? surfacesIn(m[1] ?? "", h) : [];
  if (gone.length) return gone.slice(0, 4).map((s) => ({ is: "do", says: `Take away ${s.name}`, take: s.id }));

  m = /^(?:rename|call|name)\s+(?:the |this )?workspace\s+(?:to |as )?(.+)$/i.exec(said);
  if (m?.[1]) return [{ is: "do", says: `Name this workspace ${m[1]}`, ops: [{ call: { name: m[1].slice(0, 80) } }] }];
  m = /^(?:set |change |make )?(?:the |our |my |this )?goal (?:is |to |is to |to be )+(.+)$/i.exec(said);
  if (m?.[1]) return [{ is: "do", says: `This workspace's goal: ${m[1]}`, ops: [{ call: { goal: m[1].charAt(0).toUpperCase() + m[1].slice(1) } }] }];
  m = /^rename\s+(.+?)\s+(?:to|as)\s+(.+)$/i.exec(said) ?? /^(?:rename|call)\s+(this|it|that)\s+(?:to |as )?(.+)$/i.exec(said);
  if (m?.[2]) return surfacesIn(m[1] ?? "", h).slice(0, 3).map((s) => ({ is: "do", says: `Rename ${s.name} to ${m?.[2] ?? ""}`, show: s.id, ops: [{ set: { id: s.id, name: (m?.[2] ?? "").slice(0, 80) } }] }));

  m = /^(?:move|put|bring)\s+(.+?)\s+(?:to )?(?:the )?(top|first|start|front|bottom|end|last)$/.exec(low);
  if (m && surfacesIn(m[1] ?? "", h).length) {
    const end = /bottom|end|last/.test(m[2] ?? "");
    return surfacesIn(m[1] ?? "", h).slice(0, 3).map((s) => ({ is: "do", says: `Move ${s.name} to the ${end ? "end" : "top"}`, show: s.id, ops: [{ move: s.id, after: end ? (h.surfaces.filter((x) => x.id !== s.id).at(-1)?.id ?? null) : null }] }));
  }
  m = /^(?:move|put)\s+(.+?)\s+(above|before|below|under|after|next to|beside)\s+(.+)$/.exec(low);
  if (m) {
    const [what] = surfacesIn(m[1] ?? "", h);
    const [where] = surfacesIn(m[3] ?? "", h);
    if (what && where && what !== where) {
      const rest = h.surfaces.filter((x) => x.id !== what.id);
      const before = /above|before/.test(m[2] ?? "");
      return [{ is: "do", says: `Move ${what.name} ${m[2]} ${where.name}`, show: what.id, ops: [{ move: what.id, after: before ? (rest[rest.indexOf(where) - 1]?.id ?? null) : where.id }] }];
    }
  }

  // Something empty to work on, by its kind: a page of notes, a table, numbers to play with.
  m = /^(?:add|new|make|give me|open)\s+(?:(?:a|an|another|some)\s+)?(?:(?:new|blank|empty)\s+)?(.+)$/.exec(low);
  const blank = m ? blankOf((m[1] ?? "").replace(/^(comparison table)$/, "comparison"), h) : null;
  if (blank) return [{ is: "do", says: `Add ${blank.name.toLowerCase()}`, show: blank.id, ops: [{ put: blank }] }];

  // A line for a page that's here.
  m = /^(?:add|write|put|note|jot)(?: down)?:?\s+(.+?)\s+(?:to|in|into|on)\s+(.+)$/i.exec(said);
  if (m?.[1]) {
    const line = m[1].replace(/^["“](.*)["”]$/, "$1");
    const pages = surfacesIn(m[2] ?? "", h).filter((s) => s.shows === "document");
    if (pages.length) return pages.slice(0, 3).map((s) => ({ is: "do", says: `Add to ${s.name}: ${line}`, show: s.id, ops: [{ set: { id: s.id, text: `${(s.text ?? "").trimEnd()}${s.text?.trim() ? "\n" : ""}${/(^|\n)- \[[ x]\] [^\n]*$/.test((s.text ?? "").trimEnd()) ? "- [ ] " : "- "}${line.charAt(0).toUpperCase()}${line.slice(1)}` }, over: s.text ?? "" }] }));
  }

  const n = numberIn(said, h);
  if (n.length) return n;

  m = /^(?:go(?: back)? to|take me(?: back)? to|jump to|switch to|open|show me|show|find|scroll to|where(?:'?s| is))\s+(.+)$/.exec(low);
  if (m) {
    const there = named(h.businesses, (b) => b.name, m[1] ?? "", true).slice(0, 3).map((b): Do => ({ is: "do", says: `Go to ${b.name}`, to: b.at }));
    const cards = surfacesIn(m[1] ?? "", h).slice(0, 4).map((s): Do => ({ is: "do", says: `Go to ${s.name}`, show: s.id }));
    return [...there, ...cards];
  }
  return [];
};

// What an act says it did, for a person who sees the thing itself: without its address.
export const plainly = (says: string): string => says.replace(/(?::|\s+to)?\s+[^\s:/]+\/(workspace|surface|work|flow)\/[^\s]+/g, ".").replace(/\.{2,}/g, ".").trim();
