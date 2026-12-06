// Under the bet's count: when results were last pulled, what it cost against the day's ceiling,
// and a way to pull them now. Pulling reads the granted tools only (Stripe, Vercel, PostHog,
// Gmail) and stores what came back by ref; it never sends or changes anything. When a tool
// is missing, it says which one to grant and links to Settings.

import { useState } from "react";
import { pullWords, type PullSummary } from "@core/outcomes.ts";
import { api } from "@/lib/api";
import { messageOf } from "@/lib/utils";

type Said = { ok: boolean; note: string; missing: string[] };

export function ResultsPull({ product, pulls, onPulled }: { product: string; pulls: PullSummary; onPulled: () => void }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const pull = () => {
    setBusy(true);
    setSaid(null);
    api
      .pullResults(product)
      .then(
        (r) => {
          setSaid({ ok: r.ok, note: r.note, missing: r.missing });
          setNow(Date.now());
          onPulled();
        },
        (e: unknown) => setSaid({ ok: false, note: messageOf(e), missing: [] }),
      )
      .finally(() => setBusy(false));
  };
  return (
    <div className="space-y-1.5 text-xs text-muted-foreground" aria-live="polite">
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1 tabular-nums">{busy ? "Pulling results from your tools…" : pullWords(pulls, now)}</span>
        <button type="button" disabled={busy} onClick={pull} className="shrink-0 font-medium text-foreground outline-none hover:underline focus-visible:underline disabled:opacity-45">
          Pull results now
        </button>
      </div>
      {!said && !busy && pulls.last && !pulls.last.ok && <p>{pulls.last.note}</p>}
      {said && (
        <div className="space-y-1">
          <p className={said.ok ? "text-foreground" : undefined}>{said.note}</p>
          {said.missing.length > 0 && (
            <p>
              {said.missing.filter((m) => !said.note.includes(m)).map((m) => `${m}. `)}
              <a href={`#/p/${encodeURIComponent(product)}/s/settings`} className="font-medium text-foreground outline-none hover:underline focus-visible:underline">
                Open Settings
              </a>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
