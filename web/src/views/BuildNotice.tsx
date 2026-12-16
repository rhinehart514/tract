// Tract is used while it's being changed. This says so when the code you're using isn't one piece:
// a page built from another commit than the server's, Tract's tools or the store's host on other
// code (version skew), or a dev build writing a dev copy of a .tract file instead of the real one.
// Nothing shows when all of it is the same code and nothing waits on `tract promote`.

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useMedia } from "@/hooks/useMedia";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

const PAGE = typeof __TRACT_COMMIT__ === "string" ? __TRACT_COMMIT__ : "";

export function BuildNotice() {
  // Processes start and stop without a live event; a server restart refetches everything on its own.
  const { data } = useQuery({ queryKey: keys.build, queryFn: api.build, refetchInterval: 30_000 });
  // On a phone it sits over the board: one line until it's opened.
  const wide = useMedia("(min-width: 1024px)");
  const [open, setOpen] = useState(false);
  if (!data) return null;
  const lines = [
    ...(PAGE && data.commit && PAGE !== data.commit ? [`This page is from ${PAGE}, the server runs ${data.commit}. Reload, or run pnpm build.`] : []),
    ...data.skew.map((s) => `${s}.`),
    ...(data.devCopies.length ? [`Dev copy of ${data.devCopies.map((c) => c.name).join(", ")}: run tract promote there to keep it.`] : []),
  ];
  if (!data.dev && !lines.length) return null;
  const shown = wide || open;
  return (
    <aside aria-label="Which code is running" className="pointer-events-auto fixed bottom-4 left-4 z-bar max-w-80 rounded-tile border border-border bg-background px-3 py-2 text-xs text-muted-foreground shadow-float">
      <button type="button" disabled={wide || !lines.length} onClick={() => setOpen((o) => !o)} aria-expanded={lines.length && !wide ? open : undefined} className="flex items-center gap-1.5 text-left font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-default">
        <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${lines.length ? "bg-warning" : "bg-success"}`} />
        {data.dev ? `Dev build · ${data.label}` : "Different code running"}
        {!shown && lines.length > 0 && <span className="font-normal text-muted-foreground tabular-nums">· {lines.length}</span>}
      </button>
      {shown &&
        lines.map((l) => (
          <p key={l} className="mt-1">
            {l}
          </p>
        ))}
    </aside>
  );
}
