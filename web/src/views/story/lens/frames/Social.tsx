// A post on LinkedIn, a post on Reddit and a short video's script, each as it's read on a phone
// (FRAME_SPECS in core/distribution.ts). LinkedIn folds a post behind "see more"; Reddit's list shows a
// title and a few lines; a short video is a hook, three beats and the ask, timed as it's spoken. Neutral
// recreations in quiet greys, none of the places' own art.

import { INDEX } from "@core/distribution.ts";
import { FitNote, linesOf, Screen, W, type FrameProps } from "./parts";

const maxOf = (id: string): number => INDEX.post.limits.find((l) => l.id === id)?.max ?? 0;
const words = (t: string) => (t.match(/\S+/g) ?? []).length;

function Bar() {
  return (
    <span aria-hidden="true" className="mt-3 flex gap-8 border-t border-border pt-2.5">
      <span className="h-2.5 w-10 rounded-full bg-muted" />
      <span className="h-2.5 w-12 rounded-full bg-muted" />
      <span className="h-2.5 w-10 rounded-full bg-muted" />
      <span className="h-2.5 w-8 rounded-full bg-muted" />
    </span>
  );
}

export function LinkedInPost({ shown, was, brand, fit }: FrameProps) {
  const fold = maxOf("linkedin_more");
  const body = shown.body;
  const folded = body.length > fold;
  return (
    <>
      <Screen frame="linkedin-post" auto className="rounded-xl bg-background ring-1 ring-border">
        <span className="block bg-background px-4 pt-4 pb-3 text-foreground">
          <span className="flex items-center gap-2.5">
            <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-md bg-muted text-[18px] font-semibold text-muted-foreground">
              {brand.slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold">{brand}</span>
              <span className="block text-[13px] text-muted-foreground">now</span>
            </span>
          </span>
          <span className="mt-3 block text-[15px] leading-[1.45] break-words whitespace-pre-wrap">
            {was ? (
              <W from={was.body} to={body} />
            ) : (
              <>
                {body.slice(0, fold)}
                {folded && (
                  <>
                    … <span className="text-muted-foreground">see more</span>
                  </>
                )}
              </>
            )}
          </span>
          <Bar />
        </span>
      </Screen>
      <FitNote fit={fit} frame="linkedin-post" here="in the feed" />
    </>
  );
}

export function RedditPost({ shown, was, brand, fit }: FrameProps) {
  return (
    <>
      <Screen frame="reddit-post" auto className="rounded-xl bg-background ring-1 ring-border">
        <span className="block bg-background px-4 pt-3.5 pb-3 text-foreground">
          <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <span aria-hidden="true" className="size-5 shrink-0 rounded-full bg-muted" />
            <span className="truncate">r/ a subreddit you pick · u/{brand.toLowerCase().replace(/\s+/g, "")}</span>
          </span>
          <span className="mt-2 block text-[17px] leading-snug font-semibold break-words">{was ? <W from={was.title} to={shown.title} /> : shown.title || "A title"}</span>
          <span className="mt-1.5 line-clamp-6 block text-[14px] leading-[1.45] break-words whitespace-pre-wrap text-foreground/85">{was ? <W from={was.body} to={shown.body} /> : shown.body}</span>
          <Bar />
        </span>
      </Screen>
      <FitNote fit={fit} frame="reddit-post" here="on Reddit" />
    </>
  );
}

// About 150 words a minute spoken (the limit's own source): the script's length in seconds.
export function VideoScript({ shown, was, fit }: FrameProps) {
  const { text, bullets } = linesOf(shown.body);
  const seconds = Math.round((words(`${shown.title} ${shown.body}`) / 150) * 60);
  return (
    <>
      <Screen frame="video-script" className="rounded-[22px] bg-muted ring-1 ring-border">
        <span className="flex h-full flex-col justify-between px-7 pt-16 pb-14 text-foreground">
          <span className="block text-[34px] leading-[1.15] font-semibold tracking-tight break-words">{was ? <W from={was.title} to={shown.title} /> : shown.title || "The hook"}</span>
          <span className="block space-y-4">
            {bullets.slice(0, 3).map((b, i) => (
              <span key={i} className="flex gap-3 text-[22px] leading-snug">
                <span className="w-5 shrink-0 text-muted-foreground tabular-nums">{i + 1}</span>
                <span className="min-w-0 break-words">{b}</span>
              </span>
            ))}
          </span>
          <span className="block">
            <span className="block text-[22px] leading-snug font-medium break-words">{text.join(" ")}</span>
            <span className="mt-3 block text-[18px] text-muted-foreground tabular-nums">About {seconds} seconds spoken</span>
          </span>
        </span>
      </Screen>
      <FitNote fit={fit} frame="video-script" here="spoken" />
    </>
  );
}
