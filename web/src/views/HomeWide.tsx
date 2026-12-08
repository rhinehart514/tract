// Two things on the home that say whether going wide is working (docs/explorations/go-wide.md, items 4
// and 8). The scoreboard: revenue traced to links this month, and what each hour of the person's approving
// earned (core/live.ts scoreboardOf). And for each product that went wide, its kinds of customer beside its
// channels, each with what it brought, and the day the call comes, which the person can move.

import { useState } from "react";
import type { ChannelComparison, Scoreboard } from "@core/live.ts";
import { dayWords, kindWords } from "@core/outcomes.ts";
import type { WideView } from "@core/wide.ts";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

export function ScoreLine({ s }: { s: Scoreboard }) {
  const zero = !Object.values(s.revenue).some((v) => v > 0);
  return (
    <section aria-label="The scoreboard" className="space-y-1 px-1">
      <p className={cn("text-2xl font-medium tracking-tight tabular-nums", zero ? "text-muted-foreground" : "text-foreground")}>{s.says}</p>
      <p className="text-sm text-muted-foreground tabular-nums">{s.sub}</p>
    </section>
  );
}

function Column({ title, c, cut }: { title: string; c: ChannelComparison; cut?: { label: string; on: string }[] }) {
  const top = c.rows[0];
  return (
    <div className="min-w-0 space-y-2">
      <h4 className="text-xs text-muted-foreground">{title}</h4>
      {c.rows.length || cut?.length ? (
        <ol className="space-y-1">
          {c.rows.map((r) => (
            <li key={r.channel} className="flex items-baseline gap-2 text-sm">
              <span className={cn("inline-block size-1.5 shrink-0 rounded-full", r === top && r.n > 0 ? "bg-success" : "bg-muted-foreground/30")} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-foreground">{r.label}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {kindWords(c.success, r.n)} · {kindWords("visit", r.of)}
              </span>
            </li>
          ))}
          {cut?.map((x) => (
            <li key={x.label} className="flex items-baseline gap-2 text-sm text-muted-foreground/70">
              <span className="inline-block size-1.5 shrink-0 rounded-full bg-transparent ring-1 ring-muted-foreground/40" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate line-through">{x.label}</span>
              <span className="shrink-0">Cut {dayWords(x.on)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">Nothing live yet.</p>
      )}
      {c.says && <p className="text-xs text-muted-foreground">{c.says}</p>}
    </div>
  );
}

// The day the call comes: a week after going live unless the person moved it.
function CallDay({ product, v, onChanged }: { product: string; v: WideView; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  if (!v.day) return <p className="text-xs text-muted-foreground">The call on which to cut comes a week after the first of these goes live.</p>;
  return (
    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>
        Home asks which to cut on {dayWords(v.day)}
        {v.set ? "" : ", a week after they went live"}.
      </span>
      {editing ? (
        <Input
          type="date"
          autoFocus
          aria-label="The day the call comes"
          defaultValue={v.day}
          className="h-7 w-40 text-xs"
          onBlur={(e) => {
            const day = e.currentTarget.value;
            setEditing(false);
            if (day && day !== v.day) void api.setWideDay(product, day).then(onChanged);
          }}
        />
      ) : (
        <button type="button" onClick={() => setEditing(true)} className="font-medium text-foreground outline-none hover:underline focus-visible:underline">
          Change the day
        </button>
      )}
    </p>
  );
}

export function SideBySide({ items, onOpen, onChanged }: { items: { product: string; name: string; view: WideView }[]; onOpen: (product: string) => void; onChanged: () => void }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="wide-title" className="space-y-4">
      <h2 id="wide-title" className="px-1 text-base font-medium text-foreground">
        Kinds of customer and channels
      </h2>
      {items.map(({ product, name, view }) => (
        <article key={product} aria-label={`${name}: kinds of customer and channels`} className="space-y-4 rounded-panel bg-background px-5 py-4 ring-1 ring-border">
          <button type="button" onClick={() => onOpen(product)} className="text-sm font-medium text-foreground outline-none hover:underline focus-visible:underline">
            {name}
          </button>
          <div className="grid gap-6 sm:grid-cols-2">
            <Column title="Kinds of customer" c={view.customers} cut={view.frames.flatMap((f) => (f.cut ? [{ label: f.label, on: f.cut }] : []))} />
            <Column title="Channels" c={view.channels} />
          </div>
          <CallDay product={product} v={view} onChanged={onChanged} />
        </article>
      ))}
    </section>
  );
}
