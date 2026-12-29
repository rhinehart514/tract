// Trying a drawing on twelve made-up people. They go by the same `next` that runs it on real ones, so
// what's tried is what runs. Agents do their work at once and you say yes to everything: this tests the
// logic of the drawing, not the market. Pure, and the same every time for the same drawing.

import { boxAt, linkKey, next, outs, ruleOf, setOff, shareOf, walk, type Facts, type Flow, type Link, type Rule } from "../../../src/core/flow.ts";

export const PEOPLE = 12;
const DAY = 86_400_000;
const MOST_STEPS = 200;

export type Why = "arrived" | "left" | "no rule fits" | "going in circles" | "box is gone";
export interface Frame {
  // How many are at each box.
  at: Record<string, number>;
  // The links walked to get here.
  moved: string[];
  day: number;
}
export interface Tried {
  frames: Frame[];
  // How many of them ever got to each box, and walked each link.
  reached: Record<string, number>;
  crossed: Record<string, number>;
  // Where they ended, and how.
  ended: Record<string, Partial<Record<Why, number>>>;
  days: number;
}

const hash = (s: string): number => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 1540483477);
  return (h ^ (h >>> 15)) >>> 0;
};
// An even spread over the twelve that differs from question to question, 0 to 100.
const spread = (key: string, n: number): ((person: number) => number) => {
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => hash(`${key}/${a}`) - hash(`${key}/${b}`));
  return (person) => ((order.indexOf(person) + 0.5) / n) * 100;
};

type Asked = Exclude<Rule, { is: "else" } | { is: "judge" }> & { share: number };
// What they're like comes from the rules themselves, in about the share each rule is guessed to get.
const people = (f: Flow, n: number): Facts[] => {
  const asked = new Map<string, Asked[]>();
  let judged = false;
  for (const b of f.boxes.filter((x) => x.kind === "if")) {
    let left = 100;
    for (const l of outs(f, b.id)) {
      const r = ruleOf(l.rule ?? "", b.title);
      const share = shareOf(f, l).rate;
      if (r.is === "judge") judged = true;
      else if (r.is !== "else" && r.fact !== "tries") {
        const list = asked.get(r.fact) ?? [];
        asked.set(r.fact, [...list, { ...r, share: Math.min(0.95, Math.max(0.08, share / Math.max(1, left))) }]);
      }
      left -= share;
    }
  }
  const rolls = new Map([...asked.keys()].map((k) => [k, spread(k, n)]));
  const talks = spread("said", n);
  return Array.from({ length: n }, (_, i) => {
    const facts: Facts = {};
    for (const [fact, rules] of asked) {
      const r = rules[0];
      if (!r) continue;
      const roll = (rolls.get(fact)?.(i) ?? 0) / 100;
      const yes = roll < r.share;
      if (r.is === "over" || r.is === "under") {
        const above = (r.is === "over") === yes;
        facts[fact] = above ? Math.ceil(r.than * 1.2 + roll * r.than) + 1 : Math.floor(r.than * roll * 0.8);
      } else {
        const to = "to" in r ? r.to : "";
        const other = to === "yes" ? "no" : to === "no" ? "yes" : "something else";
        facts[fact] = (r.is === "differs") === yes ? other : to;
      }
    }
    // A rule that takes judgement only has something to judge once they've said something.
    if (judged && talks(i) < 70) facts.said = "Sure, tell me more.";
    return facts;
  });
};

// Where they start: the signals nothing leads to (one that's led to only says it happened), or failing
// that whatever nothing leads to.
export const starts = (f: Flow): string[] => {
  const goes = f.boxes.filter((b) => outs(f, b.id).length);
  const into = new Set(f.links.filter((l) => !l.tie).map((l) => l.b));
  const signals = goes.filter((b) => b.kind === "signal" && !into.has(b.id));
  const first = signals.length ? signals : goes.filter((b) => !into.has(b.id));
  return (first.length ? first : goes).map((b) => b.id);
};

