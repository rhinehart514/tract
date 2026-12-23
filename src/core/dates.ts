// Dates a person types, read the way they meant them. Pure; the web app and the server both use it.

const iso = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// The day it is where the person is (YYYY-MM-DD, local time), now or at a given moment. The one
// "today" every surface uses: the server, the CLI, MCP and the app. Never the UTC day: in the
// evening west of Greenwich that's already tomorrow, and days left would disagree by one.
export const localDay = (at: Date | number = new Date()): string => iso(new Date(at));

// A stored time in milliseconds, or null when it can't be read. The database stamps UTC with no zone
// ("2026-12-23 04:55:00"), which Date.parse reads as local: five hours late in Buffalo. A bare day is
// that day's start where the person is.
export const momentOf = (stored: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?)?$/.exec(stored.trim());
  const t = !m ? Date.parse(stored) : m[4] ? Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}${m[5] ?? "Z"}`) : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  return Number.isNaN(t) ? null : t;
};

// The day a stored time was where the person is: a bare day as it is, a full time in local days.
export const dayOf = (stored: string): string => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(stored)) return stored;
  const t = momentOf(stored);
  return t === null ? stored.slice(0, 10) : localDay(t);
};

// Whole days from today (local) to `by` (YYYY-MM-DD); negative once it's passed; null with no date.
// The one count of days left: "71d left" in the CLI is "71d left" in the app.
export const daysLeft = (by: string | null | undefined, at: Date | number = new Date()): number | null => {
  if (!by) return null;
  const t = Date.parse(by.slice(0, 10));
  return Number.isNaN(t) ? null : Math.round((t - Date.parse(localDay(at))) / 86_400_000);
};

// A typed date as YYYY-MM-DD, "" when cleared, or null when it can't be read. A date with no year
// ("Jan 15", "3/2") is the next time that day comes round: browsers read it as 2001 otherwise.
export const readDate = (text: string, now: Date = new Date()): string | null => {
  const t = text.trim();
  if (!t) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return Number.isNaN(Date.parse(`${t}T00:00:00`)) ? null : t;
  // V8 reads almost anything as a date ("next blursday 2026"); a real one has a day number in it.
  if (!/\d/.test(t.replace(/\b\d{4}\b/, ""))) return null;
  const yearless = !/\b\d{4}\b/.test(t);
  if (!yearless) {
    const ms = Date.parse(t);
    return Number.isNaN(ms) ? null : iso(new Date(ms));
  }
  // "3/2" and "3/2/" read as month/day; a trailing slash or space before the year keeps both forms working.
  const withYear = (y: number) => Date.parse(/^\d{1,2}\/\d{1,2}$/.test(t) ? `${t}/${y}` : `${t} ${y}`);
  let ms = withYear(now.getFullYear());
  if (Number.isNaN(ms)) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (ms < today) ms = withYear(now.getFullYear() + 1);
  return iso(new Date(ms));
};

// A starting bet from what the file already says: the buyer, the price in the offer (or a
// price fact), and a test four weeks out. A person accepts or edits it; nothing is set until then.
export const suggestBet = (
  o: { audiences: { who: string }[]; offer: string; pricingTiers: { text: string }[] },
  now: Date = new Date(),
): { says: string; test: { by: string; pass: string } } | null => {
  const who = (o.audiences[0]?.who ?? "").split(/[,;(—–]| who | that /)[0]?.trim().replace(/\.$/, "") ?? "";
  const price = /\$\s?\d[\d,.]*(?:\s*(?:\/|a|per)\s*(?:month|mo|year|yr|seat|kit|user)\b)?/i.exec([o.offer, ...o.pricingTiers.map((t) => t.text)].join(" "))?.[0];
  if (!who || /^who pays/i.test(who) || !price) return null;
  const by = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 28);
  const lower = who.charAt(0).toLowerCase() + who.slice(1);
  const noun = lower.split(/\s+/).slice(0, 2).join(" ");
  return { says: `${who.charAt(0).toUpperCase()}${who.slice(1)} pay ${price}`, test: { by: iso(by), pass: `10 paying ${noun}` } };
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// A stored day (YYYY-MM-DD, or a full timestamp) in plain words: "Dec 6", with the year when it isn't this one.
export const shortDay = (day: string, now: Date = new Date()): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dayOf(day));
  if (!m) return day;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return `${MONTHS[mo - 1] ?? ""} ${d}${y === now.getFullYear() ? "" : `, ${y}`}`;
};

// Who made a claim, in the app's words: "you", or the agent's name.
const byWord = (by: string): string => (by === "you" || by === "human" ? "you" : by);

// When a claim's words started and who made them: "since Dec 6, by you".
export const sinceLine = (c: { since?: string; by?: string }, now: Date = new Date()): string =>
  [c.since ? `since ${shortDay(c.since, now)}` : "", c.by ? `by ${byWord(c.by)}` : ""].filter(Boolean).join(", ");
