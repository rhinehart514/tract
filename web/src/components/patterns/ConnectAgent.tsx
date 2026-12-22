// No agent can pick up what you asked: the one thing to say to one, the same words everywhere
// (the empty board's draft, a turn in the Claude tab, the card's conversation). It's Tract talking,
// not Claude: nothing is working on it yet. Cancel takes the ask back.

import { CopyLine } from "@/components/patterns/CopyLine";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// What to say to an agent that has the tract MCP, so it picks up whatever waits for one.
export const ANSWER_ASKS = "Answer my open Tract requests";

// `about` names the card the ask is about, so the person knows where its results will show; `people`
// when it's an ask for people, who also show on their branch's row.
export function ConnectAgent({ onCancel, cancelling = false, className, about, people = false }: { onCancel?: () => void; cancelling?: boolean; className?: string; about?: string; people?: boolean }) {
  return (
    <div role="status" aria-live="polite" className={cn("space-y-2", className)}>
      <p className="text-xs text-muted-foreground">No agent is connected, so this waits here. In Claude Code (or any agent with the tract MCP), inside this repo, say:</p>
      <CopyLine text={ANSWER_ASKS} label="What to say to your agent" />
      {about && <p className="text-xs text-muted-foreground">{people ? `The people it finds show on the card “${about}” on the board, and under Find people in this branch's row on Branches.` : `When an agent picks it up, what it finds shows on “${about}”.`}</p>}
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Not set up? <code className="font-mono">tract connect</code> says what to paste.
        </p>
        {onCancel && (
          <Button size="sm" variant="ghost" className="-mr-2 h-7" disabled={cancelling} onClick={onCancel}>
            {cancelling ? "Cancelling…" : "Cancel"}
          </Button>
        )}
      </div>
    </div>
  );
}
