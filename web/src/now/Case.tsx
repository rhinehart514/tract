// The case: yellow is what pages say for an idea, black what they say against it, in the pages' own
// words. A block is as wide as the pages behind it are many, so the balance is seen before it's read.

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Case, Page } from "./ideas";
import { wordsOf } from "./ideas";

type Way = "for" | "against";
export const many = (n: number) => `${n} ${n === 1 ? "page" : "pages"}`;
export const GROUND: Record<Way, string> = { for: "bg-spot text-spot-ink", against: "press-against bg-foreground text-background" };

// One cell a page, for where there's no room for words. The words beside it say the same.
export function Tally({ n, className }: { n: { for: number; against: number }; className?: string }) {
  const cells: Way[] = [...Array<Way>(Math.min(n.for, 12)).fill("for"), ...Array<Way>(Math.min(n.against, 12)).fill("against")];
  return (
    <span aria-hidden="true" className={cn("flex h-2.5 gap-px", className)}>
      {cells.length ? cells.map((w, i) => <span key={i} className={cn("max-w-16 flex-1 ring-1 ring-foreground ring-inset", w === "for" ? "bg-spot" : "bg-foreground")} />) : <span className="mt-1 h-px flex-1 bg-foreground" />}
    </span>
  );
}

const Quote = ({ page, big, also }: { page: Page; big: boolean; also: boolean }) => {
  const q = page.quotes[0];
  if (!q) return null;
  const words = wordsOf(q);
  return (
    <figure className={cn("flex min-w-0 flex-col gap-3", also && "max-sm:hidden")}>
      <blockquote className={cn("font-medium tracking-tight text-balance wrap-anywhere", big && words.length <= 70 && "sm:hang", !big ? "line-clamp-5 text-base leading-snug" : words.length > 70 ? "line-clamp-6 text-base leading-snug sm:line-clamp-5 sm:text-lg sm:leading-snug" : "max-sm:text-base max-sm:leading-snug sm:text-quote")}>“{words}”</blockquote>
      <figcaption className="mt-auto space-y-1 text-sm">
        {big && <span className="line-clamp-2 opacity-80 max-sm:hidden">{q.name}</span>}
        <span className="block wrap-anywhere font-medium">{page.site}</span>
      </figcaption>
    </figure>
  );
};

const Side = ({ way, count, pages, show, big }: { way: Way; count: number; pages: Page[]; show: number; big: boolean }) => {
  const shown = pages.slice(0, show);
  return (
    <div className={cn("press-land flex min-w-0 flex-col gap-4 max-sm:min-w-[36%]", big ? "p-4 sm:p-6" : "p-4", GROUND[way])} style={{ flex: `${count} 1 0%` }}>
      <p className="text-sm font-semibold">
        {many(count)} {way}
      </p>
      {shown.length > 0 && (
        <div className={cn("grid flex-1 gap-x-8 gap-y-5", shown.length > 1 && "sm:grid-cols-2")}>
          {shown.map((p, i) => <Quote key={p.url} page={p} big={big} also={i > 0} />)}
        </div>
      )}
    </div>
  );
};

export function CaseBand({ n, pages, big = false, className, children }: { n: { for: number; against: number }; pages: Case; big?: boolean; className?: string; children?: ReactNode }) {
  if (n.for + n.against === 0) return children;
  return (
    <div className={cn("flex", className)}>
      {n.for > 0 && <Side way="for" count={n.for} pages={pages.for} show={big ? 2 : 1} big={big} />}
      {n.against > 0 && <Side way="against" count={n.against} pages={pages.against} show={big && n.against >= n.for ? 2 : 1} big={big} />}
    </div>
  );
}

// Where the case will be, before there's anything to say.
export const EmptyCase = ({ busy }: { busy: boolean }) => (
  <div className={cn("flex flex-col text-sm text-muted-foreground sm:flex-row", busy && "border-t-4 border-foreground press-rule")}>
    <p className="border border-foreground p-5 sm:min-h-56 sm:flex-2 sm:p-6">What pages say for an idea goes here, in their words.</p>
    <p className="border border-foreground p-5 max-sm:border-t-0 sm:flex-1 sm:border-l-0 sm:p-6">What they say against it goes here.</p>
  </div>
);
