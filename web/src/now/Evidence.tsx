// Everything brought for and against one idea: a column for each page that counts, in its own words, and
// what was brought and doesn't.

import type { Address, Can, Thing } from "@protocol/types.ts";
import { cn } from "@/lib/utils";
import { GROUND, many } from "./Case";
import { caseOf, wordsOf, type Page } from "./ideas";
import { hashOf } from "./where";

const OUT = "underline underline-offset-4 decoration-1 hover:decoration-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center";
const Out = ({ e }: { e: Thing }) =>
  e.open && (
    <a href={e.open.url} target="_blank" rel="noreferrer" className={cn(OUT, "font-medium")}>
      {e.open.label}
      <span className="sr-only">, in a new tab</span>
    </a>
  );

function Column({ page, way, count, onLeave, onAway }: { page: Page; way: "for" | "against"; count: number; onLeave: (from: Address) => void; onAway: ((e: Thing) => void) | null }) {
  const [e, ...also] = page.quotes;
  if (!e) return null;
  return (
    <li data-at={e.at} className={cn("press-land flex flex-col gap-4 p-5 sm:p-6", GROUND[way])}>
      {/* Said over the first of them; the rest are the same colour beside it. */}
      <p className={cn("text-sm font-semibold", !count && "max-sm:hidden")}>{count ? `${many(count)} ${way}` : "\u00a0"}</p>
      <figure className="flex flex-1 flex-col gap-4">
        <blockquote className={cn("hang font-medium tracking-tight wrap-anywhere", wordsOf(e).length > 90 ? "text-lg leading-snug" : "text-quote")}>“{wordsOf(e)}”</blockquote>
        <figcaption className="space-y-3 text-sm">
          <a href={hashOf(e.at)} data-row="name" onClick={() => onLeave(e.at)} className="block underline-offset-4 hover:underline pointer-coarse:py-3">{e.name}</a>
          {also.map((x) => <a key={x.at} data-at={x.at} data-row="name" href={hashOf(x.at)} onClick={() => onLeave(x.at)} className="block underline-offset-4 hover:underline pointer-coarse:py-3">Also there: “{wordsOf(x)}”</a>)}
        </figcaption>
        <p className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <Out e={e} />
          {onAway && <button type="button" onClick={() => onAway(e)} className={OUT}>Put away<span className="sr-only">: {e.name}</span></button>}
        </p>
      </figure>
    </li>
  );
}

export function Evidence({ things, label, can, onAct, onLeave }: { things: Thing[]; label: string; can: Can[]; onAct: (e: Thing, c: Can) => void; onLeave: (from: Address) => void }) {
  const c = caseOf(things);
  const put = can.find((x) => x.act === "put-away");
  const n = c.for.length + c.against.length;
  const away = put ? (e: Thing) => onAct(e, put) : null;
  if (!n) return <p className="border-t border-foreground pt-3 text-sm text-muted-foreground">No page backs it yet, and none stands against it.</p>;
  return (
    <section aria-label={label} data-kind="evidence">
      <h2 tabIndex={-1} className="sr-only">{label}</h2>
      <ul className={cn("grid", n > 1 && "sm:grid-cols-2", n === 3 && "xl:grid-cols-3", n > 3 && "xl:grid-cols-4")}>
        {(["for", "against"] as const).flatMap((way) => c[way].map((p, i) => <Column key={p.url} page={p} way={way} count={i ? 0 : c[way].length} onLeave={onLeave} onAway={away} />))}
      </ul>
    </section>
  );
}

// Brought, and it doesn't count: not looked at yet, not on the page, unreadable, or put away.
export function Uncounted({ things, onLeave }: { things: Thing[]; onLeave: (from: Address) => void }) {
  const { rest } = caseOf(things);
  if (!rest.length) return null;
  return (
    <section aria-label="Not counted" className="space-y-3">
      <h2 tabIndex={-1} className="text-sm font-semibold">Not counted <span className="font-normal text-muted-foreground tabular-nums">{rest.length}</span></h2>
      <ul className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
        {rest.map((e) => {
          const dead = e.state?.id === "missing" || e.state?.id === "away";
          return (
            <li key={e.at} data-at={e.at} className={cn("space-y-2 border-t border-foreground pt-3 text-sm", e.state?.id === "unchecked" && "border-dashed")}>
              <blockquote className="hang text-lg leading-snug font-light wrap-anywhere">“{dead ? <s className="struck">{wordsOf(e)}</s> : wordsOf(e)}”</blockquote>
              <p className="font-medium">{e.state?.label}</p>
              <p className="text-muted-foreground"><a href={hashOf(e.at)} data-row="name" onClick={() => onLeave(e.at)} className="underline-offset-4 hover:underline pointer-coarse:inline-block pointer-coarse:py-3">{e.name}</a></p>
              <Out e={e} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
