// What pages say about an idea, for it on one side and against it on the other. One Tract couldn't
// find on its page is still here, last and faint, saying why it doesn't count.

import type { Thing } from "@protocol/types.ts";
import { prefetch } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { hashOf } from "./where";

const wayOf = (t: Thing): "for" | "against" => (t.values?.find((v) => v.id === "way")?.value === "for it" ? "for" : "against");
const siteOf = (t: Thing) => String(t.values?.find((v) => v.id === "site")?.value ?? "");
export const counts = (t: Thing): boolean => t.state?.id === "for" || t.state?.id === "against";
const live = (ts: Thing[]) => ts.filter((t) => t.state?.id !== "away").sort((a, b) => Number(counts(b)) - Number(counts(a)));
export const sidesOf = (ts: Thing[]) => ({ for: live(ts).filter((t) => wayOf(t) === "for"), against: live(ts).filter((t) => wayOf(t) === "against") });

// The line a page is drawn as, beside its words.
const Edge = ({ against, faint }: { against: boolean; faint: boolean }) => (
  <svg viewBox="0 0 20 20" aria-hidden="true" className={cn("mt-px size-5 shrink-0", faint ? "text-mark" : against ? "text-destructive" : "text-primary")}>
    <path d="M2,14C5,7 11,4 18,5" fill="none" stroke="currentColor" strokeWidth={1.4} strokeDasharray={faint ? "3 3" : undefined} />
    {against && !faint && <path d="M4,10.4l3,2.4M8,6.9l2.2,3.2M13,5l.7,4" stroke="currentColor" strokeWidth={1.1} />}
  </svg>
);

export function Said({ t, brief = false, onLeave }: { t: Thing; brief?: boolean; onLeave?: ((at: string) => void) | undefined }) {
  const ok = counts(t);
  return (
    <li data-at={t.at} className="flex gap-2.5">
      <Edge against={wayOf(t) === "against"} faint={!ok} />
      <div className="min-w-0 space-y-1">
        <a href={hashOf(t.at)} data-row="name" onPointerEnter={() => prefetch(t.at)} onClick={() => onLeave?.(t.at)} className={cn("block text-sm wrap-anywhere underline-offset-4 outline-none hover:underline focus-visible:rounded-item focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-1", brief && "line-clamp-2", ok ? "text-foreground" : "text-muted-foreground")}>{t.name}</a>
        {!brief && <p className="text-sm wrap-anywhere text-muted-foreground">{t.says}</p>}
        <p className="text-xs text-muted-foreground">
          {brief && <span className={cn("font-medium", wayOf(t) === "against" ? "text-destructive" : "text-primary")}>{wayOf(t) === "against" ? "Against it" : "For it"}<span className="font-normal text-muted-foreground"> · </span></span>}
          {t.open ? <a href={t.open.url} target="_blank" rel="noreferrer" className="underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:rounded-item focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:inline-block pointer-coarse:py-3">{siteOf(t)}<span className="sr-only">, the page, in a new tab</span></a> : siteOf(t)}
          {!ok && t.state && <> · {t.state.label}</>}
        </p>
      </div>
    </li>
  );
}

export function Evidence({ things, pages, onLeave }: { things: Thing[]; pages: { for: number; against: number }; onLeave: (at: string) => void }) {
  const s = sidesOf(things);
  const away = things.filter((t) => t.state?.id === "away");
  return (
    <section aria-label="What pages say" data-kind="evidence" className="space-y-6">
      <div className="grid gap-x-12 gap-y-8 md:grid-cols-2">
        {(["for", "against"] as const).map((way) => {
          const n = pages[way];
          return (
            <section key={way} aria-label={way === "for" ? "Pages for it" : "Pages against it"} className="space-y-4">
              <h2 className={cn("flex items-baseline gap-2 border-b pb-2 text-base font-medium", way === "for" ? "border-primary text-primary" : "border-destructive text-destructive")}>
                {way === "for" ? "For it" : "Against it"} <span className="font-normal tabular-nums">{n ? `${n} ${n === 1 ? "page" : "pages"}` : "no page yet"}</span>
              </h2>
              <ul className="space-y-5">{s[way].map((t) => <Said key={t.at} t={t} onLeave={onLeave} />)}</ul>
            </section>
          );
        })}
      </div>
      {away.length > 0 && (
        <details className="text-sm text-muted-foreground">
          <summary className="cursor-pointer rounded-item outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3">{away.length} put away</summary>
          <ul className="space-y-1 pt-2">{away.map((t) => <li key={t.at}><a href={hashOf(t.at)} className="underline decoration-border underline-offset-4">{t.name}</a></li>)}</ul>
        </details>
      )}
    </section>
  );
}
