// One find: what was said, who said it, their account and every touch across
// products, and the two decisions a person makes here: not for us, never contact.

import { ExternalLink, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { SignalDetail } from "@core/types.ts";
import { DISMISS_REASONS } from "@core/types.ts";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ago, api } from "@/lib/api";
import { decode, StrengthRing } from "@/lib/visual";

export function SignalInspector({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<SignalDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"idle" | "dismiss">("idle");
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
      <span className="text-sm text-muted-foreground">Find</span>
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

  const { signal, entity, account, timeline, stale } = d;
  const act = (fn: () => Promise<unknown>, close = false) =>
    fn()
      .then(() => {
        onChanged();
        if (close) onClose();
        else setNonce((n) => n + 1);
      })
      .catch((e: Error) => setError(e.message));

  return (
    <div className="min-w-0">
      {header}
      <div className="space-y-4 px-4 pb-6">
        <div>
          <h2 className="text-base font-medium break-words text-foreground">{decode(signal.title)}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <StrengthRing value={signal.strength} />
            <span className="font-mono tabular-nums">{ago(signal.observedAt)}</span>
            {stale && <Badge variant="warning">old</Badge>}
            {signal.status !== "open" && <Badge>{signal.status}</Badge>}
          </p>
        </div>
        {signal.evidence && <p className="max-w-[65ch] text-sm leading-relaxed whitespace-pre-wrap text-foreground">{decode(signal.evidence)}</p>}
        {signal.whyNow && <p className="text-sm text-muted-foreground">{signal.whyNow}</p>}
        {signal.sourceUrl && (
          <Button variant="outline" size="sm" render={<a href={signal.sourceUrl} target="_blank" rel="noreferrer" />} nativeButton={false}>
            <ExternalLink /> {signal.sourceName}
          </Button>
        )}

        {entity && (
          <section className="rounded-2xl bg-surface p-4 text-sm shadow-tile ring-1 ring-border">
            <p className="flex items-center justify-between gap-2">
              <span className="truncate font-medium text-foreground">{entity.name}</span>
              {account && <Badge variant={account.status === "replied" || account.status === "customer" ? "success" : account.status === "do_not_contact" ? "danger" : "outline"}>{account.status.replace(/_/g, " ")}</Badge>}
            </p>
            {entity.email && <p className="truncate font-mono text-muted-foreground">{entity.email}</p>}
            {timeline.length === 0 ? (
              <p className="mt-2 text-muted-foreground">Never contacted.</p>
            ) : (
              <ul className="mt-2 space-y-1">
                {timeline.slice(0, 8).map((t, i) => (
                  <li key={i} className="flex justify-between gap-2 text-muted-foreground">
                    <span className="truncate">
                      {t.product} · {t.text}
                    </span>
                    <span className="shrink-0 font-mono tabular-nums">{ago(t.at)}</span>
                  </li>
                ))}
              </ul>
            )}
            {account && account.status !== "do_not_contact" && (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="ghost" size="sm" className="-ml-2" onClick={() => void act(() => api.exclude(entity.email ?? entity.name, "never contact"))}>
                  Never contact
                </Button>
                {account.status !== "customer" && (
                  <Button variant="ghost" size="sm" onClick={() => void act(() => api.setAccount(entity.id, "customer"))}>
                    Mark customer
                  </Button>
                )}
              </div>
            )}
          </section>
        )}

        {signal.status === "open" ? (
          mode === "dismiss" ? (
            <div className="flex flex-wrap gap-2">
              {DISMISS_REASONS.map((r) => (
                <Button key={r} variant="outline" size="sm" onClick={() => void act(() => api.dismiss([signal.id], r), true)}>
                  {r}
                </Button>
              ))}
              <Button variant="ghost" size="sm" onClick={() => setMode("idle")}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button variant="ghost" size="sm" className="-ml-2" onClick={() => setMode("dismiss")}>
              Not for us
            </Button>
          )
        ) : (
          <Button variant="ghost" size="sm" className="-ml-2" onClick={() => void act(() => api.reopen(signal.id))}>
            Reopen
          </Button>
        )}
      </div>
    </div>
  );
}
