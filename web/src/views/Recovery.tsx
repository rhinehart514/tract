// A product whose .tract file is gone. Instead of an error: what happened, and three ways
// forward. Bring it back from git (when git knows the commit that deleted it), draft it again
// from the code, or stop tracking it. Your other products are untouched.

import { FileX, GitCommitHorizontal, RotateCcw } from "lucide-react";
import { useState } from "react";
import type { ProductSummary } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { api } from "@/lib/api";
import { messageOf, plural } from "@/lib/utils";

const home = (dir: string) => dir.replace(/^\/Users\/[^/]+/, "~");
const daysAgo = (at: string): string => {
  const d = Math.round((Date.now() - Date.parse(at)) / 86_400_000);
  if (d <= 0) return "today";
  return d === 1 ? "yesterday" : `${d} days ago`;
};

export function Recovery({ product, onDone, onDraft }: { product: ProductSummary; onDone: () => void; onDraft: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const lost = product.lost ?? null;
  const act = (p: Promise<unknown>) => {
    setBusy(true);
    setError(null);
    p.then(onDone, (e: unknown) => setError(messageOf(e))).finally(() => setBusy(false));
  };
  return (
    <main className="canvas-fill grid min-h-0 flex-1 place-items-center p-6">
      <section aria-labelledby="lost-title" className="w-full max-w-[520px] space-y-5 rounded-[18px] bg-background p-7 shadow-float ring-1 ring-border/60">
        <span className="grid size-10 place-items-center rounded-tile bg-muted">
          <FileX className="size-5 text-foreground" aria-hidden="true" />
        </span>
        <div className="space-y-2">
          <h1 id="lost-title" className="text-[22px] font-medium tracking-tight">
            {product.name} lost its .tract file
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Tract kept it in {home(product.dir)} and it isn't there any more. Your other products are fine.
          </p>
        </div>
        {lost && (
          <div className="flex items-center gap-3 rounded-tile p-3.5 ring-1 ring-border">
            <GitCommitHorizontal className="size-4.5 shrink-0 text-foreground" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-medium">
                Deleted {daysAgo(lost.at)} in <span className="font-mono text-[13px]">{lost.sha}</span>
              </p>
              <p className="truncate text-xs text-muted-foreground">
                “{lost.subject}” · {plural(lost.cards, "card")} on its open GTM
              </p>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {lost && (
            <Button disabled={busy} onClick={() => act(api.restore(product.id))}>
              <RotateCcw /> Bring it back from git
            </Button>
          )}
          <Button variant={lost ? "secondary" : "default"} disabled={busy} onClick={onDraft}>
            Draft it again from the code
          </Button>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex items-center justify-between border-t border-border pt-4 text-xs">
          <span className="text-muted-foreground">Not working on it any more?</span>
          <button type="button" disabled={busy} onClick={() => setSure(true)} className="font-medium text-destructive outline-none hover:underline focus-visible:underline">
            Remove from Tract
          </button>
        </div>
      </section>
      <ConfirmDialog
        open={sure}
        onOpenChange={setSure}
        title={`Stop tracking ${product.name}?`}
        description="It leaves Tract's list. Its repo is left alone; add it back any time from Start."
        confirm="Remove from Tract"
        onConfirm={() => act(api.forget(product.id))}
      />
    </main>
  );
}
