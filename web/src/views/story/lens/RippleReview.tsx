// What a proposed value change does, before anyone accepts it: each piece of copy it reaches, drawn in
// its frame with the change tracked, whether its approval would lapse, and the checks the new words fail.
// Shown under the proposal in the Inbox; accepting it is the proposal's own button.

import type { Ripple } from "@core/ripple.ts";
import { FRAME_SIZE } from "@core/cards.ts";
import { FRAME_SPECS } from "@core/distribution.ts";
import { FRAME_VIEW } from "./frames";
import { useRipple } from "./ripple";

const NAME: Record<string, string> = { promise: "The promise", price: "The price", offer: "The offer line" };
const nameOf = (v: string) => NAME[v] ?? `The fact {${v.slice(5)}}`;
// The panel is narrower than a laptop frame: frames shrink to fit it, never past their own size.
const PANEL = 330;

export function RippleReview({ ripples }: { ripples: Ripple[] }) {
  const r = useRipple();
  return (
    <section aria-label="What it changes" className="flex flex-col gap-4">
      {ripples.map((rp) => {
        const assets = new Set(rp.copy.map((c) => c.asset));
        const lapse = new Set(rp.copy.filter((c) => c.lapses).map((c) => c.asset)).size;
        return (
          <div key={rp.value} className="flex flex-col gap-3">
            <p className="text-[13px] text-foreground">
              {nameOf(rp.value)} goes from “{rp.was || "nothing"}” to “{rp.now}”.{" "}
              <span className="text-muted-foreground">
                {assets.size ? `It reaches ${assets.size} ${assets.size === 1 ? "piece" : "pieces"} of copy` : "No copy names it yet"}
                {lapse ? `, and ${lapse} ${lapse === 1 ? "approval lapses" : "approvals lapse"} until you read ${lapse === 1 ? "it" : "them"} again.` : "."}
              </span>
            </p>
            {rp.copy.map((c) => {
              const Frame = FRAME_VIEW[c.frame];
              const fails = rp.checks.find((x) => x.asset === c.asset)?.newly ?? [];
              return (
                <figure key={`${c.asset}-${c.card ?? "off"}`} aria-label={`${FRAME_SPECS[c.frame].label}: ${c.now.title || c.now.body.slice(0, 60)}`} className="flex flex-col gap-1.5">
                  <figcaption className="text-[11px] text-muted-foreground">
                    {FRAME_SPECS[c.frame].label}
                    {c.lapses && <span className="text-warning"> · its approval lapses</span>}
                  </figcaption>
                  <div style={{ zoom: Math.min(1, PANEL / FRAME_SIZE[c.frame][0]) }}>
                    <Frame shown={c.now} was={c.was} brand={r.brand || "Your product"} handle={r.handle || "@you"} fit={c.fit} />
                  </div>
                  {fails.length > 0 && <p className="text-[11px] text-warning">With the new words: {fails.join("; ")}</p>}
                </figure>
              );
            })}
          </div>
        );
      })}
    </section>
  );
}
