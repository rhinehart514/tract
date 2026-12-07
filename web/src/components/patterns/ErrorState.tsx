import { Button } from "@/components/ui/button";

// Something failed: what, in plain words, one way to try again, and the raw reason folded away
// for whoever needs it (a query, the store, an SDK's own words).
export function ErrorState({ message, onRetry, detail = "", retry = "Try again" }: { message: string; onRetry: () => void; detail?: string; retry?: string }) {
  return (
    <div role="alert" className="flex h-full min-h-40 flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="max-w-[65ch] text-sm text-destructive">{message}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {retry}
      </Button>
      {detail && (
        <details className="w-full max-w-xl text-left">
          <summary className="mx-auto w-fit cursor-pointer rounded-item px-2 py-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">Details</summary>
          <pre className="mt-2 max-h-48 overflow-auto rounded-tile bg-surface p-3 font-mono text-[11px] whitespace-pre-wrap text-muted-foreground ring-1 ring-border">{detail}</pre>
        </details>
      )}
    </div>
  );
}
