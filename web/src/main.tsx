import { hashKey, QueryClientProvider } from "@tanstack/react-query";
import { addressOf } from "@protocol/client.ts";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "@/components/patterns/ErrorBoundary";
import { TooltipProvider } from "@/components/ui/tooltip";
import { keep, restore } from "@/lib/kept";
import { begin, early } from "@/lib/protocol";
import { createQueryClient, keys } from "@/lib/queries";
import { placeIn } from "@/now/where";
import { pictureQuery } from "@/whole/usePicture";
import { App } from "./App";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

const queryClient = createQueryClient();
const place = placeIn(window.location.hash);
if (place.level === "business" && place.space) early(place.whole ? { at: addressOf(place.space), kind: "flow", limit: 50 } : pictureQuery(place.space));
else if (place.level === "portfolio") early({ kind: "flow", limit: 200 });
// What was here last time is on screen first, and brought up to date behind it.
const kept = await restore();
begin(kept);
const state = kept.get("state");
if (state) queryClient.setQueryData(keys.state, state.v, { updatedAt: state.at });
queryClient.getQueryCache().subscribe((e) => {
  if (e.type === "updated" && e.action.type === "success" && !e.action.manual && e.query.queryHash === hashKey(keys.state)) keep("state", e.query.state.data);
});
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        {/* Anything that throws while drawing shows a plain line and Reload, never a white page. */}
        <ErrorBoundary message="Tract hit a problem and stopped drawing. Your work is saved; reloading usually brings it back.">
          <App />
        </ErrorBoundary>
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
);
