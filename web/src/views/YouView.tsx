// You, across every product: the buyer they all sell to, where you post, your voice.
// Set once, used by Claude when it starts a product and drafts your posts. Each field
// saves when you leave it, in order, building on the latest edit.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import type { You } from "@core/types.ts";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Frame } from "@/components/patterns/Frame";
import { Skeleton } from "@/components/patterns/Skeleton";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { Blur } from "@/components/patterns/BlurField";

const list = (s: string): string[] =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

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
      <div className="space-y-3 p-6" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-40 w-full rounded-frame" />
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
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-6">
        <Frame>
          <div className="space-y-4 p-4">
            <label className="block space-y-1.5">
              <span className="text-sm text-foreground">Buyer</span>
              <Blur id="you-buyer" value={you.buyer} placeholder="e.g. owners of small agencies running client sites" onSave={(buyer) => save({ buyer })} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm text-foreground">Where you post</span>
              <Blur id="you-channels" value={you.channels.join(", ")} placeholder="e.g. X, LinkedIn" onSave={(v) => save({ channels: list(v) })} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm text-foreground">Where buyers gather</span>
              <Blur id="you-communities" value={you.communities.join(", ")} placeholder="e.g. r/webdev, Indie Hackers" onSave={(v) => save({ communities: list(v) })} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm text-foreground">Voice</span>
              <Blur id="you-voice" value={you.voice.join(", ")} placeholder="e.g. plain words, no hype" onSave={(v) => save({ voice: list(v) })} />
            </label>
          </div>
        </Frame>
        {saveError && (
          <p role="alert" className="text-sm text-destructive">
            {saveError}
          </p>
        )}
      </div>
    </div>
  );
}
