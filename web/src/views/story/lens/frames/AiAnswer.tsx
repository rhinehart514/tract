// What an assistant says when someone asks about a tool like this one: their question in a bubble, the
// answer, and the product's own words as the cited snippet with its source. The assistant's own sentences
// aren't the product's to write, so they're drawn as quiet lines; only the snippet is copy. It's cut where
// search cuts a description (FRAME_SPECS: no assistant publishes a number of its own), the rest faded.

import { INDEX } from "@core/distribution.ts";
import { FitNote, linesOf, questionOf, Screen, useMeasured, W, type FrameProps } from "./parts";

// What runs past the cut shows faded, enough to see where it was going.
const TAIL = 60;

function Lines({ widths }: { widths: string[] }) {
  return (
    <span aria-hidden="true" className="flex flex-col gap-2.5">
      {widths.map((w, i) => (
        <span key={i} className="h-2.5 rounded-full bg-muted" style={{ width: w }} />
      ))}
    </span>
  );
}

export function AiAnswer({ shown, was, brand, fit }: FrameProps) {
  const max = INDEX.page.limits.find((l) => l.id === "snippet_len")?.max ?? Infinity;
  const snippet = linesOf(shown.body).text.join(" ");
  const then = was ? linesOf(was.body).text.join(" ") : null;
  const m = useMeasured(fit, () => ({}), [shown.title, shown.body]);
  return (
    <>
      <Screen frame="ai-answer" auto className="rounded-xl bg-background ring-1 ring-border">
        <span className="flex flex-col gap-4 bg-background p-4 text-foreground">
          <span className="ml-auto block max-w-[80%] rounded-2xl rounded-br-md bg-muted px-3.5 py-2 text-[14px] leading-snug">
            {was && was.title !== shown.title ? <W from={questionOf(was.title, brand)} to={questionOf(shown.title, brand)} /> : questionOf(shown.title, brand)}
          </span>
          <span className="flex gap-2.5">
            <span aria-hidden="true" className="mt-0.5 size-5 shrink-0 rounded-full bg-foreground/15" />
            <span className="flex min-w-0 flex-1 flex-col gap-3">
              <Lines widths={["92%", "70%"]} />
              <span className="block border-l-2 border-border pl-3 text-[14px] leading-[1.55]">
                {then !== null ? (
                  <W from={then} to={snippet} />
                ) : (
                  <>
                    {snippet.slice(0, max)}
                    {snippet.length > max && <span className="text-muted-foreground/45">{snippet.length - max > TAIL ? `${snippet.slice(max, max + TAIL).trimEnd()}…` : snippet.slice(max)}</span>}
                  </>
                )}
                <span className="ml-1.5 inline-flex translate-y-[-1px] items-center gap-1 rounded-full bg-muted px-2 py-0.5 align-middle text-[11px] text-muted-foreground">
                  <span aria-hidden="true" className="grid size-3.5 place-items-center rounded-full bg-background text-[9px] font-semibold">
                    {brand.slice(0, 1).toUpperCase()}
                  </span>
                  {brand}
                </span>
              </span>
              <Lines widths={["84%"]} />
            </span>
          </span>
        </span>
      </Screen>
      <FitNote fit={m} frame="ai-answer" here="in the answer" />
    </>
  );
}
