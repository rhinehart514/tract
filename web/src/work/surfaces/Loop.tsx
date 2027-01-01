// One loop, small and live: the flow's own canvas, looked at and not touched, with what's on it now and
// whether it's on. Opening it goes to the loop itself.

import { useCallback, useMemo, useState } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import type { Address, Thing } from "@protocol/types.ts";
import { readFlow, type Flow } from "@core/flow.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Canvas } from "@/flow/Canvas";
import { textOf } from "@/flow/held";
import { layout, WIDTH, type Size } from "@/flow/layout";
import { KINDS } from "@/flow/looks";
import { readPlaces } from "@/flow/places";
import { useLook } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { hashOf } from "@/now/where";
import { pickKey, type SurfaceProps } from "../types";
import { bounds } from "./canvasLayout";

const nothing = () => undefined;
const sizeOf = (b: Flow["boxes"][number], sizes: Record<string, Size>): Size => sizes[b.id] ?? { w: b.kind === "if" ? 264 : WIDTH, h: 80 };

export function Loop(p: SurfaceProps) {
  const at = p.surface.at?.find((a) => partsOfAddress(a).kind === "flow") ?? p.things.find((t) => t.kind === "flow")?.at;
  if (!at) return <p className="px-4 py-3 text-sm text-muted-foreground">No loop here yet.</p>;
  return <One key={at} p={p} flowAt={at} />;
}