// `count`: how many made-up people, when they come from another loop.
export const tryFlow = (f: Flow, count: number = PEOPLE): Tried | null => {
  const from = starts(f);
  if (!from.length) return null;
  const rolls = new Map<string, (person: number) => number>();
  const roll = (key: string, i: number): number => {
    let r = rolls.get(key);
    if (!r) rolls.set(key, (r = spread(key, count)));
    return r(i);
  };
  const facts = people(f, count);
  const out: Tried = { frames: [], reached: {}, crossed: {}, ended: {}, days: 1 };
  const add = (to: Record<string, number>, key: string) => void (to[key] = (to[key] ?? 0) + 1);
  const all = facts.map((known, i) => {
    const at = from[i % from.length] ?? "";
    add(out.reached, at);
    return { i, walker: setOff(at, known, 0, roll(`${at}/1`, i)), now: 0, done: false };
  });
  const frame = (moved: string[]) => {
    const at: Record<string, number> = {};
    for (const p of all) add(at, p.walker.at);
    out.frames.push({ at, moved, day: out.days });
  };
  const end = (p: (typeof all)[number], why: Why) => {
    p.done = true;
    const here = (out.ended[p.walker.at] ??= {});
    here[why] = (here[why] ?? 0) + 1;
  };
  frame([]);
  for (let step = 0; step < MOST_STEPS && all.some((p) => !p.done); step++) {
    const moved: string[] = [];
    for (const p of all) {
      if (p.done) continue;
      // Waiting, work, a yes and a judgement don't move anyone: go on until they move or stop.
      for (let turn = 0; turn < 8 && !p.done; turn++) {
        const w = p.walker;
        const n = next(f, w, p.now);
        if (n.do === "wait") p.now = n.until;
        else if (n.do === "wake") w.ready = true;
        else if (n.do === "yes") w.ready = true;
        else if (n.do === "judge") {
          const links = outs(f, n.box.id).filter((l) => ruleOf(l.rule ?? "", n.box.title).is === "judge");
          let left = roll(`${n.box.id}/judge`, p.i);
          const fits = links.find((l) => (left -= shareOf(f, l).rate) < 0);
          w.judged = fits ? [(fits.rule ?? "").trim()] : [];
        } else if (n.do === "end") {
          end(p, n.why);
        } else {
          let link: Link | undefined;
          if (n.do === "go") link = n.link;
          else {
            let left = roll(`${w.at}/way`, p.i);
            link = n.links.find((l) => (left -= shareOf(f, l).rate) < 0);
          }
          if (!link || !boxAt(f, link.b)) {
            end(p, "left");
            break;
          }
          const wasWait = boxAt(f, w.at)?.kind === "wait";
          const seen = (w.visits[link.b] ?? 0) + 1;
          p.walker = walk(w, link.b, p.now, roll(`${link.b}/${seen}`, p.i));
          // Someone who was going to reply has, by the end of the wait.
          if (boxAt(f, link.b)?.kind === "wait" && p.walker.facts.replied === "yes") p.walker.heard = true;
          if (wasWait) p.walker.heard = false;
          moved.push(linkKey(link));
          add(out.crossed, linkKey(link));
          if (seen === 1) add(out.reached, link.b);
          break;
        }
      }
    }
    out.days = Math.max(out.days, 1 + Math.round(Math.max(...all.map((p) => p.now)) / DAY));
    frame(moved);
  }
  for (const p of all) if (!p.done) end(p, "going in circles");
  return out;
};

// What went wrong at a box, in words, or nothing.
export const troubleAt = (t: Tried, id: string): string => {
  const e = t.ended[id] ?? {};
  return [e["no rule fits"] ? `${e["no rule fits"]} stuck: no rule fits them` : "", e["going in circles"] ? `${e["going in circles"]} going in circles` : ""].filter(Boolean).join(". ");
};
export const summary = (f: Flow, t: Tried): string => {
  const sum = (why: Why) => Object.entries(t.ended).flatMap(([id, e]) => (e[why] ? [{ id, n: e[why] }] : []));
  const name = (id: string) => `“${boxAt(f, id)?.title ?? id}”`;
  const [stuck] = sum("no rule fits");
  const [circles] = sum("going in circles");
  const missed = f.boxes.find((b) => !t.reached[b.id] && f.links.some((l) => !l.tie && l.b === b.id));
  const found = stuck
    ? `${stuck.n} got stuck at ${name(stuck.id)}. Add an “otherwise”.`
    : circles
      ? `${circles.n} went round in circles. Add a way out, like “tries over 2”.`
      : missed
        ? `Nobody reached ${name(missed.id)}.`
        : "Every path got used.";
  return `${PEOPLE} made-up people, ${t.days} ${t.days === 1 ? "day" : "days"}, saying yes to everything. ${found}`;
};
