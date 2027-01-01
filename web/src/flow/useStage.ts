// Where everything sits and where it's seen from: every box a tile when you look at all of it, a card
// up close, and the view following what's happening until the person takes hold of it.

import { useCallback, useMemo, useState } from "react";
import type { Flow } from "@core/flow.ts";
import { framed, ROUND, type View } from "./Canvas";
import { layout, TILE, tileGaps, WIDTH, type Size } from "./layout";
import type { Places } from "./places";

export type Cam = { is: "all" } | { is: "on"; ids: string[] } | { is: "held"; view: View; tiles: boolean };
export const ALL: Cam = { is: "all" };
// Cards are shown whenever all of them can be read at once. Otherwise all of it is tiles.
const READS = 0.8;
// Where a box was put is where its card is. Tiles are smaller, so they're put closer together.
const CLOSER = { x: 0.46, y: 0.95 };

export function useStage({ drawn, ids, dir, places, phone }: { drawn: Flow; ids: string[]; dir: Flow["dir"]; places: Places; phone: boolean }) {
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  const onSize = useCallback((id: string, s: Size) => setSizes((was) => (was[id]?.w === s.w && was[id]?.h === s.h ? was : { ...was, [id]: s })), []);
  const [room, setRoom] = useState<Size>({ w: 0, h: 0 });
  const onRoom = useCallback((s: Size) => setRoom(s), []);
  const cards = useMemo(() => layout(drawn, sizes, dir, places), [drawn, sizes, dir, places]);
  const small = useMemo(() => {
    const size = Object.fromEntries(drawn.boxes.map((b) => [b.id, { w: TILE, h: TILE }]));
    const near: Places = Object.fromEntries(Object.entries(places).map(([id, p]) => [id, { x: p.x * CLOSER.x, y: p.y * CLOSER.y }]));
    return layout(drawn, size, dir, near, tileGaps(dir));
  }, [drawn, dir, places]);
  const [cam, setCam] = useState<Cam>(ALL);
  const cardRects = (of: string[]) => of.flatMap((id) => (cards[id] ? [{ ...cards[id], ...(sizes[id] ?? { w: WIDTH, h: 150 }) }] : []));
  const allCards = framed(cardRects(ids), room, { min: 0.05, max: 1 });
  const fits = allCards.z >= READS;
  const tiles = cam.is === "held" ? cam.tiles : cam.is === "all" ? !fits : false;
  const view = ((): View => {
    if (cam.is === "held") return cam.view;
    const near = cam.is === "on" ? cam.ids.filter((id) => cards[id]) : [];
    if (near.length) return framed(cardRects(near), room, { min: phone ? 0.72 : 0.6, max: 0.95 });
    if (!tiles) return allCards;
    // A name sits under its tile, or beside it when they run downwards.
    const label = dir === "LR" ? { x: 26, y: 12, w: 52, h: 62 } : { x: 14, y: 12, w: 214, h: 24 };
    // Lines that go back go round outside everything, and are part of what's seen.
    const back = new Set(drawn.links.filter((l) => !l.tie && small[l.a] && small[l.b] && (dir === "LR" ? (small[l.b]?.x ?? 0) < (small[l.a]?.x ?? 0) : (small[l.b]?.y ?? 0) < (small[l.a]?.y ?? 0))).flatMap((l) => [l.a, l.b]));
    const round = (id: string) => (back.has(id) ? ROUND : 0);
    return framed(ids.flatMap((id) => (small[id] ? [dir === "LR" ? { x: small[id].x - label.x, y: small[id].y - label.y, w: TILE + label.w, h: TILE + label.h + round(id) } : { x: small[id].x - label.x - round(id), y: small[id].y - label.y, w: TILE + label.w + round(id), h: TILE + label.h }] : [])), room, { min: 0.15, max: 1.25 });
  })();
  const hold = useCallback((v: View) => setCam((c) => ({ is: "held", view: v, tiles: c.is === "held" ? c.tiles : tiles })), [tiles]);
  // Follows along unless the person has taken hold of it.
  const look = useCallback((to: Cam) => setCam((c) => (c.is === "held" ? c : to)), []);
  return { sizes, onSize, room, onRoom, cards, at: tiles ? small : cards, cam, setCam, fits, tiles, view, hold, look, glide: cam.is !== "held" && room.w > 0 };
}
