// The frame as its reader will see it: an inbox on a phone, a post in a feed,
// a homepage hero, a page. Claims are rendered, so you judge the real words.

import { renderCitations } from "@core/claimtext.ts";
import type { ChannelId, Claim } from "@core/types.ts";
import type { Draft } from "@/lib/api";

export function ChannelPreview({ channel, draft, claims, name }: { channel: ChannelId; draft: Draft; claims: Claim[]; name: string }) {
  const r = (s: string) => renderCitations(s, claims);
  if (channel === "email") {
    return (
      <div className="w-full max-w-72 rounded-3xl bg-surface p-3 shadow-tile ring-1 ring-border">
        <p className="px-1 text-sm text-muted-foreground">Inbox</p>
        <div className="mt-2 rounded-2xl bg-muted/60 p-3">
          <p className="flex justify-between gap-2 text-sm">
            <span className="font-medium text-foreground">You</span>
            <span className="text-muted-foreground">now</span>
          </p>
          <p className="truncate text-sm font-medium text-foreground">{r(draft.subject) || "No subject"}</p>
          <p className="line-clamp-2 text-sm text-muted-foreground">{r(draft.body) || "…"}</p>
        </div>
      </div>
    );
  }
  if (channel === "post") {
    return (
      <div className="w-full max-w-80 rounded-3xl bg-surface p-4 shadow-tile ring-1 ring-border">
        <p className="flex items-center gap-2 text-sm">
          <span className="size-7 rounded-full bg-muted" aria-hidden="true" />
          <span className="font-medium text-foreground">You</span>
        </p>
        <p className="mt-2 text-sm whitespace-pre-wrap text-foreground">{r(draft.body) || "…"}</p>
      </div>
    );
  }
  if (channel === "hero") {
    const lines = r(draft.body).split("\n");
    const sub = lines.filter((l) => l.trim() && !/^\s*[-*•]\s+/.test(l)).join(" ");
    const bullets = lines.filter((l) => /^\s*[-*•]\s+/.test(l)).map((l) => l.replace(/^\s*[-*•]\s+/, ""));
    return (
      <div className="w-full rounded-3xl bg-surface px-6 py-8 text-center shadow-tile ring-1 ring-border">
        <p className="text-sm text-muted-foreground">{name}</p>
        <p className="mx-auto mt-3 max-w-[65ch] text-2xl leading-tight font-semibold text-foreground">{r(draft.title) || "Headline"}</p>
        {sub && <p className="mx-auto mt-3 max-w-[65ch] text-base text-muted-foreground">{sub}</p>}
        {bullets.length > 0 && (
          <ul className="mt-4 flex flex-wrap justify-center gap-2">
            {bullets.map((b) => (
              <li key={b} className="rounded-full bg-muted px-3 py-1 text-sm text-foreground">
                {b}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  return (
    <div className="w-full rounded-3xl bg-surface p-5 shadow-tile ring-1 ring-border">
      <p className="text-lg font-semibold text-foreground">{r(draft.title) || "Title"}</p>
      <p className="mt-2 line-clamp-6 text-sm whitespace-pre-wrap text-muted-foreground">{r(draft.body) || "…"}</p>
    </div>
  );
}
