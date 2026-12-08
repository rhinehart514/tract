import { READERS } from "@core/binding.ts";
import type { NumberCard, NumberSource } from "@core/cards.ts";
import { kindWords } from "@core/outcomes.ts";
import type { ArchNode, Reading, Workspace } from "@core/types.ts";
import { leadOf } from "@core/noise.ts";
import { amount, Sparkline, Trend } from "@/lib/arch";
import { powersFor } from "../plain";

// What would measure a number that has none yet, in a few plain words.
export const measuredBy = (s: NumberSource): string => {
  if (s.from === "bet") return "The bet's results, once they come back by ref";
  if (s.from === "reading") return s.label ? `A tool's reading of “${s.label}”` : "A tool's reading on this card";
  if (!s.kind || s.kind === "other") return "Results by ref, once this copy goes out";
  return `${READERS[s.kind].say} counts ${kindWords(s.kind, 2).replace(/^2 /, "")} by ref`;
};

// The card's Measure ask, as every card's panel has it, named for what the number counts.
export const measureAsk = (c: NumberCard, node: ArchNode): string => powersFor({ ...node, label: c.label }).measure.ask;

// One number beside what produced it: its label, the value large, which way it moved, and its last
// values as a line. Nothing measuring it yet says what would; never a sample.
export function NumberFace({ card }: { card: NumberCard }) {
  const moved: Reading | null = card.value === null ? null : { nodeId: card.id, label: card.label, value: card.value, before: card.before, history: card.history, period: card.period, source: "", at: "" };
  return (
    <span className="block px-3.5 py-3">
      <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <span className="min-w-0 truncate">{card.label}</span>
        {moved && <Trend r={moved} className="ml-auto shrink-0 text-[11px]" />}
      </span>
      {card.value === null ? (
        <>
          <span className="mt-1 block text-[13px] text-foreground">Nothing measures it yet</span>
          <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{measuredBy(card.source)}</span>
        </>
      ) : (
        <span className="mt-0.5 flex items-end justify-between gap-3">
          <span className="text-2xl leading-tight font-medium tracking-tight text-foreground tabular-nums">{amount(card.value)}</span>
          <Sparkline values={card.history.slice(-12)} className="mb-1.5 text-muted-foreground" />
        </span>
      )}
      {card.period && card.value !== null && <span className="block text-[11px] text-muted-foreground">{card.period}</span>}
    </span>
  );
}

// The Measure capability on an empty number, under its face: the same ask its panel's Measure makes.
export function NumberMeasure({ card, node, onAsk }: { card: NumberCard; node: ArchNode; onAsk: (instruction: string, asked: string) => void }) {
  if (card.value !== null) return null;
  return (
    <span className="flex px-3 pb-2.5">
      <button type="button" onClick={() => onAsk(measureAsk(card, node), "Measure")} className="rounded-md px-2 py-1 text-[12px] text-foreground ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection">
        Measure
      </button>
    </span>
  );
}

// Where a number shown from a card comes from: a copy card's results by ref; else the card's own lead
// reading; else the results of its copy that has come back the most. Null when nothing on it is countable.
export const numberSourceOf = (n: ArchNode, ws: Pick<Workspace, "readings" | "assets" | "results">): NumberSource | null => {
  if (n.kind === "copy" && n.copy) return { from: "results", asset: n.copy };
  const lead = leadOf(ws.readings[n.id]);
  if (lead) return { from: "reading", card: n.id, label: lead.label };
  const mine = ws.assets.filter((a) => a.card === n.id).sort((a, b) => (ws.results[b.id]?.totals.outcomes ?? 0) - (ws.results[a.id]?.totals.outcomes ?? 0));
  const first = mine[0];
  return first ? { from: "results", asset: first.id } : null;
};
