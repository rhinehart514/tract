// The small changes a person says to a drawing that need no thinking: a price, a follow-up, who it's for,
// how long to wait. They're made at once. Anything else, or anything that says more than one thing, is
// null, and Claude draws it. Pure: the same words and drawing always give the same one back.

import { boxAt, dollars, LISTED, outs, ruleOf, type Box, type Flow, type Link } from "../../../src/core/flow.ts";
import { addBox, newBox, patchBox, removeBox } from "./edit.ts";

export type Said = { flow: Flow; says: string; focus: string } | { act: "run" | "undo" | "redo" };

const COUNT: Record<string, number> = { a: 1, an: 1, one: 1, once: 1, two: 2, twice: 2, couple: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 };
const num = (s: string | undefined): number | null => (s === undefined ? null : (COUNT[s] ?? (Number.isNaN(Number(s.replace(/,/g, ""))) ? null : Number(s.replace(/,/g, "")))));
const FILL = "please|can|could|you|we|lets|let's|i|i'd|like|want|to|the|a|an|my|our|it|them|that|this|is|be|now|just|then|for|of|so|and|also|ok|okay|hey|should|do|instead|at|from|in|on|with|by|per|each|they|their|see";
// Every word is one of these, or only filler: so the sentence says this and nothing more.
const only = (s: string, more: string): boolean => {
  const ok = new RegExp(`^(?:${FILL}|${more})$`);
  return s.replace(/[$,?.!:/]/g, " ").split(/\s+/).filter(Boolean).every((w) => ok.test(w));
};

// ---- finding your way round ----

const starts = (f: Flow): Box[] => f.boxes.filter((b) => b.kind === "signal" && !f.links.some((l) => !l.tie && l.b === b.id));
const into = (f: Flow, id: string): Link[] => f.links.filter((l) => !l.tie && l.b === id);
const after = (f: Flow, from: string, stop: (b: Box) => boolean = () => false): string[] => {
  const seen: string[] = [];
  const todo = [from];
  for (let id = todo.shift(); id !== undefined; id = todo.shift()) {
    const b = boxAt(f, id);
    if (!b || seen.includes(id) || stop(b)) continue;
    seen.push(id);
    todo.push(...outs(f, id).map((l) => l.b));
  }
  return seen;
};
const mainline = (f: Flow): string[] => starts(f).flatMap((s) => after(f, s.id)).filter((id, i, all) => all.indexOf(id) === i);
const WRITES = /\b(writ\w*|e-?mails?|letters?|messages?|texts?|dms?|notes?|pitch\w*|invit\w*|ask\w*|offers?|repl\w*|post\w*)\b/i;
// Whoever writes to them first.
const writer = (f: Flow): Box | undefined => {
  const agents = mainline(f).flatMap((id) => boxAt(f, id) ?? []).filter((b) => b.kind === "agent");
  return agents.find((b) => b.says) ?? agents.find((b) => WRITES.test(`${b.title} ${b.job ?? ""}`));
};
const replied = (f: Flow): Box | undefined => f.boxes.find((b) => b.kind === "if" && outs(f, b.id).some((l) => ((r) => r.is === "same" && r.fact === "replied")(ruleOf(l.rule ?? "", b.title))));
const otherwise = (f: Flow, b: Box): Link | undefined => outs(f, b.id).find((l) => ruleOf(l.rule ?? "", b.title).is === "else");

const link = (a: string, b: string, more: Partial<Link> = {}): Link => ({ a, b, rate: 100, guess: false, rule: null, tie: false, ...more });
const rule = (a: string, b: string, says: string, rate: number | null = null): Link => link(a, b, { rule: says, rate, guess: rate !== null });
// A box put in the middle of a line. What the line said stays on the way in.
const between = (f: Flow, l: Link, box: Box): Flow => ({ ...f, boxes: [...f.boxes, box], links: [...f.links.flatMap((x) => (x === l ? [{ ...x, b: box.id }] : [x])), link(box.id, l.b)] });
// A box put right after another: it takes over where that one led.
const following = (f: Flow, id: string, box: Box): Flow => ({ ...f, boxes: [...f.boxes, box], links: [...f.links.map((l) => (!l.tie && l.a === id ? { ...l, a: box.id } : l)), link(id, box.id)] });
// A box put right before another.
const ahead = (f: Flow, id: string, box: Box): Flow => ({ ...f, boxes: [...f.boxes, box], links: [...f.links.map((l) => (!l.tie && l.b === id ? { ...l, b: box.id } : l)), link(box.id, id)] });

