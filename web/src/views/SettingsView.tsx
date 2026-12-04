// Set once and left alone: which tools Claude may read for this product, who you are
// (shared by every product), and the rules your copy follows (mostly made from your own
// edits). One sheet, three sections.

import type { StrategyRule } from "@core/types.ts";
import { ConnectorsView } from "./ConnectorsView";
import { YouView } from "./YouView";

const RULE_WORDS = (r: StrategyRule): string => {
  if (r.kind === "avoid") return `Never say “${r.value}”`;
  if (r.kind === "replace") {
    const [from, to] = r.value.split("->").map((x) => x.trim());
    return `Say “${to ?? ""}”, not “${from ?? ""}”`;
  }
  if (r.kind === "max_words") return `At most ${r.value} words`;
  if (r.kind === "max_items") return `At most ${r.value} items`;
  return r.value;
};

export function SettingsView({ product, productName, rules, onChanged }: { product: string; productName: string; rules: StrategyRule[]; onChanged: () => void }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <section aria-label="Tools" className="border-b border-border">
        <h2 className="px-6 pt-5 text-sm font-medium">Tools Claude may read for {productName}</h2>
        <ConnectorsView product={product} productName={productName} onChanged={onChanged} />
      </section>
      <section aria-label="You" className="border-b border-border">
        <h2 className="px-6 pt-5 text-sm font-medium">You, across every product</h2>
        <YouView />
      </section>
      <section aria-label="Rules" className="space-y-2 px-6 py-5">
        <h2 className="text-sm font-medium">Rules your copy follows</h2>
        {rules.length === 0 ? (
          <p className="text-sm text-muted-foreground">None yet. When you cut or swap words in copy, Tract offers to make it a rule.</p>
        ) : (
          <ul className="divide-y divide-border rounded-panel ring-1 ring-border">
            {rules.map((r) => (
              <li key={r.id} className="px-3.5 py-2.5 text-sm">
                {RULE_WORDS(r)}
                {r.scope !== "global" && <span className="text-muted-foreground"> · {r.scope.replace(":", ": ")}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
