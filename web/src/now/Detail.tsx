// The rest of what a thing says, in the order it matters: more, its numbers and how they were worked
// out, what it's tied to, and what can be done. Made of what every thing can carry, so a kind nobody
// here has heard of gets the same.

import { ExternalLink } from "lucide-react";
import { Fragment } from "react";
import type { Address, Can, Link, Thing } from "@protocol/types.ts";
import { valueWords } from "@protocol/words.ts";
import { Button } from "@/components/ui/button";
import { nameOf, placeQuery, prefetch, useOnce } from "@/lib/protocol";
import { hashOf } from "./where";

export const LINK = "underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:rounded-item focus-visible:ring-2 focus-visible:ring-ring/60";

export const Go = ({ to, children, className = LINK }: { to: Address; children: string; className?: string }) => (
  <a href={hashOf(to)} className={className} onPointerEnter={() => prefetch(to)} onPointerDown={() => prefetch(to)} onFocus={() => prefetch(to)}>
    {children}
  </a>
);

// What it's tied to, one line for each way: "Where: /prices, /start".
export function Links({ links }: { links: Link[] }) {
  const by = Map.groupBy(links, (l) => l.as);
  return (
    <>
      {[...by].map(([as, ls]) => (
        <p key={as} className="text-sm text-muted-foreground">
          {as.charAt(0).toUpperCase() + as.slice(1)}:{" "}
          {ls.map((l, i) => (
            <Fragment key={l.to}>
              {i > 0 && ", "}
              <Go to={l.to} className={`${LINK} text-foreground pointer-coarse:inline-block pointer-coarse:py-3`}>{l.name === l.to ? nameOf(l.to) : l.name}</Go>
            </Fragment>
          ))}
        </p>
      ))}
    </>
  );
}

// An act that's only words is what the box is for; every other one is offered by name.
export const Acts = ({ can, onAct }: { can: Can[]; onAct: (c: Can) => void }) =>
  can.map((c) => (
    <Button key={c.act} size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => onAct(c)}>
      {c.label}
    </Button>
  ));

export function Detail({ thing: given, onAct, onAsk, onBoard }: { thing: Thing; onAct: (c: Can) => void; onAsk: () => void; onBoard: (() => void) | null }) {
  // In a list of several kinds a thing comes without everything it has to say: that's read when it opens.
  const { seen, error } = useOnce(given.more || given.can ? null : placeQuery(given.at));
  const whole = seen?.thing;
  const thing: Thing = { ...given, ...(whole?.more ? { more: whole.more } : {}), ...(whole?.can ? { can: whole.can } : {}) };
  const numbers = thing.values ?? [];
  return (
    <div className="space-y-3">
      {(thing.more ?? []).map((m) => <p key={m} className="max-w-[70ch] text-sm wrap-anywhere whitespace-pre-wrap text-muted-foreground">{m}</p>)}
      {!seen && error && <p role="alert" className="text-sm text-foreground">There may be more to this that couldn't be read. {error.message}</p>}
      {numbers.length > 0 && (
        <ul aria-label="Its numbers" className="space-y-0.5 text-sm text-muted-foreground tabular-nums">
          {numbers.map((v) => <li key={v.id}>{valueWords(v)}</li>)}
        </ul>
      )}
      <Links links={thing.links ?? []} />
      {thing.by && !thing.says.includes(thing.by.name) && <p className="text-xs text-muted-foreground">By {thing.by.name}</p>}
      <div className="-ml-3.5 flex flex-wrap items-center gap-1">
        {onBoard && (
          <Button size="sm" variant="secondary" className="ml-3.5 pointer-coarse:min-h-11" onClick={onBoard}>
            Finish it on the board
          </Button>
        )}
        <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={onAsk}>
          Ask about this
        </Button>
        <Acts can={thing.can ?? []} onAct={onAct} />
        {thing.open && (
          <a href={thing.open.url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-full px-3.5 text-sm font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11">
            {thing.open.label} <ExternalLink className="size-3.5" aria-hidden="true" />
            <span className="sr-only">, in a new tab</span>
          </a>
        )}
      </div>
    </div>
  );
}
