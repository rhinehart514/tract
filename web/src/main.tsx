import { QueryClientProvider } from "@tanstack/react-query";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "@/components/patterns/ErrorBoundary";
import { TooltipProvider } from "@/components/ui/tooltip";
import { createQueryClient } from "@/lib/queries";
import { App } from "./App";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

const queryClient = createQueryClient();
// #/dev is the component gallery: every piece in every state, for screenshot tests. It loads on its own.
const Gallery = lazy(() => import("@/views/dev/Gallery").then((m) => ({ default: m.Gallery })));
const dev = window.location.hash.startsWith("#/dev");

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        {/* Anything that throws while drawing shows a plain line and Reload, never a white page. */}
        <ErrorBoundary message="Tract hit a problem and stopped drawing. Your work is saved; reloading usually brings it back.">
          {dev ? (
            <Suspense>
              <Gallery />
            </Suspense>
          ) : (
            <App />
          )}
        </ErrorBoundary>
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
);
