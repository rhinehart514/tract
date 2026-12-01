// What one signal says: evidence, who it's about, every past touch across products,
// and the moves that already answered it.

import { ExternalLink, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { SignalDetail } from "@core/types.ts";
import { DISMISS_REASONS } from "@core/types.ts";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ago, api } from "@/lib/api";
import { decode } from "@/lib/visual";

export function SignalInspector({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<SignalDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [askWhy, setAskWhy] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let live = true;
    api
      .signal(id)
      .then((x) => {
        if (!live) return;
        setD(x);
        setError(null);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [id, nonce]);

  const header = (
    <div className="flex items-center justify-between px-4 pt-3">
      <span className="text-sm text-muted-foreground">Signal</span>
      <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
        <X />
      </Button>
    </div>
  );

  if (error) return <div>{header}<ErrorState message={error} onRetry={() => setNonce((n) => n + 1)} /></div>;
  if (!d || d.signal.id !== id) {
    return (
      <div>
        {header}
        <div className="space-y-3 p-4" aria-busy="true">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-20 w-full" />
        </div>
      </div>
    );
  }

  const { signal, entity, history, moves, stale } = d;
  const dismiss = async (reason: string) => {
    await api.dismiss([signal.id], reason);
    onChanged();
    onClose();
  };

  return (
    <div className="min-w-0">
      {header}
      <div className="space-y-4 px-4 pb-6">
        <div>
          <h2 className="text-base font-medium break-words text-foreground">{decode(signal.title)}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge variant="outline">{signal.kind}</Badge>
            <span className="font-mono tabular-nums">strength {signal.strength}</span>
            <span className="font-mono tabular-nums">{ago(signal.observedAt)}</span>
            {stale && <Badge variant="warning">older gtm/</Badge>}
            {signal.status !== "open" && <Badge>{signal.status}</Badge>}
          </p>
        </div>
        {signal.evidence && <p className="max-w-[65ch] text-sm leading-relaxed text-foreground">{decode(signal.evidence)}</p>}
        {signal.whyNow && <p className="text-sm text-muted-foreground">{signal.whyNow}</p>}
        {signal.themes.length > 0 && (
          <p className="flex flex-wrap gap-1.5">
            {signal.themes.map((t) => (
              <Badge key={t} variant="accent">
                {t}
              </Badge>
            ))}
          </p>
        )}
        {signal.sourceUrl && (
          <Button variant="outline" size="sm" render={<a href={signal.sourceUrl} target="_blank" rel="noreferrer" />} nativeButton={false}>
            <ExternalLink /> {signal.sourceName}
          </Button>
        )}

        <section className="rounded-2xl bg-surface p-4 text-sm shadow-tile ring-1 ring-border">
          <p className="text-muted-foreground">About</p>
          {entity ? (
            <>
              <p className="mt-1 truncate text-foreground">
                {entity.url ? (
                  <a className="underline-offset-4 hover:underline" href={entity.url} target="_blank" rel="noreferrer">
                    {entity.name}
                  </a>
                ) : (
                  entity.name
                )}{" "}
                <span className="text-muted-foreground">· {entity.kind}</span>
              </p>
              {entity.email && <p className="truncate font-mono text-muted-foreground">{entity.email}</p>}
              <p className="mt-2 text-muted-foreground">
                {history.length === 0 ? "No product has contacted them yet." : `${history.length} touch${history.length > 1 ? "es" : ""}, last by ${history[0]?.product} ${ago(history[0]?.sentAt ?? "")} ago.`}
              </p>
            </>
          ) : (
            <p className="mt-1 text-muted-foreground">Nobody specific.</p>
          )}
        </section>

        {moves.length > 0 && (
          <section className="text-sm">
            <p className="mb-1 text-muted-foreground">Moves on this</p>
            <ul className="divide-y divide-border">
              {moves.map((m) => (
                <li key={m.id} className="flex justify-between gap-2 py-1.5">
                  <span className="truncate text-foreground">{m.channel}</span>
                  <span className="text-muted-foreground">{m.status}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {signal.status === "open" ? (
          askWhy ? (
            <div className="flex flex-wrap gap-2">
              {DISMISS_REASONS.map((r) => (
                <Button key={r} variant="outline" size="sm" onClick={() => void dismiss(r)}>
                  {r}
                </Button>
              ))}
              <Button variant="ghost" size="sm" onClick={() => setAskWhy(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button variant="ghost" size="sm" className="-ml-2" onClick={() => setAskWhy(true)}>
              Dismiss…
            </Button>
          )
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2"
            onClick={() => {
              void api.reopen(signal.id).then(() => {
                onChanged();
                setNonce((n) => n + 1);
              });
            }}
          >
            Reopen
          </Button>
        )}
      </div>
    </div>
  );
}