// A second one of each of these boxes, joined up the same way, with its own price in its own words.
const twin = (f: Flow, ids: string[], change: (b: Box) => Partial<Box>): { flow: Flow; as: Map<string, string> } => {
  const as = new Map<string, string>();
  const taken = new Set(f.boxes.map((b) => b.id));
  for (const id of ids) {
    let n = 2;
    while (taken.has(`${id.replace(/\d+$/, "")}${n}`)) n++;
    as.set(id, `${id.replace(/\d+$/, "")}${n}`);
    taken.add(as.get(id) as string);
  }
  const boxes = ids.flatMap((id) => boxAt(f, id) ?? []).map((b): Box => ({ ...b, ...(b.says ? { says: b.says.replace(/\{([^{}]+)\}/g, (all, k: string) => (as.has(k) ? `{${as.get(k)}}` : all)) } : {}), ...change(b), id: as.get(b.id) ?? b.id }));
  const links = f.links.filter((l) => as.has(l.a)).map((l) => ({ ...l, a: as.get(l.a) ?? l.a, b: as.get(l.b) ?? l.b }));
  return { flow: { ...f, boxes: [...f.boxes, ...boxes], links: [...f.links, ...links] }, as };
};

// ---- what can be said ----

const MONEY = /(\$)?(\d[\d,]*(?:\.\d+)?)(k\b)?/g;
const PRICE = "price|prices|priced|pricing|charge|cost|costs|set|make|change|put|raise|lower|drop|bump|cut|increase|up|down|dollars|bucks|usd|month|monthly|mo|year|yearly|yr|week|weekly|visit|seat|person|one|time|once|new|only|sell|selling|ask|k";
const amounts = (s: string): number[] => [...s.matchAll(MONEY)].map((m) => Number((m[2] ?? "").replace(/,/g, "")) * (m[3] ? 1000 : 1));
const withPrice = (f: Flow, val: number): { flow: Flow; id: string } | null => {
  const end = mainline(f).map((id) => boxAt(f, id)).find((b) => b?.kind === "money" || b?.kind === "goal");
  const box = newBox(f, "price", { val, title: "Price" });
  // Whether they pay is up to them.
  if (end) return { flow: ((g) => ({ ...g, links: g.links.map((l) => (l.a === box.id ? { ...l, rate: 50, guess: true } : l)) }))(ahead(f, end.id, box)), id: box.id };
  const yes = replied(f);
  const good = yes && outs(f, yes.id).find((l) => ruleOf(l.rule ?? "", yes.title).is !== "else");
  if (good) return { flow: between(f, good, box), id: box.id };
  const w = writer(f) ?? starts(f)[0];
  return w ? { flow: following(f, w.id, box), id: box.id } : null;
};
const per = (s: string): string | null => (/\b(month|monthly|mo)\b/.test(s) ? "A month" : /\b(year|yearly|yr)\b/.test(s) ? "A year" : /\b(week|weekly)\b/.test(s) ? "A week" : /\b(one time|once)\b/.test(s) ? "Once" : /\bvisit\b/.test(s) ? "A visit" : null);

