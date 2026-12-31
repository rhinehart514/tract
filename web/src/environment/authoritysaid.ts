// A sentence that says what agents may do on their own, read into the exact limits (docs/adr/0052). Pure.
// It only fills the form in: what will happen is written by the side that holds to it, and a person says
// yes to that. Anything not understood is said back, never guessed.

import { addDays, localDay, realDay } from "../../../src/core/dates.ts";

export interface Limits {
  // Connected tools, and channels, it covers.
  use: string[];
  channels: string[];
  times: number | null;
  per: "day" | "week";
  spend: number | null;
  spendADay: number | null;
  apart: number | null;
  from: string;
  to: string;
  weekdays: boolean;
  until: string;
  // Left empty: every business.
  businesses: string[];
  agents: string[];
  never: boolean;
  rules: string[];
  unread: string[];
}

const CHANNELS: [RegExp, string][] = [[/\be-?mails?(?:ing)?\b|\bmails?\b/, "email"], [/\bsms\b|\btexts?\b|\btexting\b/, "sms"], [/\blinkedin\b/, "linkedin"], [/\breddit\b/, "reddit"], [/\bbluesky\b/, "bluesky"], [/\btweets?\b|\btwitter\b|\bon x\b/, "x"], [/\bdiscord\b/, "discord"], [/\bslack\b/, "slack"]];
const NUMBERS: Record<string, number> = { once: 1, one: 1, a: 1, an: 1, two: 2, twice: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, fourteen: 14, twenty: 20, thirty: 30, fifty: 50, hundred: 100 };
const N = "(\\d[\\d,]*|once|twice|one|an?|two|three|four|five|six|seven|ten|fourteen|twenty|thirty|fifty|hundred)";
const num = (s: string): number => NUMBERS[s] ?? Number(s.replace(/,/g, ""));
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const pad = (n: number) => String(n).padStart(2, "0");
const lastOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
// The next time that month and day come round.
const ahead = (m: number, d: number, today: string): string => {
  const y = Number(today.slice(0, 4));
  const day = `${y}-${pad(m)}-${pad(d)}`;
  return day >= today ? day : `${y + 1}-${pad(m)}-${pad(d)}`;
};
const clock = (h: string, m: string | undefined, half: string | undefined, late: boolean): string => {
  let n = Number(h) % (half ? 12 : 24);
  if (half === "pm" || (!half && late && n <= 8)) n += 12;
  return `${pad(n)}:${m ?? "00"}`;
};
const DULL = new Set("follow ups followup followups up a an the to of for on in at and or but may can could should let lets allow allows allowed agent agents it its them they their my our i we you send sends sending post posting reply replying do does with without asking ask me first up most more than no not only just please also per each every any all day week business businesses people person anyone someone spend spending money use using can't don't dont is are be will would own behalf automatically routine things stuff is as by from that this these those new give authority yes".split(" "));

