import { QueryClientProvider } from "@tanstack/react-query";
import { addressOf } from "@protocol/client.ts";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "@/components/patterns/ErrorBoundary";
import { TooltipProvider } from "@/components/ui/tooltip";
import { early } from "@/lib/protocol";
import { createQueryClient } from "@/lib/queries";
import { placeIn } from "@/now/where";
import { App } from "./App";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

const queryClient = createQueryClient();
const place = placeIn(window.location.hash);
if (place.level === "portfolio") early({ kind: "system", limit: 200 });
else if (place.level === "business" && place.space) early({ at: addressOf(place.space), kind: "flow", limit: 50 });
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
