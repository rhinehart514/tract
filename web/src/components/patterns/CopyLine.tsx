// One thing to type somewhere else (a slash command, a terminal command, a line to say to an agent),
// in mono because it's typed exactly, with Copy beside it. Copy says "Copied" for a moment.

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export function CopyLine({ text, label, className }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(t);
  }, [copied]);
  return (
    <div className={cn("flex min-w-0 items-center gap-1 rounded-tile bg-surface py-1 pr-1 pl-3 ring-1 ring-border", className)}>
      <code className="min-w-0 flex-1 text-left font-mono text-xs break-words text-foreground" aria-label={label}>
        {text}
      </code>
      <button
        type="button"
        onClick={() =>
          void navigator.clipboard.writeText(text).then(
            () => setCopied(true),
            () => setCopied(false),
          )
        }
        aria-label={copied ? "Copied" : `Copy ${label ?? text}`}
        className="flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection"
      >
        {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
