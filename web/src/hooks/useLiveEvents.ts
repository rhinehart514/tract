// The server says what changed (GET /api/events); this turns each change into the refetches that show it,
// and has whatever is on screen looked at again (lib/protocol.ts). One stream for the whole browser: a
// browser opens six connections to one address however many tabs there are, so the tab that holds the
// lock listens and tells the others, and when it closes the next one takes over.

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { apply, Change, parsed } from "@/lib/changes";
import { moved } from "@/lib/protocol";

const NAME = "cofork:news";

// Listens until told to stop. `news` hears each change, and null when anything at all could have changed.
const listen = (news: (e: Change | null) => void, signal: AbortSignal) => {
  let wait = 1000;
  // Whoever listened before may have missed something as it left.
  let missed = true;
  const open = () => {
    if (signal.aborted) return;
    const s = new EventSource("/api/events");
    const close = () => s.close();
    signal.addEventListener("abort", close);
    s.addEventListener("change", (m) => {
      const e = Change.safeParse(parsed(String(m.data)));
      if (e.success) news(e.data);
    });
    // After a drop (the server restarted, the laptop slept), anything could have changed.
    s.addEventListener("ready", () => {
      if (missed) news(null);
      missed = false;
      wait = 1000;
    });
    s.addEventListener("error", () => {
      missed = true;
      // The browser retries a dropped connection itself, but gives up for good after an
      // error answer (a 503, a proxy page). Then we open a new one, waiting longer each time.
      if (s.readyState !== EventSource.CLOSED || signal.aborted) return;
      signal.removeEventListener("abort", close);
      window.setTimeout(open, wait);
      wait = Math.min(wait * 2, 15_000);
    });
  };
  open();
};

export function useLiveEvents(): void {
  const qc = useQueryClient();
  useEffect(() => {
    const stop = new AbortController();
    const hear = (e: Change | null) => {
      if (stop.signal.aborted) return;
      if (e === null) void qc.invalidateQueries();
      else if (e.kind !== "moved") apply(qc, e);
      moved();
    };
    // A phone at a plain http address has no locks: each tab listens for itself, while it's looked at.
    if (!("locks" in navigator) || typeof BroadcastChannel === "undefined") {
      let now: AbortController | null = null;
      const seen = () => {
        if (document.hidden) return now?.abort(), void (now = null);
        if (now) return;
        listen(hear, (now = new AbortController()).signal);
      };
      seen();
      document.addEventListener("visibilitychange", seen);
      return () => {
        stop.abort();
        now?.abort();
        document.removeEventListener("visibilitychange", seen);
      };
    }
    const tabs = new BroadcastChannel(NAME);
    tabs.addEventListener("message", (m: MessageEvent<{ e: Change | null }>) => hear(m.data.e));
    navigator.locks
      .request(NAME, { signal: stop.signal }, () => {
        listen((e) => (hear(e), tabs.postMessage({ e })), stop.signal);
        // Held for as long as this page is open.
        return new Promise<void>((done) => stop.signal.addEventListener("abort", () => done()));
      })
      // Closed while still waiting for its turn.
      .catch(() => undefined);
    return () => {
      stop.abort();
      tabs.close();
    };
  }, [qc]);
}
