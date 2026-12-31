// The questions still open, each with what it takes to answer and the one press that starts that.

import { useState } from "react";
import type { Thing } from "@protocol/types.ts";
import { sayMine } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { askInput, note } from "../../lab/shell/ctx";
import { receiptWords } from "../../lab/shell/data";
import { dataIn, SMALL, type DrawProps } from "./draw";

interface Q { asks: string; from: "here" | "research" | "model" | "people" | "code" | "connect"; why: string }

const WHO: Record<Q["from"], string> = { here: "Answered above", research: "An agent can look", model: "You can say a number", people: "Only people can answer", code: "An agent can build it", connect: "Needs something connected" };

export function Open({ things, space, at }: DrawProps) {
  const [done, setDone] = useState<Record<string, string>>({});
  const open = things.flatMap((t) => {
    const q = dataIn<Q>(t);
    return q && q.from !== "here" ? [{ t, q }] : [];
  });
  const answered = things.length - open.length;
  const start = (t: Thing, q: Q) => {
    void sayMine({ space, act: "work", on: space, input: { ask: `${q.asks} ${q.why} This came up at ${at}.` } }).then(
      (r) => setDone((d) => ({ ...d, [t.at]: receiptWords(r).says })),
      (e: Error) => note(e.message, true),
    );
  };
  if (!things.length) return <p className="text-sm text-muted-foreground">No question is open here.</p>;
  if (!open.length) return <p className="text-sm text-muted-foreground">Everything it raises is answered above.</p>;
  return (
    <div>
      <ul>
        {open.map(({ t, q }) => (
          <li key={t.at} className="grid gap-x-5 gap-y-1 border-t border-border py-3 first:border-t-0 sm:grid-cols-[1fr_auto]">
            <div>
              <p className="text-base leading-snug">{q.asks}</p>
              <p className="text-sm text-muted-foreground">{q.why}</p>
            </div>
            <div className="flex items-center gap-3 sm:justify-end">
              <span className="text-sm text-muted-foreground">{WHO[q.from]}</span>
              {done[t.at] ? <span role="status" className="max-w-48 text-sm">{done[t.at]}</span> : (
                <>
                  {(q.from === "research" || q.from === "code" || q.from === "connect") && <button type="button" className={SMALL} onClick={() => start(t, q)}>{q.from === "research" ? "Have one look" : q.from === "code" ? "Build it" : "Set it up"}</button>}
                  {q.from === "model" && <button type="button" className={SMALL} onClick={() => askInput()}>Say it</button>}
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {answered > 0 && <p className={cn("mt-1 text-xs text-muted-foreground")}>{answered} more {answered === 1 ? "is" : "are"} answered above.</p>}
    </div>
  );
}
