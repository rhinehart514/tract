// A post on X or Bluesky, as it sits in a feed on a phone, with the count each composer keeps: X weighs
// characters (a link is 23, most emoji 2), Bluesky counts graphemes. Past the limit the words are marked
// the way the composer marks them, and the count goes red.

import { FRAME_SPECS, graphemes, INDEX, xLength } from "@core/distribution.ts";
import { cn } from "@/lib/utils";
import { FitNote, Screen, useMeasured, W, type FrameProps } from "./parts";

// The longest start of the text that still fits: what posts, and what the composer marks past it.
const fitsUpTo = (text: string, max: number, count: (s: string) => number): number => {
  if (count(text) <= max) return text.length;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (count(text.slice(0, mid)) <= max) lo = mid;
    else hi = mid - 1;
  }
  return lo;
};

// The first link in a post, as X draws its card: the host and path it names, without the ref.
const linkIn = (body: string): { host: string; url: string } | null => {
  const m = body.match(/https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"]/);
  if (!m) return null;
  try {
    const u = new URL(m[0]);
    return { host: u.hostname.replace(/^www\./, ""), url: m[0] };
  } catch {
    return null;
  }
};

// X's large-image card under a post that links somewhere: the page's picture at X's own 2:1, the host
// over its corner, and "From host" under it. A neutral picture, since Tract hasn't read the page's own.
function XLinkCard({ host, brand }: { host: string; brand: string }) {
  const ratio = FRAME_SPECS["x-post"].image?.ratio ?? 2;
  return (
    <span data-link-card className="mt-3 block">
      <span aria-label={`Link card for ${host}`} className="relative block overflow-hidden rounded-2xl ring-1 ring-border">
        <span aria-hidden="true" className="grid place-items-center bg-muted text-[40px] font-semibold text-muted-foreground/50" style={{ aspectRatio: String(ratio) }}>
          {brand.slice(0, 1).toUpperCase()}
        </span>
        <span className="absolute bottom-2 left-2 max-w-[80%] truncate rounded-[4px] bg-foreground/60 px-1.5 py-0.5 text-[13px] text-background">{host}</span>
      </span>
      <span className="mt-1 block truncate text-[13px] text-muted-foreground">From {host}</span>
    </span>
  );
}

function Count({ n, max }: { n: number; max: number }) {
  const r = 11;
  const c = 2 * Math.PI * r;
  const over = n > max;
  return (
    <span className="flex items-center gap-2">
      <svg viewBox="0 0 28 28" className="size-7" aria-hidden="true">
        <circle cx="14" cy="14" r={r} fill="none" strokeWidth="2.5" className="stroke-muted" />
        <circle cx="14" cy="14" r={r} fill="none" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={`${Math.min(1, n / max) * c} ${c}`} transform="rotate(-90 14 14)" className={over ? "stroke-destructive" : n / max > 0.9 ? "stroke-warning" : "stroke-selection"} />
      </svg>
      <span className={cn("text-[15px] tabular-nums", over ? "text-destructive" : "text-muted-foreground")}>
        {n}/{max}
      </span>
    </span>
  );
}

function PostFrame({ frame, shown, was, brand, handle, fit }: FrameProps & { frame: "x-post" | "bluesky-post" }) {
  const spec = FRAME_SPECS[frame];
  const limitId = spec.cuts[0]?.limit ?? "";
  const max = INDEX.post.limits.find((l) => l.id === limitId)?.max ?? 0;
  const count = frame === "x-post" ? xLength : graphemes;
  const body = shown.body;
  const n = count(body);
  const at = fitsUpTo(body, max, count);
  const m = useMeasured(fit, () => ({}), [body]);
  const link = linkIn(body);
  return (
    <>
      <Screen frame={frame} auto className="rounded-xl bg-background ring-1 ring-border">
        <span className="flex gap-3 bg-background px-4 pt-4 pb-3 text-foreground">
          <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-muted text-[18px] font-semibold text-muted-foreground">
            {brand.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-1.5 text-[16px]">
              <span className="truncate font-semibold">{brand}</span>
              <span className="truncate text-muted-foreground">
                {frame === "x-post" ? handle : `${handle.slice(1)}.bsky.social`} · now
              </span>
            </span>
            <span className="mt-1 block text-[16px] leading-[1.4] break-words whitespace-pre-wrap">
              {was ? (
                <W from={was.body} to={body} />
              ) : (
                <>
                  {body.slice(0, at)}
                  {at < body.length && <span className="rounded-sm bg-destructive/15 text-destructive">{body.slice(at)}</span>}
                </>
              )}
            </span>
            {frame === "x-post" && link && <XLinkCard host={link.host} brand={brand} />}
            <span className="mt-3 flex items-center justify-between">
              <span aria-hidden="true" className="flex gap-10">
                <span className="h-2.5 w-6 rounded-full bg-muted" />
                <span className="h-2.5 w-6 rounded-full bg-muted" />
                <span className="h-2.5 w-6 rounded-full bg-muted" />
              </span>
              <Count n={n} max={max} />
            </span>
          </span>
        </span>
      </Screen>
      <FitNote fit={m} frame={frame} here="here" />
    </>
  );
}

export const XPost = (p: FrameProps) => <PostFrame frame="x-post" {...p} />;
export const BlueskyPost = (p: FrameProps) => <PostFrame frame="bluesky-post" {...p} />;
