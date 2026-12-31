// The instrument, for anywhere that shows a business (docs/specs/business-lab.md): the whole of it,
// the part beside some work, or one thin line in a stack. It reads the system over the protocol.

import { partsOfAddress } from "@protocol/client.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Channel } from "./Channel.tsx";
import { Line } from "./Line.tsx";
import { useSystem } from "./useSystem.ts";

export interface SystemViewProps {
  // A business, its system, or one of its steps: "rodentradar", "rodentradar/system/main".
  at: string;
  // Only these steps, by id.
  steps?: string[] | undefined;
  size: "full" | "part" | "line";
  // A step's id, or its address.
  selected?: string | null | undefined;
  // The step's id, or null when it's put away.
  onSelect?: ((step: string | null) => void) | undefined;
  // A week from the past to show in place of now: its first day.
  week?: string | null | undefined;
  onAim?: (() => void) | undefined;
  // A part that leads its page, drawn taller.
  big?: boolean | undefined;
}

const stepId = (s: string | null | undefined) => (s?.includes("/") ? partsOfAddress(s).id : (s ?? null));

export function SystemView(p: SystemViewProps) {
  const { data, error, retry } = useSystem(p.at);
  if (error) return <ErrorState message={`Can't read how it works: ${error.message}`} onRetry={retry} />;
  if (!data) return <Skeleton className={p.size === "line" ? "h-10 w-full" : p.size === "part" ? "h-48 w-full rounded-panel" : "h-96 w-full rounded-panel"} />;
  if (p.size === "line") return <Line data={data} selected={stepId(p.selected)} onSelect={p.onSelect} />;
  return <Channel data={data} steps={p.steps} size={p.size} selected={stepId(p.selected)} onSelect={p.onSelect} week={p.week} onAim={p.onAim} big={p.big} />;
}
