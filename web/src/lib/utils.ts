import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Our own type sizes, or they'd be read as colours and dropped beside one.
const twMerge = extendTailwindMerge({ extend: { theme: { text: ["lede", "lead", "second", "third", "money", "quote"] } } });

export const cn = (...inputs: ClassValue[]): string => twMerge(clsx(inputs));

// "1 card", "3 cards": a count with its word, singular for one.
export const plural = (n: number, word: string, many = `${word}s`): string => `${n} ${n === 1 ? word : many}`;

// A folder path as the person reads it: their home folder as "~".
export const tildeDir = (dir: string): string => dir.replace(/^\/Users\/[^/]+/, "~");

// A stored day (YYYY-MM-DD, or a timestamp) as the person's locale writes a month and day: "Dec 6".
export const monthDay = (d: string): string => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

// Time from `at` to `now` (both ms), short: "now", "5m", "3h", "2d".
export const sinceShort = (at: number, now: number): string => {
  const m = Math.max(0, Math.round((now - at) / 60_000));
  return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};
