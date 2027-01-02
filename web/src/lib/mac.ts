// The page's side of the Mac app (app/Tract.swift): where you are, so it opens there again; what needs
// you, as the Dock's count and in its menus; and a notification when something new does, or an agent
// finishes. In a browser none of it runs. The app marks the page (<html data-mac="window|full">) before
// it draws; styles.css makes room for the window's buttons, and any bar with data-bar moves the window.

import { useEffect, useRef } from "react";
import type { Thing } from "@protocol/types.ts";
import { FINISHED } from "@/now/useNotify";
import { hashOf } from "@/now/where";
import { port } from "./macport";

// What its menu asks for with "Start a Business…".
export const startsOne = (hash: string): boolean => port !== undefined && /\/s\/start(\?|$)/.test(hash);

export function useMacFrame(): void {
  useEffect(() => {
    if (!port) return;
    const to = port;
    to.postMessage({ do: "ready" });
    const at = () => to.postMessage({ do: "at", to: window.location.hash || "#/" });
    // An address can change without a hashchange, so where you were is also kept as it's left.
    const when = ["hashchange", "blur", "pagehide"];
    for (const w of when) window.addEventListener(w, at);
    return () => {
      for (const w of when) window.removeEventListener(w, at);
    };
  }, []);
}

// What a list has that it didn't have last time. Nothing is new the first time.
const useFresh = (things: Thing[], ready: boolean, tell: (fresh: Thing[]) => void): void => {
  const had = useRef<Set<string> | null>(null);
  const said = things.map((t) => t.at).join("\n");
  useEffect(() => {
    if (!port || !ready) return;
    const before = had.current;
    had.current = new Set([...(before ?? []), ...things.map((t) => t.at)]);
    const fresh = before ? things.filter((t) => !before.has(t.at)) : [];
    if (fresh.length) tell(fresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only what's in the list decides it
  }, [said, ready]);
};

interface Dock {
  businesses: { space: string; name: string }[];
  // The business each thing that needs the person is in: as many as Home's own number says.
  waits: string[];
  waiting: Thing[];
  work: Thing[];
  ready: boolean;
}
export function useDock({ businesses, waits, waiting, work, ready }: Dock): void {
  const places = businesses.map((b) => ({ name: b.name, to: hashOf(b.space), waits: waits.filter((w) => w === b.space).length }));
  const says = ready ? JSON.stringify({ do: "waiting", count: waits.length, places }) : "";
  useEffect(() => {
    if (port && says) port.postMessage(JSON.parse(says) as { do: "waiting"; count: number; places: typeof places });
  }, [says]);
  // The app itself says nothing while its window is the one in front.
  useFresh(waiting, ready, ([first, ...more]) => {
    if (first) port?.postMessage({ do: "notify", title: more.length ? `${more.length + 1} things wait on you` : "Waiting on you", body: first.name, to: "#/" });
  });
  useFresh(work.filter((w) => FINISHED[w.state?.id ?? ""]), ready, (done) => {
    for (const t of done) port?.postMessage({ do: "notify", title: FINISHED[t.state?.id ?? ""] ?? "An ask ended", body: t.name, to: hashOf(t.at) });
  });
}
