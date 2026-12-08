// What the person is looking at, told to the server as it changes (src/canvas/view.ts), so an agent's
// get_view sees the same part of the board and place_cards puts new cards there. Posted 300ms after the
// last change, and again every minute while the tab is visible, so a view older than two minutes means
// the app isn't open. A picture of someone's view opens the app with ?view=x,y,zoom: it opens there,
// never posts its own view and never tidies the board.

import { useCallback, useEffect, useRef } from "react";
import { api, type BoardView } from "./api";

type Viewport = NonNullable<BoardView["viewport"]>;
type Meta = Omit<BoardView, "viewport" | "screen">;

const DEBOUNCE_MS = 300;
const HEARTBEAT_MS = 60_000;

// The view a picture opens at, from ?view=x,y,zoom; null in the app itself.
export const pictureView = (search: string = typeof location === "undefined" ? "" : location.search): { x: number; y: number; zoom: number } | null => {
  const raw = new URLSearchParams(search).get("view");
  const [x, y, zoom] = (raw ?? "").split(",").map(Number);
  return raw && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(zoom) && (zoom ?? 0) > 0 ? { x: x as number, y: y as number, zoom: zoom as number } : null;
};

// Returns the canvas's onView. `off`: a picture, which reports nothing.
export const useReportView = (product: string, meta: Meta, off: boolean): ((v: Viewport) => void) => {
  const viewport = useRef<Viewport | null>(null);
  const latest = useRef(meta);
  const timer = useRef<number | undefined>(undefined);
  const send = useCallback(() => {
    if (off) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const m = latest.current;
      api.setView(product, { ...m, viewport: m.layout === "list" ? null : viewport.current, screen: [window.innerWidth, window.innerHeight] }).catch(() => undefined);
    }, DEBOUNCE_MS);
  }, [product, off]);
  const key = `${meta.page}|${meta.mode}|${meta.layout}|${meta.selection.join(",")}|${meta.card ?? ""}`;
  useEffect(() => {
    latest.current = meta;
    send();
    // The meta's words are the key: a new array with the same ids isn't a change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, send]);
  useEffect(() => {
    const t = window.setInterval(() => document.visibilityState === "visible" && send(), HEARTBEAT_MS);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(timer.current);
    };
  }, [send]);
  return useCallback(
    (v: Viewport) => {
      viewport.current = v;
      send();
    },
    [send],
  );
};