function One({ p, flowAt }: { p: SurfaceProps; flowAt: Address }) {
  const { seen, error, retry } = useLook({ at: flowAt });
  const thing: Thing | null = seen?.thing ?? p.things.find((t) => t.at === flowAt) ?? null;
  const text = thing ? textOf(thing) : null;
  const flow = useMemo<Flow | null>(() => {
    if (text === null) return null;
    try {
      return readFlow(text);
    } catch {
      return null;
    }
  }, [text]);
  const places = useMemo(() => readPlaces(text ?? ""), [text]);
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  const onSize = useCallback((id: string, s: Size) => setSizes((was) => (was[id]?.w === s.w && was[id]?.h === s.h ? was : { ...was, [id]: s })), []);
  const [room, setRoom] = useState<Size>({ w: 0, h: 0 });
  // Across or down, whichever comes out bigger in the room there is, unless somebody placed the boxes.
  const { dir, positions } = useMemo((): { dir: Flow["dir"]; positions: ReturnType<typeof layout> } => {
    if (!flow) return { dir: "LR", positions: {} };
    const ways = (Object.keys(places).length ? [flow.dir] : (["LR", "TD"] as Flow["dir"][])).map((d) => {
      const at = layout(flow, sizes, d, places);
      const b = bounds(flow.boxes.flatMap((x) => (at[x.id] ? [{ ...(at[x.id] as { x: number; y: number }), ...sizeOf(x, sizes) }] : [])));
      return { dir: d, positions: at, z: b.w ? Math.min(p.width / b.w, p.height / b.h) : 0 };
    });
    return ways.reduce((a, b) => (b.z > a.z ? b : a));
  }, [flow, sizes, places, p.width, p.height]);

  // How many are standing at each box right now.
  const here = useMemo(() => {
    const out = new Map<string, number>();
    for (const s of seen?.groups.find((g) => g.kind === "step")?.things ?? []) {
      const box = String(s.values?.find((v) => v.id === "box")?.value ?? "");
      if (box && s.state?.id !== "done" && s.state?.id !== "stopped") out.set(box, (out.get(box) ?? 0) + 1);
    }
    return out;
  }, [seen]);
  const lines = useMemo(() => (flow?.links ?? []).map((link) => ({ link, says: "", busy: thing?.state?.id === "on" && (here.get(link.b) ?? 0) > 0 })), [flow, here, thing]);

  // All of it, in the room there is.
  const view = useMemo(() => {
    const boxes = (flow?.boxes ?? []).flatMap((b) => ((at) => (at ? [{ ...at, ...sizeOf(b, sizes) }] : []))(positions[b.id]));
    if (!boxes.length || !room.w) return null;
    const [l, t] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))];
    const [w, h] = [Math.max(...boxes.map((b) => b.x + b.w)) - l, Math.max(...boxes.map((b) => b.y + b.h)) - t];
    const z = Math.min(1, (room.w - 32) / w, (room.h - 24) / h);
    return { z, x: (room.w - w * z) / 2 - l * z, y: (room.h - h * z) / 2 - t * z };
  }, [flow, positions, sizes, room]);

  const open = () => void (window.location.hash = hashOf(flowAt));
  const going = [...here.values()].reduce((a, b) => a + b, 0);
  const is = p.picked.has(pickKey({ at: flowAt }));

  if (error && !thing)
    return (
      <div className="flex items-center gap-3 px-4 py-3 text-sm">
        <span>{error.message}</span>
        <Button size="sm" variant="secondary" onClick={retry}>
          Try again
        </Button>
      </div>
    );
  if (!thing || !flow) return <Skeleton className="m-4 h-24 rounded-tile" />;
  return (
    <div className="flex flex-col" style={{ width: p.width, height: p.height }}>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {/* The flow's own drawing: nothing in it can be moved, typed in or tabbed to from here. */}
        <div inert className="pointer-events-none absolute inset-0 [&_.canvas-fill]:bg-transparent! [&_.canvas-fill]:bg-none! [&_[data-box]>button]:hidden [&_[data-line]]:hidden">
          <Canvas
            boxes={flow.boxes}
            dir={dir}
            lines={lines}
            at={positions}
            sizes={sizes}
            onSize={onSize}
            view={view}
            room={room}
            onRoom={setRoom}
            onView={nothing}
            selected={null}
            onSelect={nothing}
            onMove={nothing}
            onJoin={nothing}
            onAdd={nothing}
            onLine={nothing}
            onDelete={nothing}
            name={(b) => b.title}
            faded={null}
          >
            {(b) => (
              <div className="flex items-start gap-2 px-4 py-3 text-base">
                <span aria-hidden="true" className={cn("mt-2 size-2 shrink-0 rounded-full", KINDS[b.kind].dot)} />
                <span className="min-w-0 flex-1 font-medium wrap-anywhere">{b.kind === "agent" ? (b.job ?? b.title) : b.title}</span>
                {(here.get(b.id) ?? 0) > 0 && <span className="shrink-0 rounded-full bg-selection/12 px-2 tabular-nums">{here.get(b.id)}</span>}
              </div>
            )}
          </Canvas>
        </div>
        <button type="button" onClick={open} aria-label={`Open ${thing.name}. ${flow.boxes.map((b) => `${b.title}${here.get(b.id) ? `, ${here.get(b.id)} here` : ""}`).join(", then ")}`} className="absolute inset-0 cursor-pointer rounded-item outline-none focus-visible:ring-2 focus-visible:ring-selection focus-visible:ring-inset" />
      </div>
      <div className="flex items-center gap-2 px-4 py-2 text-sm">
        <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", thing.state?.id === "on" ? "bg-success" : "bg-(--frame-line)")} />
        <button type="button" aria-pressed={is} onClick={(e) => p.onPick({ at: flowAt, name: thing.name }, e.shiftKey || e.metaKey)} className="min-w-0 flex-1 truncate rounded-item text-left outline-none focus-visible:ring-2 focus-visible:ring-selection aria-pressed:ring-2 aria-pressed:ring-selection">
          {thing.name}
        </button>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {thing.state?.label ?? ""}
          {going > 0 ? ` · ${going} on it` : ""}
        </span>
        <Button size="sm" variant="ghost" className="-mr-3 text-xs pointer-coarse:min-h-11" onClick={open}>
          Open
        </Button>
      </div>
    </div>
  );
}
