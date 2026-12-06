// A piece of copy being edited: the words as typed, saved after a pause (several quick edits go
// out as one save), what the server has, its word checks, and the cuts and swaps you made by hand
// offered as rules.

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Verdict } from "@core/checks.ts";
import { removedPhrases, swappedPhrases } from "@core/edits.ts";
import type { Asset } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { api, type AssetPatch } from "@/lib/api";
import { messageOf } from "@/lib/utils";

type Fields = { title: string; body: string; to: string };
type Swap = { from: string; to: string };

const fieldsOf = (a: Asset): Fields => ({ title: a.title, body: a.body, to: a.to ?? "" });
const differs = (f: Fields, a: Asset): boolean => f.title !== a.title || f.body !== a.body || f.to !== (a.to ?? "");
// Claude's suggestion came or went, or the words changed elsewhere.
const moved = (a: Asset, b: Asset): boolean => a.hash !== b.hash || JSON.stringify(a.suggested) !== JSON.stringify(b.suggested);

export function useDraft(product: string, asset: Asset, onChanged: () => void) {
  const [fields, setFields] = useState<Fields>(() => fieldsOf(asset));
  const [saved, setSaved] = useState<Asset>(asset);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const [offers, setOffers] = useState<{ cuts: string[]; swaps: Swap[] }>({ cuts: [], swaps: [] });
  // The words as last saved, to see what you cut or swapped since.
  const baseline = useRef(asset.body);
  const pending = useRef<AssetPatch>({});
  const timer = useRef<number | undefined>(undefined);

  // A suggestion Claude adds while this is open, or one you accept, shows here without a reload.
  const [seen, setSeen] = useState(asset);
  if (asset !== seen) {
    setSeen(asset);
    if (status !== "saving" && moved(asset, saved)) {
      setSaved(asset);
      if (asset.hash !== saved.hash) setFields(fieldsOf(asset));
    }
  }

  const loadVerdict = () => {
    api.assets(product).then(
      (all) => setVerdict(all.find((a) => a.id === asset.id)?.verdict ?? null),
      (e: unknown) => setError(messageOf(e)),
    );
  };
  const load = useEffectEvent(loadVerdict);
  useEffect(() => {
    load();
    return () => window.clearTimeout(timer.current);
  }, [product, asset.id]);

  const offer = (body: string) => {
    const swaps = swappedPhrases(baseline.current, body);
    const cuts = removedPhrases(baseline.current, body).filter((c) => c.split(/\s+/).length >= 2 && !swaps.some((x) => x.from === c));
    baseline.current = body;
    if (swaps.length || cuts.length) setOffers((o) => ({ cuts: [...new Set([...cuts, ...o.cuts])].slice(0, 3), swaps: [...swaps, ...o.swaps].slice(0, 3) }));
  };
  const flush = () => {
    const patch = pending.current;
    pending.current = {};
    api.saveAsset(product, asset.id, patch).then(
      (a) => {
        setSaved(a);
        setStatus("saved");
        setError(null);
        if (patch.body !== undefined) offer(patch.body);
        onChanged();
        loadVerdict();
      },
      (e: unknown) => {
        setStatus("idle");
        setError(messageOf(e));
      },
    );
  };
  const edit = (change: Partial<Fields>) => {
    setFields((f) => ({ ...f, ...change }));
    const to = change.to === undefined ? {} : { to: change.to.trim() || null };
    pending.current = { ...pending.current, ...change, ...to };
    setStatus("saving");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 600);
  };
  const act = (work: Promise<Asset>) => {
    work.then(
      (a) => {
        setSaved(a);
        setError(null);
        onChanged();
        loadVerdict();
      },
      (e: unknown) => setError(messageOf(e)),
    );
  };
  const decide = (accept: boolean) => {
    api.decideAsset(product, asset.id, accept).then(
      (a) => {
        setSaved(a);
        setFields(fieldsOf(a));
        baseline.current = a.body;
        onChanged();
        loadVerdict();
      },
      (e: unknown) => setError(messageOf(e)),
    );
  };
  const dirty = status === "saving" || differs(fields, saved);
  return {
    ...fields,
    saved,
    verdict,
    status,
    error,
    setError,
    offers,
    setOffers,
    dirty,
    approved: Boolean(saved.approved) && !dirty,
    failing: verdict?.checks.filter((c) => !c.ok) ?? [],
    edit,
    act,
    decide,
  };
}

export type Draft = ReturnType<typeof useDraft>;

// What you cut or swapped by hand, offered as a rule for next time.
export function Offers({ d, product }: { d: Draft; product: string }) {
  const { cuts, swaps } = d.offers;
  if (!cuts.length && !swaps.length) return null;
  const rule = (value: string, kind: "avoid" | "replace", drop: () => void) => void api.commitRule(product, { scope: "global", kind, value }).then(drop, (e: unknown) => d.setError(messageOf(e)));
  const rows = [
    ...swaps.map((s) => ({ key: `${s.from}>${s.to}`, text: `Say “${s.to}”, not “${s.from}”`, keep: () => rule(`${s.from} -> ${s.to}`, "replace", () => d.setOffers((o) => ({ ...o, swaps: o.swaps.filter((x) => x !== s) }))) })),
    ...cuts.map((c) => ({ key: c, text: `Never say “${c}”`, keep: () => rule(c, "avoid", () => d.setOffers((o) => ({ ...o, cuts: o.cuts.filter((x) => x !== c) }))) })),
  ];
  return (
    <section aria-label="Make it a rule" className="space-y-2 rounded-panel bg-muted/60 p-3 text-sm">
      <p className="text-muted-foreground">Keep doing this in future drafts?</p>
      {rows.map((r) => (
        <div key={r.key} className="flex flex-wrap items-center gap-2">
          <span className="text-foreground">{r.text}</span>
          <Button size="sm" variant="secondary" onClick={r.keep}>
            Always
          </Button>
        </div>
      ))}
      <Button size="sm" variant="ghost" onClick={() => d.setOffers({ cuts: [], swaps: [] })}>
        Not now
      </Button>
    </section>
  );
}
