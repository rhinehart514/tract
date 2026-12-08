// An email where it's read: its row in a phone's inbox, and opened. The row cuts the subject with "…" at
// the phone's width in its own font, measured here; the preheader shows only as many characters as the
// inbox gives it (FRAME_SPECS preheader). Opened, words past the length people read are faded.

import { useRef } from "react";
import { FRAME_SPECS, INDEX } from "@core/distribution.ts";
import { FitNote, measureLine, Screen, useMeasured, W, type FrameProps } from "./parts";

const preview = (body: string): string => body.replace(/\s+/g, " ").trim();

function Skeleton() {
  return (
    <span aria-hidden="true" className="flex flex-col gap-2.5 border-b border-border px-5 py-4 opacity-50">
      <span className="flex items-center justify-between">
        <span className="h-3 w-28 rounded-full bg-muted" />
        <span className="h-2.5 w-8 rounded-full bg-muted" />
      </span>
      <span className="h-3 w-56 rounded-full bg-muted" />
      <span className="h-2.5 w-72 rounded-full bg-muted" />
    </span>
  );
}

export function EmailInbox({ shown, was, brand, fit }: FrameProps) {
  const spec = FRAME_SPECS["email-inbox"];
  const subject = useRef<HTMLSpanElement>(null);
  const chars = spec.preheader?.chars ?? 0;
  const cutAt = (t: string) => {
    const p = preview(t);
    return chars && p.length > chars ? `${p.slice(0, chars).trimEnd()}…` : p;
  };
  const cut = cutAt(shown.body);
  const m = useMeasured(fit, () => ({ lines: [{ field: "subject", n: shown.title.length, shows: measureLine(subject.current, shown.title) ?? shown.title.length }] }), [shown.title]);
  return (
    <>
      <Screen frame="email-inbox" auto className="rounded-xl bg-background ring-1 ring-border">
        <span className="block bg-background text-foreground">
          <Skeleton />
          <span className="flex flex-col gap-1 border-b border-border px-5 py-4">
            <span className="flex items-baseline gap-3">
              <span className="min-w-0 flex-1 truncate text-[17px] font-semibold">{brand}</span>
              <span className="shrink-0 text-[14px] text-muted-foreground">now</span>
            </span>
            {/* The subject, cut where the phone cuts it: the browser's own ellipsis at this width and font. */}
            <span ref={subject} className="block overflow-hidden text-[16px] font-semibold text-ellipsis whitespace-nowrap">
              {was && was.title !== shown.title ? <W from={was.title} to={shown.title} /> : shown.title || " "}
            </span>
            <span className="block overflow-hidden text-[15px] text-ellipsis whitespace-nowrap text-muted-foreground">{was ? <W from={cutAt(was.body)} to={cut} /> : cut}</span>
          </span>
          <Skeleton />
        </span>
      </Screen>
      <FitNote fit={m} frame="email-inbox" here="on this phone" />
    </>
  );
}

export function EmailOpen({ shown, was, brand, fit }: FrameProps) {
  const max = INDEX.email.limits.find((l) => l.id === "body_len")?.max ?? Infinity;
  const words = shown.body.split(/(\s+)/);
  // Where the length people read runs out: the words after it, faded.
  let n = 0;
  let at = words.length;
  for (let i = 0; i < words.length; i++) if ((words[i] ?? "").trim() && ++n > max) {
    at = i;
    break;
  }
  const read = words.slice(0, at).join("");
  const past = words.slice(at).join("");
  const m = useMeasured(fit, () => ({}), [shown.title, shown.body]);
  return (
    <>
      <Screen frame="email-open" auto className="rounded-xl bg-background ring-1 ring-border">
        <span className="block bg-background px-6 pt-6 pb-8 text-foreground">
          <span className="block text-[24px] leading-tight font-semibold">
            <W from={was?.title} to={shown.title || " "} />
          </span>
          <span className="mt-5 flex items-center gap-3">
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-[17px] font-semibold text-muted-foreground">
              {brand.slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[16px] font-semibold">{brand}</span>
              <span className="block text-[14px] text-muted-foreground">to me</span>
            </span>
          </span>
          <span className="mt-6 block text-[17px] leading-relaxed whitespace-pre-wrap">
            {was ? <W from={was.body} to={shown.body} /> : read}
            {!was && past && <span className="text-muted-foreground/50">{past}</span>}
          </span>
        </span>
      </Screen>
      <FitNote fit={m} frame="email-open" here="here" />
    </>
  );
}
