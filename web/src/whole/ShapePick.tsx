// What the picture leads with, why, and the way to change it: one press, and Cofork's own pick is always
// there to go back to (docs/adr/0068).

import { Check, ChevronDown } from "lucide-react";
import { SHAPE_WORDS, SHAPES, type Shape, type ShapeId } from "@core/shape.ts";
import { Popover } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const low = (s: string): string => s.replace(/^./, (c) => c.toLowerCase());

export function ShapePick({ shape, onPick }: { shape: Shape; onPick: (to: ShapeId | "auto") => void }) {
  return (
    <Popover
      name="What the picture leads with"
      trigger={
        <button type="button" className="-mx-1.5 flex max-w-full items-center gap-1 rounded-item px-1.5 py-1 text-left text-xs text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection data-popup-open:bg-muted pointer-coarse:min-h-11">
          <span className="min-w-0 text-pretty"><span className="text-foreground">Showing {low(SHAPE_WORDS[shape.is].one)}.</span> {shape.yours ? "You picked this." : `${shape.why}.`}</span>
          <ChevronDown aria-hidden="true" className="size-3.5 shrink-0" />
        </button>
      }
    >
      <div className="space-y-1">
        <p className="px-2 pb-1 text-xs text-pretty text-muted-foreground">Every part stays on the picture. This only says what’s in front.</p>
        <ul>
          {SHAPES.map((s) => (
            <li key={s}>
              <button type="button" aria-pressed={shape.is === s} onClick={() => onPick(s === shape.pick ? "auto" : s)} className="flex w-full items-start gap-2 rounded-item px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11">
                <Check aria-hidden="true" className={cn("mt-0.5 size-3.5 shrink-0", shape.is !== s && "invisible")} />
                <span className="min-w-0"><span className="block font-medium">{SHAPE_WORDS[s].one}{s === shape.pick && <span className="font-normal text-muted-foreground"> · Cofork’s pick</span>}</span><span className="block text-xs text-muted-foreground">{SHAPE_WORDS[s].says}</span></span>
              </button>
            </li>
          ))}
        </ul>
        {shape.yours && <p className="px-2 text-xs text-muted-foreground">Cofork would pick {low(SHAPE_WORDS[shape.pick].one)}: {shape.why}.</p>}
      </div>
    </Popover>
  );
}