const price = (s: string, f: Flow): Said | null => {
  const has = f.boxes.filter((b) => b.kind === "price");
  const words = s.replace(MONEY, " ");
  const all = amounts(s);
  const about = /\$|\b(price|prices|pricing|priced|charge|costs?|dollars|bucks)\b/.test(s) || (has.length === 1 && /^(?:make|set|change|put|raise|lower|drop|bump|cut)\b/.test(s) && !/\b(day|days|wait)\b/.test(s));
  const two = all.length === 2 && /\b(or|vs|versus|against|test|try|split|compare|and)\b/.test(s) && only(words, `${PRICE}|or|vs|versus|against|test|try|testing|two|both|split|compare|half|which|works|sells|does|better|best|between|see`);
  if (two && about && all[0] !== all[1]) return prices(f, all[0] ?? 0, all[1] ?? 0);
  const one = has[0];
  if (/\b(double|halve|half)\b/.test(s) && one && has.length === 1 && only(s, `${PRICE}|double|halve|half`)) {
    const val = (one.val ?? 0) * (/\bdouble\b/.test(s) ? 2 : 0.5);
    return { flow: patchBox(f, one.id, { val }), says: `${dollars(val)} now.`, focus: one.id };
  }
  if (!about || all.length !== 1 || !only(words, `${PRICE}|%`) || has.length > 1) return null;
  const said = all[0] ?? 0;
  if (one) {
    const by = /\bby\b/.test(s) && /\b(raise|increase|bump|up)\b/.test(s) ? 1 : /\bby\b/.test(s) && /\b(lower|drop|cut|down)\b/.test(s) ? -1 : 0;
    if (/%/.test(s) && !by) return null;
    const val = by ? Math.max(0, (one.val ?? 0) + by * (/%/.test(s) ? ((one.val ?? 0) * said) / 100 : said)) : said;
    const unit = per(s);
    const title = unit && /^(price|a (month|year|week|visit)|once)$/i.test(one.title) ? unit : one.title;
    return { flow: patchBox(f, one.id, { val, title }), says: `${dollars(val)} now.`, focus: one.id };
  }
  if (/%|\bby\b/.test(s)) return null;
  const put = withPrice(f, said);
  return put && { flow: patchBox(put.flow, put.id, { title: per(s) ?? "Price" }), says: `${dollars(said)} it is.`, focus: put.id };
};

const prices = (from: Flow, a: number, b: number): Said | null => {
  if (from.boxes.filter((x) => x.kind === "price").length > 1) return null;
  const old = from.boxes.find((x) => x.kind === "price");
  const put = old ? { flow: patchBox(from, old.id, { val: a }), id: old.id } : withPrice(from, a);
  if (!put) return null;
  const { flow: f, id } = put;
  const names = (x: Box) => x.id === id || (x.says ?? "").includes(`{${id}}`);
  const first = mainline(f).find((x) => ((y) => y !== undefined && names(y))(boxAt(f, x)));
  if (!first || !into(f, first).length) return null;
  const ids = after(f, first, (x) => x.kind === "money" || x.kind === "goal").filter((x) => after(f, x).some((y) => ((z) => z !== undefined && names(z))(boxAt(f, y))));
  const { flow, as } = twin(f, ids, (x) => (x.id === id ? { val: b } : {}));
  const split = newBox(flow, "split", { title: `${dollars(a)} or ${dollars(b)}`, val: 50 });
  const inside = new Set([...as.keys(), ...as.values()]);
  const second = as.get(first) ?? first;
  const links = flow.links.map((l) => (!l.tie && l.b === first && !inside.has(l.a) ? { ...l, b: split.id } : l));
  return { flow: { ...flow, boxes: [...flow.boxes, split], links: [...links, link(split.id, first, { rate: 50 }), link(split.id, second, { rate: 50 })] }, says: `Half see ${dollars(a)}, half see ${dollars(b)}.`, focus: split.id };
};

const DAYS = /\b(\d+|an?|one|two|three|four|five|six|seven|ten|couple(?: of)?)\s+(days?|weeks?)\b/;
const daysIn = (s: string): number | null => {
  const m = DAYS.exec(s);
  const n = num(m?.[1]?.replace(" of", ""));
  return m && n !== null ? n * (m[2]?.startsWith("week") ? 7 : 1) : /\bovernight|tomorrow\b/.test(s) ? 1 : null;
};
const NUMBER_WORDS = "\\d+|one|two|three|four|five|six|seven|ten|couple|days?|weeks?|once|twice|times?|later";

