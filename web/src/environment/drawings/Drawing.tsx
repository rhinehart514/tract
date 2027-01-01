// Which drawing a surface gets, from what it shows and what's in it. Anything without one of its own is
// drawn by the surface views the workspace already has.

import { Suspense, useCallback, useMemo } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import { ErrorBoundary } from "@/components/patterns/ErrorBoundary";
import { Skeleton } from "@/components/patterns/Skeleton";
import { VIEWS } from "@/work/surfaces";
import type { SurfaceProps } from "@/work/types";
import { Bets, Costs, Routes, Sides, Tests, Where } from "./Compare";
import { Backwards } from "./Backwards";
import { Claims } from "./Claims";
import { channelOf } from "./geometry";
import { Drafts, Pages, Rows } from "./Lists";
import { Open } from "./Open";
import { People } from "./People";
import { Timeline } from "./Timeline";
import { Ways } from "./Ways";
import { SystemPicture } from "../../lab/shell/theirs";
import type { DrawProps } from "./draw";

function Old(p: DrawProps & { old: Omit<SurfaceProps, "surface" | "at" | "space" | "things" | "total" | "picked" | "change"> }) {
  const View = VIEWS[p.surface.shows];
  // A whole thing is picked as its address here, and as its address and no part over there.
  const picked = useMemo(() => new Set([...p.picked].map((k) => k.replace(/#$/, ""))), [p.picked]);
  return <View surface={p.surface} at={p.at} space={p.space} things={p.things} total={p.total} picked={picked} change={(patch, o) => p.change(patch, o?.key)} {...p.old} />;
}

export function Drawing(p: DrawProps & { role: "lead" | "support"; old: Omit<SurfaceProps, "surface" | "at" | "space" | "things" | "total" | "picked" | "change">; height: number }) {
  const { surface: s, things } = p;
  const kinds = new Set(things.map((t) => t.kind));
  const rows = new Set((s.rows ?? []).map((r) => r.id));
  // A step pressed in the picture is picked like anything else.
  const steps = (things.find((t) => t.kind === "system")?.data as { space: string; steps: { id: string; label: string }[] } | undefined) ?? null;
  const chosen = [...p.picked].map((k) => k.replace(/#$/, "")).find((a) => partsOfAddress(a).kind === "system-step") ?? null;
  const select = useCallback(
    (id: string | null) => {
      if (id) p.onPick(addressOf(steps?.space ?? p.space, "system-step", id), steps?.steps.find((x) => x.id === id)?.label ?? id);
      else if (chosen) p.onPick(chosen, "");
    },
    [p, steps, chosen],
  );
  const drawn = () => {
    // Beside something else, a system is one thin line: enough to see where the work sits.
    if (s.shows === "system" && s.at?.[0]) return <SystemPicture at={s.at[0]} {...(s.steps ? { steps: s.steps } : {})} size={p.role === "lead" ? "part" : "line"} big={p.role === "lead"} selected={chosen} onSelect={select} />;
    if (s.shows === "model" && s.model) {
      const channel = channelOf(s.model);
      if (channel) return <Backwards {...p} channel={channel} model={s.model} />;
      if (s.model.months > 1) return <Ways {...p} model={s.model} />;
    }
    if (s.shows === "list") {
      if (s.as === "timeline") return <Timeline {...p} />;
      if (s.as === "people") return <People {...p} />;
      if (s.look?.kind === "question") return <Open {...p} />;
      if (kinds.size === 1 && kinds.has("page")) return <Pages {...p} />;
      if (kinds.size === 1 && kinds.has("copy")) return <Drafts {...p} />;
      return <Rows {...p} />;
    }
    if (s.shows === "compare") {
      if (s.as === "bets") return <Bets {...p} />;
      if (rows.has("need") && rows.has("today")) return <Routes {...p} />;
      if (rows.has("needs") && rows.has("read")) return <Tests {...p} />;
      if (rows.has("agents")) return <Costs {...p} />;
      if (s.at?.length && s.at.every((a) => partsOfAddress(a).kind === "system")) return <Where {...p} />;
      return <Sides {...p} />;
    }
    if (s.shows === "proof" && kinds.has("hypothesis")) return <Claims {...p} />;
    // As tall as the companies it's tried on.
    if (s.shows === "offer") return <Old {...p} />;
    return (
      // Words take the room they need; a surface that is drawn into needs a room of a set size.
      <div style={s.shows === "document" ? { maxHeight: p.height } : { height: p.height }} className={s.shows === "document" ? "min-h-0 overflow-y-auto" : "min-h-0 overflow-hidden"}>
        <Old {...p} />
      </div>
    );
  };
  return (
    <ErrorBoundary>
      <Suspense fallback={<Skeleton className="h-40 w-full rounded-tile" />}>{drawn()}</Suspense>
    </ErrorBoundary>
  );
}
