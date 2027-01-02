// Set once and left alone: which tools Claude may read for this product, who you are
// (shared by every product), and the rules your copy follows (mostly made from your own
// edits), and taking a business out of Cofork. One sheet. Opened from the home, it asks which product's tools and
// rules first; from a product, it's that one.

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { ProductSummary, StrategyRule } from "@core/types.ts";
import { api } from "@/lib/api";
import { HOSTED } from "@/lib/hosted";
import { keys } from "@/lib/queries";
import { ConnectorsView } from "./ConnectorsView";
import { DailyBudget } from "./DailyBudget";
import { RemoveBusiness } from "./RemoveBusiness";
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

export function SettingsView({ product: given, products, onChanged }: { product: string | null; products: ProductSummary[]; onChanged: () => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const product = given ?? (products.some((p) => p.id === picked) ? picked : (products[0]?.id ?? null));
  const productName = products.find((p) => p.id === product)?.name ?? "";
  const offer = useQuery({ queryKey: keys.offer(product ?? ""), queryFn: () => api.offer(product ?? ""), enabled: product !== null });
  const rules: StrategyRule[] = offer.data?.product === product ? (offer.data?.rules ?? []) : [];
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {HOSTED && (
        <section aria-label="Access and data" className="border-b border-border px-6 py-5">
          <h2 className="text-sm font-medium">Agents and your data</h2>
          <p className="mt-1 text-sm text-muted-foreground">Connect an agent, see what each has read, or take everything with you.</p>
          <a href="/workspace" className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-foreground underline underline-offset-4">Open</a>
        </section>
      )}
      {product && (
        <section aria-label="Tools" className="border-b border-border">
          {given === null && products.length > 1 ? (
            <h2 className="flex flex-wrap items-center gap-2 px-6 pt-5 text-sm font-medium">
              <label htmlFor="settings-product">What agents can use in</label>
              <select id="settings-product" value={product} onChange={(e) => setPicked(e.target.value)} className="h-8 rounded-tile bg-surface px-2 text-sm font-medium text-foreground ring-1 ring-border outline-none focus-visible:ring-selection">
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </h2>
          ) : (
            <h2 className="px-6 pt-5 text-sm font-medium">What agents can use</h2>
          )}
          <ConnectorsView key={product} product={product} productName={productName} onChanged={onChanged} />
        </section>
      )}
      <section aria-label="Daily budget" className="border-b border-border">
        <DailyBudget />
      </section>
      <section aria-label="You" className="border-b border-border">
        <h2 className="px-6 pt-5 text-sm font-medium">You, across every product</h2>
        <YouView />
      </section>
      <section aria-label="Rules" className="space-y-2 px-6 py-5">
        <h2 className="text-sm font-medium">Rules your copy follows{given === null && productName ? ` in ${productName}` : ""}</h2>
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
      {product && (
        <section aria-label="Remove" className="border-t border-border px-6 py-5">
          <RemoveBusiness key={product} space={product} name={productName || product} onGone={onChanged} />
        </section>
      )}
    </div>
  );
}
