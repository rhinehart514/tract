// What the captain finished and brought: what it is, why now, and the one yes it needs. Yes does it, no and
// "do it differently" ask for a reason in the same place, because the reason is what it picks the next one by.
// Opened, it's the change itself or the words, with what the tests said, before anybody answers.

import { Compass } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sayMine } from "@/lib/protocol";
import { receiptWords } from "@/lab/shell/data";
import { cn } from "@/lib/utils";
import type { Brought } from "./captain";

const TALL = "pointer-coarse:min-h-11";
type Said = { says: string; bad: boolean };
export type Settle = (run: () => Promise<Said>) => void;
const answer = (space: string, act: string, input: Record<string, unknown>) => () => sayMine({ space, act, on: space, input }).then((r) => receiptWords(r));
const YES: Record<string, string> = { code: "Yes, put it in", draft: "Yes, I’ll send it", "find-out": "Yes, go on", "": "Yes" };
// What a yes does, said before it's pressed.
const THEN: Record<string, string> = { code: "Yes puts it in your copy of the code on this computer. Nothing is pushed or put live.", draft: "Yes makes the words yours to send. Nothing is sent.", "find-out": "Yes has the captain go on from this.", "": "Yes has the captain go on from this." };

export function BroughtCard({ space, move: m, waiting, settle, onLook, onLater }: { space: string; move: Brought; waiting: number; settle: Settle; onLook: () => void; onLater: () => void }) {
  return (
    <div className="md:flex md:items-end md:gap-6">
      <div className="min-w-0 flex-1">
        <p className="flex min-h-6 min-w-0 items-center gap-2 text-sm"><Compass aria-hidden="true" className="size-4 shrink-0" /><span className="min-w-0 truncate font-medium">{m.title}</span><span className="shrink-0 text-muted-foreground max-md:hidden">{m.look ? "Finished" : "Needs your yes"}{waiting > 1 && `, and ${waiting - 1} more after it`}</span></p>
        <p className="mt-0.5 text-base text-pretty wrap-anywhere">{m.says}</p>
        <p className="mt-0.5 text-sm text-pretty wrap-anywhere text-muted-foreground">{m.changed && `You said no to something like this. Since then: ${m.changed} `}{m.whyNow}</p>
        {m.asks && <p className="mt-1 text-sm font-medium text-pretty wrap-anywhere">{m.asks}</p>}
      </div>
      <Answers space={space} move={m} settle={settle} onLook={onLook} onLater={onLater} />
    </div>
  );
}

function Answers({ space, move: m, settle, onLook, onLater }: { space: string; move: Brought; settle: Settle; onLook?: () => void; onLater?: () => void }) {
  const [why, setWhy] = useState<"no" | "different" | null>(null);
  const [text, setText] = useState("");
  const send = () => {
    if (why === "different" && text.trim().length < 3) return;
    settle(answer(space, why === "no" ? "move-no" : "move-different", { move: m.id, why: text.trim() }));
  };
  if (why)
    return (
      <form className={cn("mt-2.5 flex flex-wrap items-center gap-1.5", onLook && "md:mt-0 md:w-80 md:justify-end")} onSubmit={(e) => (e.preventDefault(), send())}>
        <Input autoFocus className="w-full" aria-label={why === "no" ? "Why not" : "What should be different"} placeholder={why === "no" ? "Why not? It picks better next time" : "What should be different?"} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setWhy(null))} />
        <Button size="sm" type="submit" aria-disabled={why === "different" && text.trim().length < 3} className={cn(TALL, "aria-disabled:opacity-50")}>{why === "no" ? "Drop it" : "Do it this way"}</Button>
        <Button size="sm" variant="ghost" type="button" className={TALL} onClick={() => setWhy(null)}>Back</Button>
      </form>
    );
  return (
    <div className={cn("mt-2.5 flex shrink-0 flex-wrap items-center gap-1.5", onLook && "md:mt-0 md:max-w-[28rem] md:justify-end")}>
      <Button size="sm" data-answer="yes" className={TALL} onClick={() => settle(answer(space, "move-yes", { move: m.id }))}>{YES[m.kind] ?? "Yes"}</Button>
      {onLook && m.look && <Button size="sm" variant="secondary" className={TALL} onClick={onLook}>{m.look.is === "code" ? "See the change" : "Read it"}</Button>}
      <Button size="sm" variant="secondary" className={TALL} onClick={() => setWhy("different")}>Do it differently</Button>
      <Button size="sm" variant="ghost" data-answer="no" className={TALL} onClick={() => setWhy("no")}>No</Button>
      {onLater && <Button size="sm" variant="ghost" data-answer="later" className={TALL} onClick={onLater}>Later</Button>}
      <span className={cn("basis-full text-xs text-pretty text-muted-foreground", onLook && "md:text-right")}>{THEN[m.kind] ?? THEN[""]}</span>
    </div>
  );
}

// A change by file, as git shows it.
const filesIn = (diff: string): { name: string; lines: string[] }[] =>
  diff.split(/^(?=diff --git )/m).filter((x) => x.trim()).map((x) => {
    const lines = x.split("\n");
    const at = lines.findIndex((l) => l.startsWith("@@"));
    return { name: / b\/(.*)$/.exec(lines[0] ?? "")?.[1] ?? "", lines: at < 0 ? [] : lines.slice(at) };
  });
export function BroughtWhole({ space, move: m, settle }: { space: string; move: Brought; settle: Settle }) {
  const files = m.look?.is === "code" ? filesIn(m.look.text) : [];
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 md:p-5">
      <div className="space-y-1.5">
        <p className="text-base text-pretty">{m.says}</p>
        <p className="text-sm text-pretty text-muted-foreground">{m.whyNow}</p>
        {m.sources.length > 0 && <p className="text-xs wrap-anywhere text-muted-foreground">Because of {m.sources.join(", ")}</p>}
        {m.look?.facts && <p className="text-sm wrap-anywhere">{m.look.facts}</p>}
      </div>
      <div className="space-y-1 border-y border-border py-3">{m.asks && <p className="text-sm font-medium">{m.asks}</p>}<Answers space={space} move={m} settle={settle} /></div>
      {m.look?.is === "words" && <div className="text-sm whitespace-pre-wrap wrap-anywhere">{m.look.text}</div>}
      {files.map((f, i) => (
        <details key={f.name} open={i < 4} className="overflow-hidden rounded-tile ring-1 ring-border">
          <summary className="cursor-pointer px-3 py-2 font-mono text-xs wrap-anywhere outline-none focus-visible:ring-2 focus-visible:ring-selection">{f.name}</summary>
          <pre tabIndex={0} aria-label={`What changed in ${f.name}`} className="overflow-x-auto border-t border-border py-2 text-xs leading-5 outline-none">{f.lines.map((l, n) => <span key={n} className={cn("block px-3", l.startsWith("+") ? "bg-success/15" : l.startsWith("-") ? "bg-destructive/10" : l.startsWith("@@") && "text-muted-foreground")}>{l || " "}</span>)}</pre>
        </details>
      ))}
    </div>
  );
}