const follow = (s: string, from: Flow): Said | null => {
  if (!/\b(follow(?:ing)?[ -]?ups?|nudge|chase|remind|ping|reminder|check back|(?:write|email|try|message|text) (?:them |to them )?again|circle back)\b/.test(s)) return null;
  if (!only(s, `${NUMBER_WORDS}|follow|following|up|ups|follow-up|follow-ups|followup|followups|nudge|chase|remind|ping|reminder|check|back|circle|write|email|try|message|text|again|send|add|quiet|ones|people|whoever|who|anyone|everyone|those|didn't|don't|doesn't|did|not|no|never|reply|replies|replied|answer|answered|respond|responded|write|wrote|went|go|goes|stay|hear|heard|nothing|if|when|after|wait|up|couple|silent|ignore|ignored|us|me|haven't|hasn't`)) return null;
  const days = daysIn(s);
  const many = num(/\b(once|twice|(?:\d+|two|three|four|five)(?= times?))\b/.exec(s)?.[1]);
  const w = writer(from);
  if (!w) return null;
  let f = from;
  let asks = replied(f);
  if (!asks) {
    // Nothing waits to hear from them yet.
    const wait = newBox(f, "wait", { title: "Give them time", val: days ?? 3 });
    f = following(f, w.id, wait);
    asks = newBox(f, "if", { title: "Did they reply?" });
    const on = outs(f, wait.id)[0];
    if (on) f = { ...f, boxes: [...f.boxes, asks], links: f.links.map((l) => (l === on ? link(wait.id, asks?.id ?? "") : l)).concat(rule(asks.id, on.b, "they replied", 20)) };
    else {
      const talk = newBox(f, "note", { title: "Talk to them" });
      f = { ...f, boxes: [...f.boxes, asks, talk], links: [...f.links, link(wait.id, asks.id), rule(asks.id, talk.id, "they replied", 20)] };
    }
  }
  const at = asks.id;
  const quiet = otherwise(f, asks);
  const limit = outs(f, at).find((l) => ((r) => r.is === "over" && r.fact === "tries")(ruleOf(l.rule ?? "", asks?.title ?? "")));
  if (limit && quiet && boxAt(f, quiet.b)?.kind === "agent") {
    // It already does. How often and how long are all there is to change.
    const wait = f.boxes.find((b) => b.kind === "wait" && outs(f, b.id).some((l) => l.b === at));
    if (many === null && days === null) return { flow: f, says: "It already does.", focus: quiet.b };
    if (many !== null) f = { ...f, links: f.links.map((l) => (l === limit ? { ...l, rule: `tries over ${many}` } : l)) };
    if (days !== null && wait) f = patchBox(f, wait.id, { val: days });
    return { flow: f, says: many === null ? `After ${days} ${days === 1 ? "day" : "days"}.` : many === 1 ? "Once, then it leaves them alone." : `${many} times, then it leaves them alone.`, focus: quiet.b };
  }
  const chaser = newBox(f, "agent", { title: "Chaser", job: "Write one short follow-up to whoever went quiet" });
  // Back to the wait, so each one is given time again.
  const wait = into(f, at).map((l) => boxAt(f, l.a)).find((b) => b?.kind === "wait");
  const more = wait ? null : newBox(f, "wait", { title: "Give them time", val: days ?? 3 });
  const stop = quiet ? null : newBox(f, "note", { title: "Leave them alone" });
  const end = quiet?.b ?? stop?.id ?? "";
  f = {
    ...f,
    boxes: [...f.boxes, chaser, ...(more ? [more] : []), ...(stop ? [stop] : [])],
    links: [...f.links.filter((l) => l !== quiet), rule(at, end, `tries over ${many ?? 1}`), rule(at, chaser.id, "otherwise"), link(chaser.id, wait?.id ?? more?.id ?? at), ...(more ? [link(more.id, at)] : [])],
  };
  if (wait && days !== null) f = patchBox(f, wait.id, { val: days });
  return { flow: f, says: "Whoever goes quiet hears from you again.", focus: chaser.id };
};

const waits = (s: string, f: Flow): Said | null => {
  const val = daysIn(s);
  if (val === null || !/\b(wait|give|hold|pause|leave)\b/.test(s) || !only(s, `${NUMBER_WORDS}|wait|give|hold|pause|leave|off|before|after|between|writing|following|up|time|longer|more|reply|answer|least|about|people|couple|everyone`)) return null;
  const all = f.boxes.filter((b) => b.kind === "wait");
  const says = `${val} ${val === 1 ? "day" : "days"}.`;
  if (all.length > 1) return null;
  if (all[0]) return { flow: patchBox(f, all[0].id, { val }), says, focus: all[0].id };
  const w = writer(f);
  if (!w || !outs(f, w.id).length) return null;
  const box = newBox(f, "wait", { title: "Give them time", val });
  return { flow: following(f, w.id, box), says, focus: box.id };
};

