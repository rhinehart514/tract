// What a yes to a ready change covers, in words: what's new where it's seen, and all of it a press away.

import type { Change } from "@core/moves.ts";

export function News({ change }: { change: Change }) {
  return (
    <div className="space-y-1 px-1 text-sm">
      {change.news.length > 0 && (
        <ul className="space-y-0.5">
          {change.news.map((w) => <li key={w} className="wrap-anywhere">{w}</li>)}
        </ul>
      )}
      {change.shows && (
        <details className="text-xs text-muted-foreground">
          <summary className="w-fit cursor-pointer rounded-item underline decoration-border underline-offset-4 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-3">Everything it does</summary>
          <div role="region" aria-label="Everything it does" tabIndex={0} className="mt-1 max-h-48 overflow-y-auto rounded-item wrap-anywhere whitespace-pre-wrap outline-none focus-visible:ring-2 focus-visible:ring-ring/60">{change.shows}</div>
        </details>
      )}
    </div>
  );
}
