// What a state means, as a shape and a colour beside its words. The words always show; the shape is
// different for each, so nothing rests on telling red from green.

import type { State, Tone } from "@protocol/types.ts";
import { dayWords } from "@protocol/words.ts";
import { cn } from "@/lib/utils";

const INK: Record<Tone, string> = { good: "text-success", bad: "text-destructive", wait: "text-foreground/60", quiet: "text-foreground/40" };

// Drawn around 0,0, so it sits on a line as well as beside a word.
export function Mark({ tone, r = 4 }: { tone: Tone; r?: number }) {
  const cls = cn(INK[tone], "stroke-background forced-colors:stroke-[Canvas]");
  if (tone === "good") return <circle r={r} fill="currentColor" strokeWidth={2} paintOrder="stroke" className={cls} />;
  if (tone === "bad") return <path d={`M0,${-r * 1.25}L${r * 1.25},0L0,${r * 1.25}L${-r * 1.25},0Z`} fill="currentColor" strokeWidth={2} paintOrder="stroke" className={cls} />;
  if (tone === "wait") return <circle r={r - 0.75} strokeWidth={1.5} className={cn(INK[tone], "fill-background stroke-current")} />;
  return <path d={`M${-r},0H${r}`} strokeWidth={1.5} strokeLinecap="round" className={cn(INK[tone], "stroke-current")} />;
}

export function Shape({ tone, className }: { tone: Tone; className?: string }) {
  return (
    <svg viewBox="-6 -6 12 12" aria-hidden="true" className={cn("size-3 shrink-0", className)}>
      <Mark tone={tone} />
    </svg>
  );
}

// A sentence that starts with its state's own words isn't given them twice.
const past = (says: string, label: string): string | null => (says.toLowerCase().startsWith(label.toLowerCase()) ? says.slice(label.length) : null);

// The state in words, then what there is to say, as one line.
export function StateSays({ state, says, name, day, className }: { state?: State | undefined; says: string; name: string; day?: string | undefined; className?: string }) {
  const rest = says === name ? "" : says;
  const after = state ? past(rest, state.label) : null;
  return (
    <p className={cn("text-xs text-muted-foreground tabular-nums", className)}>
      {state && (
        <>
          <Shape tone={state.tone} className="mr-1.5 -mt-0.5 inline-block align-middle" />
          <span className={cn("font-medium", state.tone === "bad" ? "text-destructive" : state.tone === "good" ? "text-success" : "text-foreground")}>{state.label}</span>
        </>
      )}
      {after !== null ? (after === "." ? "" : after) : rest && <>{state && <span aria-hidden="true"> · </span>}{state && <span className="sr-only">. </span>}{rest}</>}
      {day && ` · ${dayWords(day)}`}
    </p>
  );
}