export const readAuthority = (text: string, o: { tools: { id: string; name: string }[]; businesses: { id: string; name: string }[]; today?: string }): Limits => {
  const today = o.today ?? localDay();
  const out: Limits = { use: [], channels: [], times: null, per: "day", spend: null, spendADay: null, apart: null, from: "", to: "", weekdays: false, until: addDays(today, 30), businesses: [], agents: [], never: false, rules: [], unread: [] };
  let t = ` ${text.toLowerCase().replace(/[’]/g, "'")} `;
  const take = (re: RegExp, f: (m: RegExpExecArray) => unknown) => {
    const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
    let m: RegExpExecArray | null;
    while ((m = g.exec(t))) {
      if (f(m) === false) continue;
      t = `${t.slice(0, m.index)} ${" ".repeat(Math.max(0, m[0].length - 2))} ${t.slice(m.index + m[0].length)}`;
    }
  };
  // Rules in words come off first: what's inside them isn't a limit.
  take(/\b(?:but\s+|and\s+)?(?:never|don't|do not|no)\s+(mention(?:ing)?|promis(?:e|ing)|offer(?:ing)?|quot(?:e|ing)|discuss(?:ing)?|say(?:ing)?|call(?:ing)?)\b([^.;,]*)/, (m) => out.rules.push(`Don't ${(m[1] ?? "").replace(/ing$/, "").replace(/^(promis|quot|discuss)$/, (w) => (w === "discuss" ? w : `${w}e`))}${(m[2] ?? "").trimEnd()}`));
  take(/\brules?\s*:\s*([^.;]+)/, (m) => out.rules.push((m[1] ?? "").trim()));
  if (/^\s*(never|forbid|don't|do not|no agent|nobody|stop)\b/.test(t)) {
    out.never = true;
    take(/^\s*(never|forbid|don't|do not|no agent|nobody|stop)\b( let)?/, () => undefined);
  }
  take(new RegExp(`\\b(?:(?:no )?(?:one|anyone|nobody|the same person|a person|each person)[^.;,]*?)?(?:once|one message|one)\\s+(?:per person\\s+|to a person\\s+|to anyone\\s+)?(?:in|every)\\s+${N}\\s+days?(?:\\s+(?:per|to each|to any one)\\s+person)?`), (m) => (out.apart = num(m[1] ?? "")));
  take(new RegExp(`\\b${N}\\s+days?\\s+(?:apart|between)[^.;,]*`), (m) => (out.apart = num(m[1] ?? "")));
  take(/\$\s?(\d[\d,]*(?:\.\d+)?)\s*(k)?\s*(?:dollars\s*)?(a day|per day|daily|each day|a week|per week|weekly|in all|in total|total|altogether|overall)?/, (m) => {
    const n = Number((m[1] ?? "").replace(/,/g, "")) * (m[2] ? 1000 : 1);
    if (/day|daily/.test(m[3] ?? "")) out.spendADay = n;
    else if (/week/.test(m[3] ?? "")) out.unread.push(`$${n} a week (money is limited by the day or in all)`);
    else out.spend = n;
  });
  take(new RegExp(`\\b(?:(?:up to|at most|no more than|max(?:imum)?(?: of)?)\\s+)?${N}\\s*(?:times|e-?mails?|mails?|messages?|posts?|replies|sends?|texts?)?\\s+(?:a|per|each|every)\\s+(day|week)\\b`), (m) => {
    out.times = num(m[1] ?? "");
    out.per = m[2] === "week" ? "week" : "day";
    for (const [re, id] of CHANNELS) if (re.test(m[0]) && !out.channels.includes(id)) out.channels.push(id);
  });
  take(/\b(daily|weekly)\b/, (m) => {
    if (out.times === null) out.times = 1;
    out.per = m[1] === "weekly" ? "week" : "day";
  });
  take(new RegExp(`\\b(?:up to|at most|no more than)\\s+${N}\\s*(?:times|e-?mails?|messages?|posts?|replies|sends?)?`), (m) => (out.times = num(m[1] ?? "")));
  take(/\b(?:only\s+)?(?:between|from)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s+(?:and|to|-)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/, (m) => {
    out.from = clock(m[1] ?? "", m[2], m[3], false);
    out.to = clock(m[4] ?? "", m[5], m[6], true);
  });
  take(/\b(?:only\s+)?(?:on\s+)?(?:weekdays(?:\s+only)?|week\s?days|monday\s+(?:to|through|thru|-)\s+friday|mon(?:\s*-\s*|\s+to\s+)fri|work(?:ing)?\s?days)\b|\b(?:not|never)\s+(?:on\s+|at\s+)?(?:the\s+)?weekends?\b|\b(?:weekends off|no weekends)\b/, () => (out.weekdays = true));
  take(/\b(?:in |during )?(?:business|office|working) hours\b/, () => ([out.from, out.to] = ["09:00", "17:00"]));
  take(/\b(?:until|till|through|thru|ending)\s+(?:the )?(\d{4}-\d{2}-\d{2})/, (m) => (realDay(m[1] ?? "") ? (out.until = m[1] ?? "") : false));
  take(new RegExp(`\\b(?:until|till|through|thru|ending)\\s+(?:the )?(?:end of )?(${MONTHS.map((m) => (m === "september" ? "sep(?:t(?:ember)?)?" : `${m.slice(0, 3)}(?:${m.slice(3)})?`)).join("|")})\\b\\.?(?:\\s+(\\d{1,2})(?:st|nd|rd|th)?)?`), (m) => {
    const mo = MONTHS.findIndex((x) => x.startsWith((m[1] ?? "").slice(0, 3))) + 1;
    const year = Number(ahead(mo, lastOf(Number(today.slice(0, 4)), mo), today).slice(0, 4));
    out.until = m[2] ? ahead(mo, Number(m[2]), today) : `${year}-${pad(mo)}-${pad(lastOf(year, mo))}`;
  });
  take(new RegExp(`\\b(?:until|till|through|thru)\\s+(?:next )?(${DAYS.join("|")})`), (m) => {
    const want = DAYS.indexOf(m[1] ?? "");
    const now = new Date(`${today}T12:00:00Z`).getUTCDay();
    out.until = addDays(today, ((want - now + 7) % 7) || 7);
  });
  take(new RegExp(`\\bfor\\s+(?:the next\\s+)?${N}?\\s*(days?|weeks?|months?|quarter|year)\\b`), (m) => {
    const n = m[1] ? num(m[1]) : 1;
    const unit = m[2] ?? "";
    out.until = addDays(today, n * (unit.startsWith("day") ? 1 : unit.startsWith("week") ? 7 : unit.startsWith("month") ? 30 : unit === "quarter" ? 91 : 365));
  });
  take(/\b(?:this month|until the end of the month|to the end of the month)\b/, () => (out.until = `${today.slice(0, 7)}-${pad(lastOf(Number(today.slice(0, 4)), Number(today.slice(5, 7))))}`));
  take(/\b(?:only\s+)?(claude(?:\s+code)?|codex|cursor|gemini|devin)(?:\s+only)?\b/, (m) => {
    // As the agents call themselves, so what's read back is who it's about.
    const name = (m[1] ?? "").replace(/\s+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    if (!out.agents.includes(name)) out.agents.push(name);
  });
  // Longest names first, so one business's name inside another's doesn't win.
  for (const b of [...o.businesses].sort((a, c) => c.name.length - a.name.length)) {
    const name = b.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    take(new RegExp(`(?<![\\p{L}\\p{N}])${name}(?:'s)?(?![\\p{L}\\p{N}])`, "u"), () => (out.businesses.includes(b.id) || out.businesses.push(b.id)));
  }
  take(/\b(?:all|every|each)\s+(?:of\s+)?(?:my\s+|the\s+)?business(?:es)?\b|\beverywhere\b/, () => (out.businesses = []));
  for (const tool of o.tools) {
    const words = [...new Set([tool.id, tool.name].map((w) => w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))];
    take(new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.join("|")})(?![\\p{L}\\p{N}])`, "u"), () => (out.use.includes(tool.id) || out.use.push(tool.id)));
  }
  for (const [re, id] of CHANNELS) take(re, () => (out.channels.includes(id) || out.channels.push(id)));
  const rest = (t.match(/[\p{L}\p{N}'$]+/gu) ?? []).filter((w) => !DULL.has(w));
  out.unread.push(...new Set(rest));
  return out;
};

// What the protocol is asked, from the limits as they stand on screen. `all`: asked of every business.
export const authorityInput = (l: Limits, all: boolean): Record<string, unknown> => ({
  ...(l.use.length ? { use: l.use.map((capability) => ({ capability })) } : {}),
  ...(l.channels.length ? { channels: l.channels } : {}),
  until: l.until,
  per: l.per,
  ...(l.never
    ? { never: true }
    : { ...(l.times ? { times: l.times } : {}), ...(l.spend !== null ? { spend: l.spend } : {}), ...(l.spendADay !== null ? { spend_a_day: l.spendADay } : {}), ...(l.apart ? { apart: l.apart } : {}) }),
  ...(l.agents.length ? { agents: l.agents } : {}),
  ...(l.from && l.to ? { hours: { from: l.from, to: l.to } } : {}),
  ...(l.weekdays && !l.never ? { weekdays: true } : {}),
  rules: l.rules,
  ...(all && l.businesses.length ? { in: l.businesses } : {}),
});
