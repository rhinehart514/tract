// The way from a stranger to money, as the tools that are there: the host, the price, who takes the
// payment, what counts visits. Each wears its own logo and names the file that says so, and what isn't
// there yet is an empty place on the line, so the gap is seen before it's read.

import { ChartNoAxesColumn, CreditCard, Globe, Tag, type LucideIcon } from "lucide-react";
import { brandAt, brandOf, type BrandId } from "@core/brands.ts";
import { ROAD, SIGN_WORD, signWords, type Sign, type Stop } from "@core/found.ts";
import { cn } from "@/lib/utils";
import { LogoTile } from "@/logos/Logo";

const ICON: Record<Stop, LucideIcon> = { live: Globe, price: Tag, pays: CreditCard, counted: ChartNoAxesColumn };
export const signBrand = (s: Sign | undefined): BrandId | null => (!s || s.is === "price" ? null : s.is === "live" ? (brandOf(s.on ?? s.what) ?? brandAt(s.what)) : brandOf(s.what));
const stopsOf = (signs: Sign[]) => ROAD.map((is) => ({ is, s: signs.find((x) => x.is === is) }));

// The same line in a row of a list.
export const Road = ({ signs }: { signs: Sign[] }) => (
  <span aria-hidden="true" className="flex h-5 shrink-0 items-center">
    {stopsOf(signs).map(({ is, s }, i) => (
      <span key={is} className="flex items-center">
        {i > 0 && <span className="h-px w-1 bg-border" />}
        {s ? <LogoTile brand={signBrand(s)} icon={ICON[is]} size="sm" /> : <span className="size-5 rounded-sm border border-dashed border-muted-foreground/60" />}
      </span>
    ))}
  </span>
);

export function Track({ signs }: { signs: Sign[] }) {
  const stops = stopsOf(signs);
  return (
    <ol aria-label="The way to money" className="grid px-1 text-sm sm:grid-cols-4">
      {stops.map(({ is, s }, i) => {
        const next = stops[i + 1];
        const line = cn("absolute", s && next?.s ? "border-muted-foreground/50" : "border-dashed border-muted-foreground/50");
        return (
          <li key={is} data-stop={is} className="relative flex gap-3 pb-5 last:pb-0 sm:flex-col sm:gap-2 sm:pr-3 sm:pb-0">
            {next && <span aria-hidden="true" className={cn(line, "top-11 bottom-0 left-5.5 border-l sm:hidden")} />}
            {next && <span aria-hidden="true" className={cn(line, "top-5.5 right-0 left-11 border-t max-sm:hidden")} />}
            <LogoTile brand={signBrand(s)} icon={ICON[is]} size="lg" gap={!s} className="relative" />
            <div className="min-w-0 flex-1">
              <span className="block text-xs text-muted-foreground">{SIGN_WORD[is]}</span>
              <span className={cn("block font-medium wrap-anywhere", !s && "font-normal text-muted-foreground")}>{s ? signWords(s) : "Not found"}</span>
              {s && <span className="block text-xs wrap-anywhere text-muted-foreground">{s.from}</span>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
