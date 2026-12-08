// The product's own first screen after sign-up, on a laptop: an app, not a homepage. A sidebar, then the
// headline, one line, the first step as the one button, and the checklist (the bullets) with the first step
// open. The checklist is cut where people stop finishing them (FRAME_SPECS: Chameleon's ~5 items): items
// past it are faded. The fold is where the laptop's screen ends, measured here like a homepage's.

import { useRef } from "react";
import { FRAME_SPECS, INDEX } from "@core/distribution.ts";
import { cn } from "@/lib/utils";
import { drawnWidth, FitNote, Fold, linesOf, Screen, underFold, useMeasured, W, type FrameProps } from "./parts";

const EXTRA = 0.25;

export function Onboarding({ shown, was, brand, fit }: FrameProps) {
  const spec = FRAME_SPECS.onboarding;
  const fold = spec.viewport?.[1] ?? 1080;
  const max = INDEX.hero.limits.find((l) => l.id === "checklist_items")?.max ?? Infinity;
  const t = useRef<HTMLSpanElement>(null);
  const b = useRef<HTMLSpanElement>(null);
  const u = useRef<HTMLSpanElement>(null);
  const now = linesOf(shown.body);
  const then = was ? linesOf(was.body) : null;
  const first = now.bullets[0] ?? "";
  const m = useMeasured(fit, () => ({ belowFold: underFold([["title", t.current], ["body", b.current], ["bullets", u.current]], fold) }), [shown.title, shown.body]);
  return (
    <>
      <span aria-hidden="true" className="flex h-4 items-center gap-1 rounded-t-md bg-muted px-2">
        <span className="size-1.5 rounded-full bg-muted-foreground/30" />
        <span className="size-1.5 rounded-full bg-muted-foreground/30" />
        <span className="size-1.5 rounded-full bg-muted-foreground/30" />
        <span className="mx-auto h-2 w-28 rounded-full bg-background" />
      </span>
      <Screen frame="onboarding" extra={EXTRA} className="rounded-b-md ring-1 ring-border">
        <span className="relative flex h-full bg-background text-foreground">
          <span aria-hidden="true" className="flex w-[300px] shrink-0 flex-col gap-7 border-r border-border bg-surface px-8 pt-10">
            <span className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-foreground/85 text-[22px] font-semibold text-background">{brand.slice(0, 1).toUpperCase()}</span>
              <span className="truncate text-[24px] font-semibold tracking-tight">{brand}</span>
            </span>
            <span className="mt-4 flex flex-col gap-6">
              <span className="h-4 w-40 rounded-full bg-foreground/15" />
              <span className="h-4 w-32 rounded-full bg-muted" />
              <span className="h-4 w-36 rounded-full bg-muted" />
              <span className="h-4 w-28 rounded-full bg-muted" />
            </span>
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span aria-hidden="true" className="flex h-[88px] shrink-0 items-center justify-end gap-6 border-b border-border px-12">
              <span className="h-4 w-36 rounded-full bg-muted" />
              <span className="size-11 rounded-full bg-muted" />
            </span>
            <span className="mx-auto flex w-full max-w-[960px] flex-col px-12 pt-[110px]">
              <span ref={t} className="block text-[56px] leading-[1.1] font-semibold tracking-tight text-pretty">
                <W from={was?.title} to={shown.title} />
              </span>
              {now.text.length > 0 && (
                <span ref={b} className="mt-5 block max-w-[820px] text-[26px] leading-snug text-muted-foreground">
                  <W from={then?.text.join(" ")} to={now.text.join(" ")} />
                </span>
              )}
              {first && (
                <span className="mt-10 flex">
                  <span className="rounded-full bg-foreground/85 px-9 py-4 text-[24px] font-medium text-background">
                    <W from={then?.bullets[0]} to={first} />
                  </span>
                </span>
              )}
              {now.bullets.length > 0 && (
                <span ref={u} className="mt-14 block rounded-[28px] border border-border">
                  <span className="flex items-center justify-between border-b border-border px-8 py-6 text-[22px]">
                    <span className="font-medium">Get set up</span>
                    <span className="text-muted-foreground tabular-nums">0 of {now.bullets.length} done</span>
                  </span>
                  {now.bullets.map((item, i) => (
                    <span key={i} className={cn("flex items-center gap-5 px-8 py-5 text-[22px]", i > 0 && "border-t border-border", i >= max && "opacity-35")}>
                      <span aria-hidden="true" className={cn("grid size-9 shrink-0 place-items-center rounded-full border-2 text-[16px] tabular-nums", i === 0 ? "border-foreground/80 text-foreground" : "border-border text-muted-foreground")}>
                        {i + 1}
                      </span>
                      <span className={cn("min-w-0 flex-1", i === 0 ? "font-medium" : "text-muted-foreground")}>
                        <W from={then?.bullets[i] ?? (then ? "" : null)} to={item} />
                      </span>
                    </span>
                  ))}
                </span>
              )}
            </span>
          </span>
          <Fold at={fold} extra={EXTRA} share={spec.aboveFold?.share} k={drawnWidth("onboarding") / (spec.viewport?.[0] ?? 1920)} />
        </span>
      </Screen>
      <FitNote fit={m} frame="onboarding" here="on this laptop" />
    </>
  );
}
