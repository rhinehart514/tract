// While the tab is in the background: tell the person when an ask finishes or something new waits.
// It keeps its own watch, and only while nobody's looking: the screen's own are let go of then.

import { useEffect } from "react";
import type { Seen, Thing } from "@protocol/types.ts";
import { client } from "@/lib/protocol";

const FINISHED: Record<string, string> = { done: "An agent finished", failed: "An ask didn't finish" };

export function useNotify(): void {
  useEffect(() => {
    if (typeof Notification === "undefined") return;
    // Browsers only let it be asked from a click: the first time something is sent is one.
    const ask = () => {
      if (Notification.permission === "default") void Notification.requestPermission();
    };
    let stop: AbortController | null = null;
    // `news` is called for what wasn't there, or wasn't finished, when the tab was left.
    const follow = (kind: string, signal: AbortSignal, keyOf: (t: Thing) => string | null, news: (fresh: Thing[]) => void) => {
      let had: Set<string> | null = null;
      const see = (s: Seen) => {
        const now = (s.groups.find((g) => g.kind === kind)?.things ?? []).flatMap((t) => ((key) => (key ? [{ key, t }] : []))(keyOf(t)));
        const fresh = had ? now.filter((x) => !had?.has(x.key)) : [];
        had = new Set(now.map((x) => x.key));
        if (fresh.length) news(fresh.map((x) => x.t));
      };
      void client()
        .then((c) => c.watch({ kind, limit: 200 }, see, signal))
        .catch(() => undefined);
    };
    const onVisibility = () => {
      stop?.abort();
      stop = null;
      if (!document.hidden || Notification.permission !== "granted") return;
      stop = new AbortController();
      follow("waiting", stop.signal, (t) => t.at, ([first, ...more]) => {
        if (first) new Notification(more.length ? `${more.length + 1} things wait on you` : "Waiting on you", { body: first.name, tag: "tract-waiting" });
      });
      follow("work", stop.signal, (t) => (t.state && FINISHED[t.state.id] ? t.at : null), (done) => {
        for (const t of done) new Notification(FINISHED[t.state?.id ?? ""] ?? "An ask ended", { body: t.name, tag: `tract-${t.at}` });
      });
    };
    window.addEventListener("submit", ask, true);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop?.abort();
      window.removeEventListener("submit", ask, true);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
}