// "every Monday", "find more each day": a clock starts somebody looking for more people like these.
const often = (s: string, f: Flow): Said | null => {
  const m = /\b(?:every|each)\s+(monday|week|day|morning)\b|\b(weekly|daily)\b/.exec(s);
  const list = starts(f).find((b) => b.sort === LISTED);
  if (!m || !list || !only(s, "every|each|monday|mondays|week|day|morning|weekly|daily|run|again|find|look|get|add|new|more|ones|people|some|fresh|keep|going|looking|finding|adding|bring|few|others|list")) return null;
  const sort = /monday|week/.test(m[1] ?? m[2] ?? "") ? "week" : "day";
  const says = sort === "week" ? "New people every Monday." : "New people every day.";
  const was = f.boxes.find((b) => b.kind === "signal" && (b.sort === "week" || b.sort === "day"));
  if (was) return { flow: patchBox(f, was.id, { sort, title: sort === "week" ? "Every Monday" : "Every day" }), says, focus: was.id };
  const clock = newBox(f, "signal", { title: sort === "week" ? "Every Monday" : "Every day", sort });
  const finder = newBox(f, "agent", { title: "Finder", job: `Find more like the ones on “${list.title}” and add them to the list`, asks: false });
  return { flow: { ...f, boxes: [...f.boxes, clock, finder], links: [...f.links, link(clock.id, finder.id), link(finder.id, list.id, { rate: null, tie: true })] }, says, focus: finder.id };
};

const SIEVE = "worth";
const narrow = (s: string, raw: string, f: Flow): Said | null => {
  const start = starts(f)[0];
  const at = start && outs(f, start.id)[0];
  const was = boxAt(f, SIEVE);
  if (/^(?:write to |email |do |include |send to )?(?:everyone|everybody|all of them|them all|no filter|any of them)(?: again| instead)?$/.test(s)) {
    if (!was) return null;
    const on = outs(f, SIEVE).find((l) => ruleOf(l.rule ?? "", was.title).is !== "else");
    const off = otherwise(f, was)?.b;
    if (!on) return null;
    let g = removeBox({ ...f, links: f.links.map((l) => (!l.tie && l.b === SIEVE ? { ...l, b: on.b } : l)) }, SIEVE);
    if (off && boxAt(g, off)?.kind === "note" && !into(g, off).length) g = removeBox(g, off);
    return { flow: g, says: "Everyone on the list.", focus: on.b };
  }
  const m = /^(?:(?:write|email|send|talk|sell|go)\s+(?:to\s+)?)?(?:only|just)\s+(?:(?:write|email|send|talk|sell)\s+(?:to\s+)?)?(?:to\s+)?(?:(?:the\s+)?(?:ones|people|those|places|businesses|companies|[a-z]+s)\s+)?(that|who|which|with|without|where|if|in|near)\s+(.{3,80})$/i.exec(raw.trim().replace(/[.!]+$/, ""));
  if (!m?.[1] || !m[2] || !start || !at || /\b(?:and|then)\s+(?:then|charge|follow|wait|write|send|email|ask|add)\b|\$/i.test(m[2])) return null;
  const how = m[1].toLowerCase();
  const says = /^(?:that|who|which|where|if)$/.test(how) ? m[2].replace(/^(?:they\s+)?(?:have|has)\s+/i, "has ") : how === "with" ? `has ${m[2]}` : how === "without" ? `no ${m[2].replace(/^(?:an?|any|the) /i, "")}` : `is ${how} ${m[2]}`;
  if (was) return { flow: { ...f, links: f.links.map((l) => (l.a === SIEVE && ruleOf(l.rule ?? "", was.title).is !== "else" ? { ...l, rule: says } : l)) }, says: "Only those.", focus: SIEVE };
  const sieve: Box = { id: SIEVE, kind: "if", title: "Worth writing to?", val: null };
  const skip = newBox(f, "note", { title: "Skip" });
  return { flow: { ...f, boxes: [...f.boxes, sieve, skip], links: [...f.links.map((l) => (l === at ? { ...l, b: SIEVE } : l)), rule(SIEVE, at.b, says, 50), rule(SIEVE, skip.id, "otherwise")] }, says: "Only those.", focus: SIEVE };
};

