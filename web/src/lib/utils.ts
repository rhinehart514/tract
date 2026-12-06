import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]): string => twMerge(clsx(inputs));

// "1 card", "3 cards": a count with its word, singular for one.
export const plural = (n: number, word: string, many = `${word}s`): string => `${n} ${n === 1 ? word : many}`;

// A rejected promise's message, whatever was thrown.
export const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

// Today as YYYY-MM-DD, where the person is.
export const todayIso = (at = new Date()): string => at.toLocaleDateString("en-CA");

// "Jan 5" (or "Jan 5, 2027") for a YYYY-MM-DD date.
export const dateOf = (iso: string, year = false): string => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("en", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) });

// "5m", "3h", "2d" since a SQL or ISO time; "now" under a minute; "" when it can't be read.
export const ago = (time: string, now = Date.now()): string => {
  const t = Date.parse(time.includes("T") ? time : `${time.replace(" ", "T")}Z`);
  if (Number.isNaN(t)) return "";
  const m = Math.round((now - t) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
};

// "5m ago", or "just now", for a sentence.
export const agoWords = (time: string): string => {
  const a = ago(time);
  if (a === "now") return "just now";
  return a ? `${a} ago` : "";
};

// The time of day of a SQL or ISO time: "3:04 PM".
export const clockOf = (time: string): string => new Date(time.includes("T") ? time : `${time.replace(" ", "T")}Z`).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

// A short id from words: "Who you sell to" is "who-you-sell-to".
export const slug = (s: string, fallback = "card"): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || fallback;

// The first id from `base` that isn't taken: base, base-2, base-3…
export const freeId = (base: string, taken: Set<string>): string => {
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  return id;
};
