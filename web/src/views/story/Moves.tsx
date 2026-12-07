// A card's moves, in the right column of its window: what would change its number, in the order a
// move lives (src/core/moves.ts). Waiting on you first (Claude's change to keep or undo, the gate's
// items), then what Claude is doing now, then the moves Claude worked out, each one button, then
// what's done, folded. The ask box sits under the moves: anything asked becomes the same kind of
// thing, a request that's being done. The four general capabilities fold under "More".

import { useState } from "react";
import { ChevronRight, X } from "lucide-react";
import type { AgentRequest, Architecture, Brief } from "@core/types.ts";
import { WORK_OUT } from "@core/moves.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { Conversation } from "../AgentThread";

const live = (r: AgentRequest) => r.status === "open" || r.status === "running";

export function Moves({
  product,
  card,
  label,
  brief,
  requests,
  arch,
  runner,
  waiting,
  ask,
  more,
  onChanged,
  onError,
}: {
  product: string;
  card: string;
  label: string;
  brief: Brief | undefined;
  // This card's requests, newest first.
  requests: AgentRequest[];
  arch: Architecture;
  runner: string | null;
  waiting: React.ReactNode;
  ask: React.ReactNode;
  // The four capabilities, for anything the moves don't cover.
  more: React.ReactNode;
  onChanged: () => void;
  onError: (m: string) => void;
}) {
  const [doing, setDoing] = useState<number | null>(null);
  const [aside, setAside] = useState<number | null>(null);
  const [why, setWhy] = useState("");
  const now = requests.filter(live);
  const done = requests.filter((r) => !live(r));
  const workingOut = now.some((r) => r.instruction.startsWith(WORK_OUT));
  const moves = brief?.moves;

  const run = (p: Promise<unknown>) =>
    p.then(onChanged, (e: Error) => onError(e.message)).finally(() => {
      setDoing(null);
      setAside(null);
      setWhy("");
    });
  const workOut = () => run(api.workOutMoves(product, [card]));

  return (
    <div>
      {waiting && (
        <Stage title="Waiting on you" dot="bg-warning">
          {waiting}
        </Stage>
      )}
      {now.length > 0 && (
        <Stage title="Claude is on it" dot="bg-claude animate-pulse">
          <Conversation requests={now} arch={arch} runner={runner} onChanged={onChanged} onError={onError} />
        </Stage>
      )}
      <Stage title="Moves" aside={moves?.length ? <span className="text-[11px] text-muted-foreground">From Claude · {sinceWord(brief?.at)}</span> : null}>
        {moves?.length ? (
          <ol className="space-y-2" aria-label={`Moves for ${label}`}>
            {moves.map((m, i) => (
              <li key={`${i}:${m.text}`} className="group/move rounded-[10px] bg-muted/50 p-3">
                <p className="text-[13px] leading-snug text-foreground">{m.text}</p>
                {m.why && <p className="pt-1 text-xs leading-snug text-muted-foreground">{m.why}</p>}
                {aside === i ? (
                  <form
                    className="flex items-center gap-1.5 pt-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run(api.dropMove(product, card, i, why));
                    }}
                  >
                    <Input autoFocus value={why} onChange={(e) => setWhy(e.target.value)} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setAside(null))} placeholder="Why not? (optional)" aria-label="Why not" className="h-8 text-xs" />
                    <Button size="sm" variant="secondary" type="submit">
                      Set aside
                    </Button>
                  </form>
                ) : (
                  <div className="flex items-center gap-1.5 pt-2">
                    <Button
                      size="sm"
                      disabled={doing !== null}
                      onClick={() => {
                        setDoing(i);
                        void run(api.doMove(product, card, i));
                      }}
                    >
                      {doing === i ? "Starting…" : "Do it"}
                    </Button>
                    <Tooltip label="Set it aside">
                      <button type="button" aria-label={`Set aside: ${m.text}`} onClick={() => setAside(i)} className="ml-auto grid size-7 place-items-center rounded-item text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
                        <X className="size-3.5" />
                      </button>
                    </Tooltip>
                  </div>
                )}
              </li>
            ))}
          </ol>
        ) : workingOut ? (
          <p className="text-xs text-muted-foreground">Claude is working out what would move it.</p>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">{moves ? "Nothing left to do here for now." : "Claude hasn't worked out what would move this card yet."}</p>
            <Button size="sm" variant="secondary" onClick={workOut}>
              {moves ? "Look again" : "Work out moves"}
            </Button>
          </div>
        )}
        {ask}
      </Stage>
      <Fold title="More from Claude">{more}</Fold>
      {done.length > 0 && (
        <Fold title={`Done · ${done.length}`}>
          <Conversation requests={done} arch={arch} runner={runner} onChanged={onChanged} onError={onError} />
        </Fold>
      )}
    </div>
  );
}

const sinceWord = (at: string | undefined): string => {
  if (!at) return "";
  const days = Math.floor((Date.now() - Date.parse(at)) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
};

function Stage({ title, dot, aside, children }: { title: string; dot?: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="border-b border-border px-4 pt-3 pb-3 last:border-b-0">
      <div className="flex h-6 items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-medium text-foreground">
          {dot && <span className={`size-1.5 rounded-full ${dot}`} aria-hidden="true" />}
          {title}
        </h3>
        {aside}
      </div>
      <div className="pt-1.5">{children}</div>
    </section>
  );
}

function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="border-b border-border px-4 pt-2.5 pb-3">
      <details className="group/fold">
        <summary className="flex h-6 cursor-pointer list-none items-center gap-1.5 text-xs font-medium text-muted-foreground outline-none select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-3.5 transition-transform duration-150 group-open/fold:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
          {title}
        </summary>
        <div className="pt-2">{children}</div>
      </details>
    </section>
  );
}