const another = (s: string, raw: string, f: Flow): Said | null => {
  const m =
    /^(?:what about|how about)\s+(?:the\s+)?(.+)$/i.exec(raw) ??
    /^(?:also|and)\s+(?:try|sell to|write to|email|reach|go after|target|do|add|for)\s+(?:the\s+)?(.+)$/i.exec(raw) ??
    /^(?:try|sell to|write to|email|reach|go after|target|do|add)\s+(?:the\s+)?(.+?)\s+(?:too|as well|also)$/i.exec(raw) ??
    /^(?:sell (?:it )?to|try selling to)\s+(?:the\s+)?(.+)$/i.exec(raw);
  const who = m?.[1]?.replace(/\s+(?:too|as well|also|instead)?[?.!]*$/i, "").replace(/[?.!]+$/, "").trim() ?? "";
  const start = starts(f).find((b) => b.sort === LISTED);
  const plural = /(?:s|people|men|women|folk)$/i.test(who.split(/\s+(?:in|near|with|around|who|that)\s+/)[0] ?? "");
  if (!start || !who || /instead/i.test(s) || !plural || who.split(" ").length > 6 || /\$|\d|\b(price|prices|follow|ups?|days?|weeks?|emails?|letters?|ads?|landing|page|discounts?|trials?|texts?|calls?|and|then|these|this|pictures?|photos?|links?|reviews?|steps?)\b/i.test(who)) return null;
  const title = who.replace(/^./, (c) => c.toUpperCase());
  if (f.boxes.some((b) => b.title.toLowerCase() === title.toLowerCase())) return null;
  const ids = after(f, start.id, (b) => b.kind === "price" || b.kind === "money" || b.kind === "goal");
  const { flow, as } = twin(f, ids, (b) => (b.id === start.id ? { title, holds: undefined } : {}));
  const now = as.get(start.id) ?? start.id;
  return { flow, says: `${title} get their own line. They need a list.`, focus: now };
};

