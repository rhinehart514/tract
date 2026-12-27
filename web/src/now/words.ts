// What the record's answers are called and coloured, once, for every surface that shows them.
import { plainChange, type Answer, type Happened, type Part, type ShiftSeen } from "@core/record.ts";
import { monthDay } from "@/lib/utils";

export const many = (n: number): string => (n >= 10 ? Math.round(n).toLocaleString() : String(Math.round(n * 10) / 10));
export const fell = (s: Pick<ShiftSeen, "before" | "after">): boolean => s.after < s.before;

export const ANSWER: Record<Answer, { says: string; dot: string; fill: string }> = {
  worked: { says: "Worked", dot: "bg-success", fill: "fill-success" },
  seen: { says: "Seen more, hardly anyone came", dot: "bg-success/40", fill: "fill-success/50" },
  hurt: { says: "Went down after", dot: "bg-destructive", fill: "fill-destructive" },
  waiting: { says: "Too early to say", dot: "bg-foreground/50", fill: "fill-foreground/50" },
  none: { says: "No clear difference", dot: "bg-foreground/15", fill: "fill-foreground/15" },
};

export const moved = (before: number, now: number): string => {
  if (!before) return now ? "new" : "";
  const r = now / before;
  return r > 10 ? "mostly new" : r < 0.9 ? `down ${Math.round((1 - r) * 100)}%` : r > 1.9 ? `up ${Math.round(r * 10) / 10}×` : r > 1.1 ? `up ${Math.round((r - 1) * 100)}%` : "steady";
};

// "/events/*" is "Events"; a page keeps its path, which is what it's called on the web.
// Inside a part, what's in it is named from there: "/events/venue/x" is "venue/x".
export const partName = (about: string, inside?: string | null): string => {
  const folder = inside?.split(",").pop()?.match(/^(\/.+\/)\*$/)?.[1];
  if (folder && about.startsWith(folder) && about.length > folder.length && !about.endsWith("*")) return about.slice(folder.length);
  const m = /^\/([^/*]+)\/\*$/.exec(about.split(",").pop() ?? "");
  const words = m?.[1]?.replace(/[-_]/g, " ");
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : about === "/" ? "Home page" : about;
};

export const breakWords = (s: ShiftSeen): string => `${s.source} ${s.metric} ${fell(s) ? `fell ${Math.round((1 - s.after / Math.max(1, s.before)) * 100)}%` : s.before ? `rose ${Math.round((s.after / s.before) * 10) / 10}×` : "started"} on ${monthDay(s.day)}`;

// The same, short enough to sit under a name.
export const breakShort = (s: ShiftSeen): string => `${s.source === "Google search" ? "Search" : s.source.replace(/^Google /, "")} ${fell(s) ? `down ${Math.round((1 - s.after / Math.max(1, s.before)) * 100)}%` : s.before ? `up ${Math.round((s.after / s.before) * 10) / 10}×` : "started"} on ${monthDay(s.day)}`;

export const lineOf = (h: Happened | undefined, metric = "views") => h?.lines.find((l) => l.source === "Google search" && l.metric === metric) ?? h?.lines.find((l) => l.metric === metric) ?? h?.lines[0];
export const partsIn = (h: Happened | undefined, metric = "views"): Part[] => h?.parts.find((p) => p.source === "Google search" && p.metric === metric)?.parts ?? [];

export { plainChange };
