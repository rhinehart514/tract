import { addressOf } from "@protocol/client.ts";
import type { Lineup } from "@core/lineup.ts";
import { hashOf } from "@/now/where";

const LINK = "rounded-item underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-selection";

// What one business learned that another could try, its doubt said with it.
export function Lesson({ l, nameOf }: { l: Lineup["learned"][number]; nameOf: (space: string) => string }) {
  return (
    <li className="space-y-1 text-sm">
      <p className="font-medium">{nameOf(l.from)} has something {nameOf(l.to)} could try</p>
      <p className="text-muted-foreground">{l.says}</p>
      <a href={hashOf(addressOf(l.to, "part", "visit"))} className={LINK}>Try it on {nameOf(l.to)}</a>
    </li>
  );
}
