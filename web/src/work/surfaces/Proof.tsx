// What backs one thing and what doesn't: pages for it and against it in their own words, whether Cofork
// found them there, what is only somebody's view, what nobody has checked, and what the numbers did.

import { useState } from "react";
import { money } from "@core/ideas.ts";
import type { Series, Thing } from "@protocol/types.ts";
import { dayWords, numberWords } from "@protocol/words.ts";
import { Button } from "@/components/ui/button";
import { useLook } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { pickKey, type SurfaceProps } from "../types";
import { backingOf } from "./Proof.data";

export function Proof(p: SurfaceProps) {
  const first = p.things[0];
  if (!first) return <p className="px-4 py-3 text-sm text-muted-foreground">Nothing to check yet.</p>;
  return <Backing key={first.at} p={p} first={first} />;
}

function Backing({ p, first }: { p: SurfaceProps; first: Thing }) {
  const { seen, error } = useLook({ at: first.at });
  const thing = seen?.thing ?? first;
  const [said, setSaid] = useState<{ says: string; bad: boolean } | null>(null);
  const b = backingOf(thing, seen?.groups.flatMap((g) => g.things) ?? [], p.things.slice(1));
  const two = p.width >= 560;
  const is = (t: Thing) => p.picked.has(pickKey({ at: t.at }));
  const pick = (t: Thing, more: boolean) => p.onPick({ at: t.at, name: t.name }, more);

  const piece = (t: Thing) => (
    <li key={t.at} className="border-t border-border py-2">
      <button type="button" aria-pressed={is(t)} onClick={(e) => pick(t, e.shiftKey || e.metaKey)} onDoubleClick={() => p.onOpen({ at: t.at, name: t.name })} className="block w-full rounded-item text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-selection aria-pressed:ring-2 aria-pressed:ring-selection">
        <span className="block wrap-anywhere">{t.says}</span>
        <span className="block text-xs text-muted-foreground">{t.name}</span>
      </button>
      <p className="flex flex-wrap items-center gap-x-2 pt-1 text-xs text-muted-foreground">
        <span aria-hidden="true" className={cn("size-1.5 rounded-full", t.state?.id === "for" ? "bg-success" : t.state?.id === "against" ? "bg-destructive" : "bg-(--area-customer)")} />
        <span>{t.state?.id === "for" || t.state?.id === "against" ? "Found on the page" : (t.state?.label ?? "Not checked")}</span>
        {t.open && /^https?:\/\//i.test(t.open.url) && (
          <a href={t.open.url} target="_blank" rel="noreferrer noopener" aria-label={t.open.label} className="rounded-item text-foreground underline decoration-border underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-selection">
            {hostOf(t.open.url)}
          </a>
        )}
        {t.day && <span className="ml-auto tabular-nums">{dayWords(t.day)}</span>}
      </p>
    </li>
  );
  const side = (title: string, items: Thing[], none: string) => (
    <section aria-label={title} className="min-w-0">
      <h3 className="flex items-baseline justify-between pb-1 text-sm">
        {title} <span className="text-xs text-muted-foreground tabular-nums">{items.length}</span>
      </h3>
      {items.length ? <ul>{items.map(piece)}</ul> : <p className="border-t border-border py-2 text-sm text-muted-foreground">{none}</p>}
    </section>
  );

  return (
    <div className="overflow-y-auto overscroll-contain px-4 pb-3" style={{ width: p.width, height: p.height }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
        <button type="button" aria-pressed={is(thing)} onClick={(e) => pick(thing, e.shiftKey || e.metaKey)} className="min-w-0 flex-1 basis-48 rounded-item text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-selection aria-pressed:ring-2 aria-pressed:ring-selection">
          {thing.name}
        </button>
        <Button
          size="sm"
          variant="secondary"
          className="text-xs pointer-coarse:min-h-11"
          onClick={() => {
            setSaid(null);
            void p.ask("verify", thing.at).then((r) => setSaid(r.was === "done" ? { says: r.says, bad: false } : r.was === "refused" ? { says: r.says, bad: true } : null));
          }}
        >
          Check it independently
        </Button>
      </div>
      {said && (
        <p role="status" className={cn("pb-2 text-xs", said.bad ? "text-destructive" : "text-muted-foreground")}>
          {said.says}
        </p>
      )}
      {error && <p className="pb-2 text-sm text-destructive">{error.message}</p>}
      {thing.series?.filter((s) => s.days.length).map((s) => <Moved key={`${s.metric} ${s.from.name}`} s={s} />)}
      <div className={cn("grid gap-x-6 gap-y-4", two ? "grid-cols-2" : "grid-cols-1")}>
        {side("For", b.for, "No page backs it yet.")}
        {side("Against", b.against, "Nothing found against it.")}
      </div>
      {b.views.length > 0 && (
        <section aria-label="Only somebody’s view" className="pt-4">
          <h3 className="pb-1 text-sm">Only {thing.by ? `${thing.by.name}’s` : "somebody’s"} view</h3>
          <dl>
            {b.views.map((v) => (
              <div key={v.id} className="flex gap-3 border-t border-border py-1.5 text-sm">
                <dt className="w-32 shrink-0 text-muted-foreground">{v.label}</dt>
                <dd className="min-w-0 wrap-anywhere">{v.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {b.unchecked.length > 0 && (
        <section aria-label="Nobody has checked" className="pt-4">
          <h3 className="pb-1 text-sm">Not checked</h3>
          <ul>{b.unchecked.map(piece)}</ul>
        </section>
      )}
      {b.happened.length > 0 && (
        <section aria-label="What happened" className="pt-4">
          <h3 className="pb-1 text-sm">What happened</h3>
          <ul>
            {b.happened.map((t) => (
              <li key={t.at} className="border-t border-border">
                <button type="button" onClick={() => p.onOpen({ at: t.at, name: t.name })} className="flex min-h-8 w-full items-baseline gap-2 rounded-item py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{t.name}</span>
                    <span className="block text-xs text-muted-foreground">{t.says}</span>
                  </span>
                  {t.day && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{dayWords(t.day)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
};
const said = (s: Series, n: number) => (s.unit === "$" ? money(n) : numberWords(n));

// Before and after, for something with numbers: the last time it moved, and its line.
function Moved({ s }: { s: Series }) {
  const b = [...s.breaks].sort((a, z) => a.day.localeCompare(z.day)).at(-1);
  const read = s.days.flatMap(([, v]) => (v === null ? [] : [v]));
  const max = Math.max(1, ...read);
  const n = Math.max(1, s.days.length - 1);
  // A day nobody read is a gap, not a zero.
  const d = s.days.map(([, v], i) => (v === null ? "" : `${(s.days[i - 1]?.[1] ?? null) === null ? "M" : "L"}${(i / n) * 100} ${22 - (v / max) * 20}`)).join("");
  const mark = b ? s.days.findIndex(([day]) => day === b.day) : -1;
  return (
    <figure className="pb-3">
      <figcaption className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <span className="text-muted-foreground">{s.label}</span>
        {b ? (
          <span className="font-medium tabular-nums">
            {said(s, b.before)} → {said(s, b.after)}
          </span>
        ) : (
          <span className="font-medium tabular-nums">{read.length ? said(s, read.at(-1) ?? 0) : "Not read"}</span>
        )}
        {b && <span className="text-xs text-muted-foreground">{dayWords(b.day)}</span>}
      </figcaption>
      <svg viewBox="0 0 100 24" preserveAspectRatio="none" role="img" aria-label={`${s.label} from ${dayWords(s.days[0]?.[0] ?? "")} to ${dayWords(s.through)}`} className="mt-1 block h-8 w-full overflow-visible">
        {mark >= 0 && <line x1={(mark / n) * 100} x2={(mark / n) * 100} y1={0} y2={24} strokeDasharray="2 3" vectorEffect="non-scaling-stroke" className="stroke-(--frame-line)" />}
        <path d={d} fill="none" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" className="stroke-foreground" />
      </svg>
    </figure>
  );
}
