// Set once and left alone: which tools Claude may read for this product, who you are
// (shared by every product), and the rules your copy follows (mostly made from your own
// edits). One sheet, four sections (the fourth, which keys work alone). Opened from the home, it asks which product's tools and
// rules first; from a product, it's that one.

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { ProductSummary, StrategyRule } from "@core/types.ts";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { SINGLE_KEYS, singleKeysOn, writePref } from "@/lib/boardview";
import { keys } from "@/lib/queries";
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

export function SettingsView({ product: given, products, onChanged }: { product: string | null; products: ProductSummary[]; onChanged: () => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const product = given ?? (products.some((p) => p.id === picked) ? picked : (products[0]?.id ?? null));
  const productName = products.find((p) => p.id === product)?.name ?? "";
  const offer = useQuery({ queryKey: keys.offer(product ?? ""), queryFn: () => api.offer(product ?? ""), enabled: product !== null });
  const rules: StrategyRule[] = offer.data?.product === product ? (offer.data?.rules ?? []) : [];
  const [single, setSingle] = useState(singleKeysOn);
  useEffect(() => {
    const was = document.title;
    document.title = "Settings – Tract";
    return () => {
      document.title = was;
    };
  }, []);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {product && (
        <section aria-label="Tools" className="border-b border-border">
          {given === null && products.length > 1 ? (
            <h2 className="flex flex-wrap items-center gap-2 px-6 pt-5 text-sm font-medium">
              <label htmlFor="settings-product">Tools Claude may read for</label>
              <select id="settings-product" value={product} onChange={(e) => setPicked(e.target.value)} className="h-8 rounded-tile bg-surface px-2 text-sm font-medium text-foreground ring-1 ring-border outline-none focus-visible:ring-selection">
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </h2>
          ) : (
            <h2 className="px-6 pt-5 text-sm font-medium">Tools Claude may read for {productName}</h2>
          )}
          <ConnectorsView key={product} product={product} productName={productName} onChanged={onChanged} />
        </section>
      )}
      <section aria-label="You" className="border-b border-border">
        <h2 className="px-6 pt-5 text-sm font-medium">You, across every product</h2>
        <YouView />
      </section>
      <section aria-label="Keys" className="border-b border-border px-6 py-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-0.5">
            <h2 id="single-keys-label" className="text-sm font-medium">
              Single-letter shortcuts
            </h2>
            <p id="single-keys-says" className="text-sm text-pretty text-muted-foreground">
              Y, S, X on Today, V, H, N, C on the board, J, K at home. Turn off if you use speech input or press keys by accident.
            </p>
          </div>
          <Switch
            aria-labelledby="single-keys-label"
            aria-describedby="single-keys-says"
            checked={single}
            onCheckedChange={(on) => {
              writePref(SINGLE_KEYS, on ? "on" : "off");
              setSingle(on);
            }}
          />
        </div>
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
    </div>
  );
}
