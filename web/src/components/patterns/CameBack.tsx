// What came back on a piece of copy, one quiet row per result, newest first: the amount, the tool, and where
// the result came from (pulled from a tool by Tract, recorded by an agent, added by a person). Not real stops
// one counting toward the copy, the bet and races; Undo is in the toast (docs/canvas.md "Trust").
import { kindWords, moneyWords, ORIGIN_WORDS, originOf, type Outcome } from "@core/outcomes.ts";
import { api } from "@/lib/api";
import { toast } from "@/components/ui/toast";

export function CameBack({ product, results, onChanged, limit = 5 }: { product: string; results: Outcome[]; onChanged: () => void; limit?: number }) {
  const list = results.slice(-limit).reverse();
  if (!list.length) return null;
  const notReal = async (o: Outcome) => {
    await api.notReal(product, o.id);
    onChanged();
    toast.show("Marked not real: it no longer counts", { label: "Undo", run: () => void api.real(product, o.id).then(onChanged) });
  };
  return (
    <ul className="-my-0.5" aria-label="Results on this copy">
      {list.map((o) => (
        <li key={o.id} className="group flex items-baseline gap-2 py-0.5 text-xs">
          <span className="shrink-0 font-medium text-foreground tabular-nums">{o.currency ? moneyWords(o.currency, o.value) : kindWords(o.kind, o.value)}</span>
          <span className="min-w-0 flex-1 truncate text-muted-foreground">
            {o.source} · {ORIGIN_WORDS[originOf(o)]}
          </span>
          <button
            type="button"
            onClick={() => void notReal(o)}
            className="shrink-0 text-muted-foreground opacity-0 outline-none group-hover:opacity-100 hover:text-foreground focus-visible:underline focus-visible:opacity-100"
            aria-label={`Not real: ${o.currency ? moneyWords(o.currency, o.value) : kindWords(o.kind, o.value)} from ${o.source}`}
          >
            Not real
          </button>
        </li>
      ))}
    </ul>
  );
}
