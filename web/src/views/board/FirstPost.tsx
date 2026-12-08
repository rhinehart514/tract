// First run is a first post (docs/explorations/go-wide.md, 1, 2 and 7; core/firstpost.ts). A new board's
// Claude tab opens here instead of on the bet: whether the product can count, the five drafts for the
// channel most likely to bring the first visit with their tagged links and It's live, how often results
// are read now, and once the first visit came, that line. The bet is written after, from it (ProductView
// shows the bet pre-filled under this). Tract never posts: the person does, then presses It's live.

import { Radio } from "lucide-react";
import { useState } from "react";
import type { FirstRunView } from "@core/firstpost.ts";
import type { Workspace } from "@core/types.ts";
import { cadenceWords } from "@core/live.ts";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { GoingLive } from "./GoLive";

// The check's one line, while it fails: on the first post and over the bet both. Its fix, a pull request
// for the person to start, waits in Start here and the Inbox like any other change.
export function CountLine({ ws }: { ws: Workspace }) {
  const c = ws.count;
  if (!c || c.level !== "fail") return null;
  return (
    <p role="status" aria-label="Can this product count" className="flex items-start gap-2 text-sm text-foreground">
      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />
      <span className="min-w-0 flex-1">{c.line}</span>
    </p>
  );
}

export function FirstPost({ ws, onReload, solid }: { ws: Workspace; onReload: () => void; solid: boolean }) {
  const f = ws.firstRun;
  if (!f) return null;
  const live = f.drafts.filter((id) => ws.live?.[id]);
  return (
    <section aria-label="First post" className="space-y-3 rounded-panel bg-background px-4 pt-3 pb-3.5 shadow-card ring-1 ring-border/60">
      <div className="space-y-0.5">
        <p className="text-xs text-muted-foreground">First post</p>
        <h3 className="text-sm font-semibold text-foreground">{f.firstVisit ? "It's bringing visits" : f.drafts.length ? `Post one of these: ${f.channel.label}` : `Post on ${f.channel.label.replace(/^Posts on /, "")}`}</h3>
        <p className="text-xs text-muted-foreground">{f.channel.why}</p>
      </div>
      <CountLine ws={ws} />
      {f.firstVisit ? (
        <p aria-label="First visit" className="flex items-center gap-1.5 text-sm text-foreground">
          <Radio className="size-3.5 shrink-0 text-success" aria-hidden="true" />
          {f.firstVisit.line}
        </p>
      ) : live.length && f.cadence ? (
        <p className="text-xs text-muted-foreground">Live. Results are read {cadenceWords(f.cadence)}; the first visit shows here.</p>
      ) : null}
      {/* Once the first visit is in, the bet below is next: only what's live stays here. */}
      {f.drafts.length > 0 && <GoingLive ws={ws} assets={f.firstVisit ? live : f.drafts} onReload={onReload} solid={solid && !f.firstVisit} />}
      {!f.site && !live.length && <p className="text-xs text-muted-foreground">No site address yet: add your link to a draft and it carries its ref.</p>}
    </section>
  );
}

// On a phone, the bet the first result wrote, above the sentence to write your own.
export function FirstBet({ product, bet, onSaved }: { product: string; bet: NonNullable<FirstRunView["bet"]>; onSaved: () => void }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mb-3 space-y-2.5 rounded-tile bg-surface p-3 ring-1 ring-border">
      <p className="text-xs text-muted-foreground">From your first result</p>
      <p className="text-sm text-foreground">{bet.says}.</p>
      <Button size="sm" onClick={() => void api.setBet(product, { stage: "testing", says: bet.says, test: bet.test, primary: bet.primary, log: [] }).then(onSaved, (e: Error) => setError(e.message))}>
        Use this bet
      </Button>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
