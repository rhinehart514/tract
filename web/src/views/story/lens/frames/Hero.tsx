// A homepage's first screen, on a laptop and on a phone: the headline, the line under it and the bullets
// at the size a landing page sets them, in a screen the size people's really are (FRAME_SPECS). The fold
// is where that screen ends; whatever falls under it is faded, and measured here, not guessed.

import { useRef } from "react";
import { FRAME_SPECS } from "@core/distribution.ts";
import { drawnWidth, FitNote, Fold, linesOf, Screen, underFold, useMeasured, W, type FrameProps } from "./parts";

const EXTRA = { "hero-desktop": 0.3, "hero-mobile": 0.15 } as const;

function Bullets({ now, was, className, item }: { now: string[]; was?: string[] | null; className: string; item: string }) {
  return (
    <span className={className}>
      {now.map((b, i) => (
        <span key={i} className={item}>
          <span aria-hidden="true" className="mt-[0.45em] size-[0.4em] shrink-0 rounded-full bg-muted-foreground/60" />
          <W from={was?.[i] ?? (was ? "" : null)} to={b} />
        </span>
      ))}
    </span>
  );
}

export function HeroDesktop({ shown, was, brand, fit }: FrameProps) {
  const spec = FRAME_SPECS["hero-desktop"];
  const fold = spec.viewport?.[1] ?? 1080;
  const t = useRef<HTMLSpanElement>(null);
  const b = useRef<HTMLSpanElement>(null);
  const u = useRef<HTMLSpanElement>(null);
  const now = linesOf(shown.body);
  const then = was ? linesOf(was.body) : null;
  const m = useMeasured(fit, () => ({ belowFold: underFold([["title", t.current], ["body", b.current], ["bullets", u.current]], fold) }), [shown.title, shown.body]);
  return (
    <>
      <span aria-hidden="true" className="flex h-4 items-center gap-1 rounded-t-md bg-muted px-2">
        <span className="size-1.5 rounded-full bg-muted-foreground/30" />
        <span className="size-1.5 rounded-full bg-muted-foreground/30" />
        <span className="size-1.5 rounded-full bg-muted-foreground/30" />
        <span className="mx-auto h-2 w-28 rounded-full bg-background" />
      </span>
      <Screen frame="hero-desktop" extra={EXTRA["hero-desktop"]} className="rounded-b-md ring-1 ring-border">
        <span className="relative block h-full bg-background text-foreground">
          <span aria-hidden="true" className="flex h-[104px] items-center justify-between px-[140px]">
            <span className="text-[30px] font-semibold tracking-tight">{brand}</span>
            <span className="flex items-center gap-12">
              <span className="h-3 w-24 rounded-full bg-muted" />
              <span className="h-3 w-24 rounded-full bg-muted" />
              <span className="h-3 w-24 rounded-full bg-muted" />
              <span className="h-14 w-44 rounded-full bg-foreground/85" />
            </span>
          </span>
          <span className="flex flex-col items-center px-[260px] pt-[150px] text-center">
            <span ref={t} className="block max-w-[1300px] text-[84px] leading-[1.05] font-semibold tracking-tight text-balance">
              <W from={was?.title} to={shown.title} />
            </span>
            {now.text.length > 0 && (
              <span ref={b} className="mt-10 block max-w-[1000px] text-[30px] leading-snug text-muted-foreground">
                <W from={then?.text.join(" ")} to={now.text.join(" ")} />
              </span>
            )}
            {now.bullets.length > 0 && (
              <span ref={u} className="mt-12 block">
                <Bullets now={now.bullets} was={then?.bullets} className="flex max-w-[1300px] flex-wrap justify-center gap-x-14 gap-y-5 text-[26px]" item="flex items-start gap-3 text-left" />
              </span>
            )}
            <span aria-hidden="true" className="mt-14 block h-[76px] w-[280px] shrink-0 rounded-full bg-foreground/85" />
          </span>
          <Fold at={fold} extra={EXTRA["hero-desktop"]} share={spec.aboveFold?.share} k={drawnWidth("hero-desktop") / (spec.viewport?.[0] ?? 1920)} />
        </span>
      </Screen>
      <FitNote fit={m} frame="hero-desktop" here="on this laptop" />
    </>
  );
}

export function HeroMobile({ shown, was, brand, fit }: FrameProps) {
  const spec = FRAME_SPECS["hero-mobile"];
  const fold = spec.viewport?.[1] ?? 844;
  const t = useRef<HTMLSpanElement>(null);
  const b = useRef<HTMLSpanElement>(null);
  const u = useRef<HTMLSpanElement>(null);
  const now = linesOf(shown.body);
  const then = was ? linesOf(was.body) : null;
  const m = useMeasured(fit, () => ({ belowFold: underFold([["title", t.current], ["body", b.current], ["bullets", u.current]], fold) }), [shown.title, shown.body]);
  return (
    <>
      <Screen frame="hero-mobile" extra={EXTRA["hero-mobile"]} className="rounded-[22px] ring-1 ring-border">
        <span className="relative block h-full bg-background text-foreground">
          <span aria-hidden="true" className="flex h-[54px] items-center justify-center">
            <span className="h-[30px] w-[120px] rounded-full bg-foreground/85" />
          </span>
          <span aria-hidden="true" className="flex h-[64px] items-center justify-between px-6">
            <span className="text-[20px] font-semibold tracking-tight">{brand}</span>
            <span className="flex flex-col gap-1.5">
              <span className="h-[3px] w-6 rounded-full bg-foreground/70" />
              <span className="h-[3px] w-6 rounded-full bg-foreground/70" />
            </span>
          </span>
          <span className="flex flex-col px-6 pt-12">
            <span ref={t} className="block text-[40px] leading-[1.08] font-semibold tracking-tight text-pretty">
              <W from={was?.title} to={shown.title} />
            </span>
            {now.text.length > 0 && (
              <span ref={b} className="mt-5 block text-[18px] leading-snug text-muted-foreground">
                <W from={then?.text.join(" ")} to={now.text.join(" ")} />
              </span>
            )}
            {now.bullets.length > 0 && (
              <span ref={u} className="mt-6 block">
                <Bullets now={now.bullets} was={then?.bullets} className="flex flex-col gap-3 text-[17px] leading-snug" item="flex items-start gap-2.5" />
              </span>
            )}
            <span aria-hidden="true" className="mt-8 block h-[52px] w-full shrink-0 rounded-full bg-foreground/85" />
          </span>
          <Fold at={fold} extra={EXTRA["hero-mobile"]} share={spec.aboveFold?.share} k={drawnWidth("hero-mobile") / (spec.viewport?.[0] ?? 390)} />
        </span>
      </Screen>
      <FitNote fit={m} frame="hero-mobile" here="on this phone" />
    </>
  );
}
