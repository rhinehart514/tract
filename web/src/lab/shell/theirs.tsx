// The system picture and the business screen are built beside this (lab/system, lab/business). Both
// load when first shown; until the business screen's file is there, the system stands in for it.

import { lazy, Suspense, type ComponentType } from "react";
import { addressOf } from "@protocol/client.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import type { SystemViewProps } from "../system/SystemView";

const TheirSystem = lazy(() => import("../system/SystemView").then((m) => ({ default: m.SystemView })));

export const SystemPicture = (p: SystemViewProps) => (
  <Suspense fallback={<Skeleton className="h-48 w-full rounded-tile" />}>
    <TheirSystem {...p} />
  </Suspense>
);

const business = import.meta.glob("../business/Business.tsx");
const load = business["../business/Business.tsx"];
function Plain({ space }: { space: string; inset?: boolean }) {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-4 sm:px-6">
      <SystemPicture at={addressOf(space, "system", "main")} size="full" />
    </div>
  );
}
const TheirBusiness = load ? lazy(() => load().then((m) => ({ default: (m as { Business: ComponentType<{ space: string; inset?: boolean }> }).Business }))) : Plain;

export const BusinessScreen = ({ space, inset = false }: { space: string; inset?: boolean }) => (
  <Suspense fallback={<Skeleton className="m-4 h-64 rounded-panel" />}>
    <TheirBusiness space={space} inset={inset} />
  </Suspense>
);
