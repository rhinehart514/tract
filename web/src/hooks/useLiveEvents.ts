// The server says what changed (GET /api/events); this turns each change into the
// refetches that show it. One stream for the whole app, opened once.

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { z } from "zod";
import { keys } from "@/lib/queries";

const Change = z.object({
  product: z.string().nullable(),
  kind: z.enum(["file", "requests", "signals", "offer", "products", "start"]),
  dir: z.string().optional(),
});
type Change = z.infer<typeof Change>;

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const apply = (qc: QueryClient, e: Change) => {
  if (e.kind === "start") {
    if (e.dir) void qc.invalidateQueries({ queryKey: keys.start(e.dir) });
    void qc.invalidateQueries({ queryKey: keys.repos });
    return;
  }
  // What waits on you, per product, sits on the tabs: every change can move it.
  void qc.invalidateQueries({ queryKey: keys.state });
  // The portfolio home ranks the same list across every product.
  void qc.invalidateQueries({ queryKey: keys.portfolio });
  if (e.kind === "products" || !e.product) {
    void qc.invalidateQueries({ queryKey: keys.repos });
    if (!e.product) return;
  }
  // The .tract file holds the offer too, and proposals and alerts change it.
  if (e.kind === "file" || e.kind === "offer" || e.kind === "products") void qc.invalidateQueries({ queryKey: keys.offer(e.product) });
  // A save in flight answers with the board itself; a load now could land under it.
  if (qc.isMutating({ mutationKey: keys.save(e.product) }) === 0) void qc.invalidateQueries({ queryKey: keys.workspace(e.product) });
};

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
        if (e.success) apply(qc, e.data);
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