const first = (s: string, f: Flow): Said | null => {
  if (!/\b(ask me|show me|check with me|let me (?:see|check|read|look|approve|ok)|my (?:ok|yes|approval)|run (?:it|them) (?:by|past) me|without (?:me|asking))\b/.test(s)) return null;
  if (/\b(?:don't|never|stop|no need to) ?ask/.test(s) || /^(?:go ahead |send (?:it|them) )?without asking/.test(s)) return null;
  if (!only(s, "ask|me|show|check|let|read|look|over|approve|ok|yes|approval|run|past|without|asking|first|before|you|send|sending|sends|sent|goes|go|going|out|anything|nothing|every|everything|one|ones|always|don't|never|email|emails|letter|letters|message|messages|writing|write|until|unless|i've|seen|get|say|any|them")) return null;
  const w = writer(f);
  if (!w) return null;
  const loose = f.boxes.filter((b) => b.kind === "agent" && b.asks === false && !f.links.some((l) => l.tie && l.a === b.id));
  return { flow: loose.reduce((g, b) => patchBox(g, b.id, { asks: true }), f), says: loose.length ? "It waits for your yes." : "It already waits for your yes.", focus: w.id };
};

const STEP: Partial<Record<Box["kind"], RegExp>> = { price: /^(?:price|cost|charge)$/, wait: /^(?:wait|delay|pause|days)$/, split: /^(?:test|split|experiment)$/, if: /^(?:question|check|filter|decision)$/, yes: /^(?:yes|approval)$/, goal: /^goal$/, money: /^(?:money|sales)$/, agent: /^(?:agent)$/ };
const out = (s: string, f: Flow): Said | null => {
  const m = /^(?:please\s+)?(?:take out|remove|delete|drop|skip|get rid of|lose|kill|cut)\s+(?:the\s+|that\s+|this\s+)?(.+?)(?:\s+(?:step|box|part|one))?$/.exec(s);
  if (!m?.[1] || /\band\b|\$|\d/.test(m[1])) return null;
  const say = m[1].replace(/[^\p{L}\p{N} ]/gu, "").trim();
  if (/^follow ?ups?$/.test(say)) {
    const c = f.boxes.find((b) => b.kind === "agent" && /chas|follow|nudg/i.test(`${b.title} ${b.job ?? ""}`));
    const l = c && f.links.find((x) => !x.tie && x.b === c.id);
    const asks = l && boxAt(f, l.a);
    const limit = asks && outs(f, asks.id).find((x) => ((r) => r.is === "over" && r.fact === "tries")(ruleOf(x.rule ?? "", asks.title)));
    if (!c || !l || !limit) return null;
    return { flow: removeBox({ ...f, links: f.links.map((x) => (x === limit ? { ...x, rule: "otherwise" } : x)) }, c.id), says: "No more follow-ups.", focus: l.a };
  }
  const named = f.boxes.filter((b) => b.title.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").trim() === say || STEP[b.kind]?.test(say));
  const b = named.length === 1 ? named[0] : undefined;
  if (!b || (b.kind === "signal" && starts(f).length < 2 && !into(f, b.id).length)) return null;
  if (b.kind === "signal" && !into(f, b.id).length) {
    // A start goes with everything only it led to.
    const kept = new Set(starts(f).filter((x) => x.id !== b.id).flatMap((x) => after(f, x.id)));
    const gone = after(f, b.id).filter((id) => !kept.has(id));
    return { flow: gone.reduce(removeBox, f), says: `“${b.title}” is out.`, focus: starts(f).find((x) => x.id !== b.id)?.id ?? "" };
  }
  const next = outs(f, b.id)[0];
  const g = next ? { ...f, links: f.links.flatMap((l) => (!l.tie && l.b === b.id ? (l.a === next.b ? [] : [{ ...l, b: next.b }]) : [l])) } : f;
  let gone = removeBox(g, b.id);
  // What only it led to has nobody coming any more.
  const live = new Set(mainline(gone));
  for (const id of after(f, b.id)) if (!live.has(id)) gone = removeBox(gone, id);
  return { flow: gone, says: `“${b.title}” is out.`, focus: next?.b ?? into(f, b.id)[0]?.a ?? "" };
};

const RUN = /^(?:(?:ok|okay|now|please|let's|lets|can you|and)\s+)*(?:run|play|try|test|go|start|watch|show)(?:\s+(?:it|this|that|me))?(?:\s+(?:again|now|go|run|out|work|through|working|please))*$/;
export const said = (words: string, flow: Flow): Said | null => {
  const raw = words.trim().replace(/[’‘]/g, "'").replace(/\s+/g, " ").replace(/^(?:(?:ok|okay|please|hey|now|actually|can you|could you|let's|lets)[, ]+)+/i, "");
  const s = raw.toLowerCase().replace(/[.!?]+$/, "");
  if (!s || s.length > 120) return null;
  if (/^(?:undo|undo (?:that|it)|go back|take (?:that|it) back|never ?mind|put it back|revert(?: that| it)?)$/.test(s)) return { act: "undo" };
  if (/^(?:redo|redo (?:that|it)|put (?:that|it) back again)$/.test(s)) return { act: "redo" };
  if (RUN.test(s)) return { act: "run" };
  return follow(s, flow) ?? price(s, flow) ?? waits(s, flow) ?? often(s, flow) ?? first(s, flow) ?? narrow(s, raw, flow) ?? another(s, raw, flow) ?? out(s, flow);
};
// A start with nobody on it is the next thing to fill in.
export const needsList = (f: Flow): Box | undefined => starts(f).find((b) => b.sort === LISTED && !b.holds);
export const putIn = (f: Flow, l: Link, box: Box): Flow => between(f, l, box);
export const putAfter = (f: Flow, id: string, box: Box): Flow => (outs(f, id).length === 1 ? following(f, id, box) : addBox(f, box, id));
