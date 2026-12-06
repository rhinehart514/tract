// The server says what changed (GET /api/events); this turns each change into the
// refetches that show it. One stream for the whole app, opened once.

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api } from "@/lib/api";
import { apply, Change, parsed } from "@/lib/changes";

export function useLiveEvents(): void {
  const qc = useQueryClient();
  useEffect(() => {
    let source: EventSource | null = null;
    let timer: number | undefined;
    let wait = 1000;
    let dropped = false;
    let stopped = false;
    const open = () => {
      const s = new EventSource("/api/events");
      source = s;
      s.addEventListener("change", (m) => {
        const e = Change.safeParse(parsed(String(m.data)));
        if (e.success) apply(qc, e.data, api.portfolioRow);
      });
      // After a drop (the server restarted, the laptop slept), anything could have changed.
      s.addEventListener("ready", () => {
        if (dropped) void qc.invalidateQueries();
        dropped = false;
        wait = 1000;
      });
      s.addEventListener("error", () => {
        dropped = true;
        // The browser retries a dropped connection itself, but gives up for good after an
        // error answer (a 503, a proxy page). Then we open a new one, waiting longer each time.
        if (s.readyState !== EventSource.CLOSED || stopped) return;
        s.close();
        timer = window.setTimeout(open, wait);
        wait = Math.min(wait * 2, 15_000);
      });
    };
    open();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      source?.close();
    };
  }, [qc]);
}
