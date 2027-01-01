// You, across every product: the buyer they all sell to, where you post, your voice.
// Set once, used by Claude when it starts a product and drafts your posts. Each field
// saves when you leave it, in order, building on the latest edit.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { brandName, brandOf, brandsIn } from "@core/brands.ts";
import type { You } from "@core/types.ts";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { Blur } from "@/components/patterns/BlurField";
import { LogoRow } from "@/logos/Logo";

const list = (s: string): string[] =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

// Label on the left, the field on the right, as in the card inspector: no box around a box.
function Field({ id, name, value, placeholder, onSave, places = false }: { places?: boolean; id: string; name: string; value: string; placeholder: string; onSave: (v: string) => void }) {
  // The places it knows, as they're typed in.
  const known = [...new Set((places ? list(value) : []).flatMap((v) => brandOf(v) ?? brandsIn(v)))].map((brand) => ({ brand, name: brandName(brand) }));
  return (
    <div className="grid grid-cols-[9rem_minmax(0,1fr)] items-center gap-3">
      <label htmlFor={id} className="text-sm text-muted-foreground">
        {name}
      </label>
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1"><Blur id={id} value={value} placeholder={placeholder} onSave={onSave} /></div>
        {places && <LogoRow uses={known} most={5} />}
      </div>
    </div>
  );
}

export function YouView() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: keys.portfolio, queryFn: api.portfolio });
  const latest = useRef<You | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // Saves go one at a time, in order; each waits for the one before, even if it failed.
  const mutation = useMutation({
    mutationFn: (next: You) => {
      const run = queue.current.then(
        () => api.saveYou(next),
        () => api.saveYou(next),
      );
      queue.current = run;
      return run;
    },
  });
  const you = query.data?.you ?? null;

  if (query.error && !you) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  if (!you)
    return (
      <div className="space-y-3 px-6 py-4" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-36 w-full rounded-panel" />
      </div>
    );

  const save = (patch: Partial<You>) => {
    const next = { ...(latest.current ?? you), ...patch };
    latest.current = next;
    qc.setQueryData(keys.portfolio, (d: Awaited<ReturnType<typeof api.portfolio>> | undefined) => d && { ...d, you: next });
    mutation.mutate(next);
  };
  const saveError = mutation.error?.message ?? null;

  return (
    <div className="space-y-2 px-6 pt-3 pb-5">
      <Field id="you-buyer" name="Buyer" value={you.buyer} placeholder="e.g. owners of small agencies running client sites" onSave={(buyer) => save({ buyer })} />
      <Field id="you-channels" places name="Where you post" value={you.channels.join(", ")} placeholder="e.g. X, LinkedIn" onSave={(v) => save({ channels: list(v) })} />
      <Field id="you-communities" places name="Where buyers gather" value={you.communities.join(", ")} placeholder="e.g. r/webdev, Indie Hackers" onSave={(v) => save({ communities: list(v) })} />
      <Field id="you-voice" name="Voice" value={you.voice.join(", ")} placeholder="e.g. plain words, no hype" onSave={(v) => save({ voice: list(v) })} />
      {saveError && (
        <p role="alert" className="text-sm text-destructive">
          {saveError}
        </p>
      )}
    </div>
  );
}
