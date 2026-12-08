// Copy as the web shows it to someone who hasn't clicked yet: a row in a directory, a search result, a
// shared link's card. A search result cuts its title and its line under it at the widths a laptop gives
// them (FRAME_SPECS cutWidth), measured here in its font; a link card's picture keeps the ratio the
// platforms ask for. No one's logo or colours: the layout only.

import { useLayoutEffect, useRef, useState } from "react";
import { FRAME_SPECS, INDEX } from "@core/distribution.ts";
import { charsThatFit, FitNote, fontOf, linesOf, measureLine, Screen, useMeasured, W, type FrameProps } from "./parts";

export function Listing({ shown, was, brand, fit }: FrameProps) {
  const max = INDEX.listing.limits.find((l) => l.id === "listing_len")?.max ?? Infinity;
  const { text } = linesOf(shown.body);
  const tagline = text[0] ?? "";
  const rest = text.slice(1).join(" ");
  // The listing's length counts the whole body; what runs past it is faded.
  const room = Math.max(0, max - tagline.length);
  const m = useMeasured(fit, () => ({}), [shown.title, shown.body]);
  return (
    <>
      <Screen frame="listing" auto className="rounded-xl bg-background ring-1 ring-border">
        <span className="flex gap-3 bg-background p-4 text-foreground">
          <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-xl bg-muted text-[18px] font-semibold text-muted-foreground">
            {(shown.title || brand).slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">
              <W from={was?.title} to={shown.title || brand} />
            </span>
            <span className="block text-[13px] leading-snug text-muted-foreground">{was ? <W from={linesOf(was.body).text[0]} to={tagline} /> : tagline}</span>
            {rest && (
              <span className="mt-2 block text-[13px] leading-snug">
                {was ? (
                  <W from={linesOf(was.body).text.slice(1).join(" ")} to={rest} />
                ) : (
                  <>
                    {rest.slice(0, room)}
                    {rest.length > room && <span className="text-muted-foreground/45">{rest.slice(room)}</span>}
                  </>
                )}
              </span>
            )}
          </span>
        </span>
      </Screen>
      <FitNote fit={m} frame="listing" here="here" />
    </>
  );
}

export function SearchResult({ shown, was, brand, fit }: FrameProps) {
  const cw = FRAME_SPECS["search-result"].cutWidth;
  const title = useRef<HTMLSpanElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const body = shown.body.replace(/\s+/g, " ").trim();
  const m = useMeasured(fit, () => ({ lines: [{ field: "title", n: shown.title.length, shows: measureLine(title.current, shown.title) ?? shown.title.length }] }), [shown.title]);
  // The line under it runs for about cutWidth.body pixels over two lines, then "…": measured in its font.
  const [shows, setShows] = useState(body.length);
  useLayoutEffect(() => setShows(cw && line.current ? charsThatFit(body, cw.body, fontOf(line.current)) : body.length), [body, cw]);
  const said = shows < body.length ? `${body.slice(0, shows).trimEnd()}…` : body;
  return (
    <>
      <Screen frame="search-result" vw={cw?.title ?? 600} vh={160} auto className="rounded-xl bg-background ring-1 ring-border">
        <span className="block bg-background px-0 py-0 text-foreground">
          <span className="flex items-center gap-3 px-4 pt-4">
            <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-[12px] font-semibold text-muted-foreground">
              {brand.slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[14px]">{brand}</span>
              <span aria-hidden="true" className="mt-1 block h-2 w-40 rounded-full bg-muted" />
            </span>
          </span>
          <span className="block px-4 pt-2">
            <span ref={title} className="block w-full overflow-hidden text-[20px] leading-snug text-ellipsis whitespace-nowrap text-selection">
              {was && was.title !== shown.title ? <W from={was.title} to={shown.title} /> : shown.title || " "}
            </span>
          </span>
          <span ref={line} className="block px-4 pt-1 pb-4 text-[14px] leading-[1.58] text-muted-foreground">
            {was ? <W from={was.body.replace(/\s+/g, " ").trim()} to={said} /> : said}
          </span>
        </span>
      </Screen>
      <FitNote fit={m} frame="search-result" here="in a search result" />
    </>
  );
}

export function LinkCard({ shown, was, brand, fit }: FrameProps) {
  const ratio = FRAME_SPECS["link-card"].image?.ratio ?? 1.91;
  const title = useRef<HTMLSpanElement>(null);
  const m = useMeasured(fit, () => ({ lines: [{ field: "title", n: shown.title.length, shows: measureLine(title.current, shown.title) ?? shown.title.length }] }), [shown.title]);
  return (
    <>
      <Screen frame="link-card" auto className="rounded-xl bg-background ring-1 ring-border">
        <span className="block bg-background text-foreground">
          <span aria-hidden="true" className="grid place-items-center bg-muted text-[40px] font-semibold text-muted-foreground/60" style={{ aspectRatio: String(ratio) }}>
            {brand.slice(0, 1).toUpperCase()}
          </span>
          <span className="block border-t border-border px-3.5 py-3">
            <span className="block truncate text-[12px] text-muted-foreground">{brand}</span>
            <span ref={title} className="mt-0.5 block overflow-hidden text-[15px] font-semibold text-ellipsis whitespace-nowrap">
              {was && was.title !== shown.title ? <W from={was.title} to={shown.title} /> : shown.title || " "}
            </span>
            <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-muted-foreground">
              <W from={was?.body} to={shown.body} />
            </span>
          </span>
        </span>
      </Screen>
      <FitNote fit={m} frame="link-card" here="on the card" />
    </>
  );
}
