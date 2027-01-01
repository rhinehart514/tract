// Every kind of surface, by what it shows. A new kind is a line here and one in SHOWS (src/core/workspace.ts).
// Each loads when a workspace first has one.

import { lazy } from "react";
import type { Shows } from "@core/workspace.ts";
import type { SurfaceView } from "../types";

export const VIEWS: Record<Shows, SurfaceView> = {
  canvas: lazy(() => import("./Canvas").then((m) => ({ default: m.Canvas }))),
  document: lazy(() => import("./Document").then((m) => ({ default: m.Document }))),
  list: lazy(() => import("./List").then((m) => ({ default: m.List }))),
  compare: lazy(() => import("./Compare").then((m) => ({ default: m.Compare }))),
  model: lazy(() => import("./Model").then((m) => ({ default: m.Model }))),
  offer: lazy(() => import("./Offer").then((m) => ({ default: m.Offer }))),
  preview: lazy(() => import("./Preview").then((m) => ({ default: m.Preview }))),
  run: lazy(() => import("./Run").then((m) => ({ default: m.Run }))),
  proof: lazy(() => import("./Proof").then((m) => ({ default: m.Proof }))),
  loop: lazy(() => import("./Loop").then((m) => ({ default: m.Loop }))),
  made: lazy(() => import("./Made").then((m) => ({ default: m.Made }))),
  // Until it has its own drawing, a system reads as the list of what it's of.
  system: lazy(() => import("./List").then((m) => ({ default: m.List }))),
};
