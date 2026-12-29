// Beside the workspace: what's picked, or with nothing picked the workspace itself. One column, no
// tabs: the things a person can know and do about it, made of the same pieces Now uses.

import { X } from "lucide-react";
import { useMemo, useState } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import type { Address, Can, Thing, Value } from "@protocol/types.ts";
import { valueText } from "@protocol/words.ts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/patterns/Skeleton";
import { nameOf, useLook } from "@/lib/protocol";
import { Answer } from "@/now/Answer";
import { Detail } from "@/now/Detail";
import { StateSays, Shape } from "@/now/Tone";
import { VERBS, type VerbId } from "./intent";
import { when, type Change } from "./presence";
import { pickKey, type Picked } from "./types";

export interface Working {
  at: Address;
  name: string;
  by: string;
  busy: boolean;
  says: string;
  can: Can[];
}

const H = "text-xs text-muted-foreground";
const rowButton = "pointer-coarse:min-h-11";

// What suits each kind of thing comes first; the rest is one press away.
const SUITS: Record<string, VerbId[]> = {
  item: ["explore", "compare", "execute", "verify"],
  source: ["explore", "transform", "watch", "compare"],
  idea: ["execute", "verify", "simulate", "fork"],
  goal: ["explore", "simulate", "execute", "watch"],
  work: ["verify", "execute", "fork", "transform"],
  surface: ["explore", "execute", "fork", "transform"],
  workspace: ["explore", "execute", "fork", "reuse"],
  several: ["compare", "explore", "execute", "transform"],
};
const OTHERS: VerbId[] = ["explore", "execute", "verify", "watch"];
function Verbs({ verbs, kind, onVerb }: { verbs: VerbId[]; kind: string; onVerb: (v: VerbId) => void }) {
  const [all, setAll] = useState(false);
  const first = (SUITS[kind] ?? OTHERS).filter((v) => verbs.includes(v));
  const shown = all ? [...first, ...verbs.filter((v) => !first.includes(v))] : first;
  return (
  <div role="group" aria-label="What to do with it" className="-mx-2 grid grid-cols-2 gap-x-2">
    {shown.map((v) => (
      <button key={v} type="button" onClick={() => onVerb(v)} className="flex min-h-8 items-center gap-2 rounded-item px-2 text-left text-sm text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11">
        <span className="min-w-0 flex-1 truncate">{VERBS[v].label}</span>
        <kbd aria-hidden="true" className="font-sans text-xs text-muted-foreground pointer-coarse:hidden">{VERBS[v].key.toUpperCase()}</kbd>
      </button>
    ))}
    {verbs.length > first.length && (
      <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="flex min-h-8 items-center rounded-item px-2 text-left text-sm text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11">{all ? "Fewer" : "More"}</button>
    )}
  </div>
  );
}

export function Inspector({ picks, verbs, onVerb, onDrop, onAct, onAskAbout, workspace, history, working, onGoal, onUndo, onRun, onClose }: {
  picks: Picked[];
  verbs: VerbId[];
  onVerb: (v: VerbId) => void;
  onDrop: (key: string) => void;
  onAct: (on: Address, can: Can) => void;
  onAskAbout: () => void;
  workspace: { name: string; goal: string; things: ReadonlyMap<Address, Thing> };
  history: Change[];
  working: Working[];
  onGoal: (goal: string) => void;
  onUndo: (n: number) => void;
  onRun: (at: Address, can: Can) => void;
  onClose: () => void;
}) {
  const [one] = picks;
  const [past, setPast] = useState(false);
  return (
    <aside aria-label="Inspector" className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex h-12 shrink-0 items-center gap-2 pr-2 pl-5 pointer-coarse:h-14">
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{picks.length > 1 ? `${picks.length} picked` : (one?.name ?? workspace.name)}</h2>
        <Button variant="ghost" size="icon" className="size-8 pointer-coarse:size-11" aria-label="Close the inspector" onClick={onClose}><X /></Button>
      </div>
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 pt-1 pb-10">
        {picks.length > 1 ? (
          <Several picks={picks} things={workspace.things} verbs={verbs} onVerb={onVerb} onDrop={onDrop} />
        ) : one ? (
          <One key={pickKey(one)} pick={one} things={workspace.things} verbs={verbs} onVerb={onVerb} onAct={onAct} onAskAbout={onAskAbout} />
        ) : (
          <>
            <Goal key={workspace.goal} goal={workspace.goal} onSave={onGoal} />
            <Verbs verbs={verbs} kind="workspace" onVerb={onVerb} />
            {working.length > 0 && (
              <section aria-label="At work" className="space-y-1">
                <h3 className={H}>At work</h3>
                <ul>
                  {working.map((w) => (
                    <li key={w.at} className="flex items-start gap-2 py-1.5">
                      <Shape tone="wait" className="mt-1" />
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-3 text-sm wrap-anywhere text-foreground">{w.name}</p>
                        <p className="line-clamp-2 text-xs wrap-anywhere text-muted-foreground">{[w.by, w.says].filter(Boolean).join(" · ")}</p>
                        <div className="-ml-3 flex">
                      {w.can.map((c) => (
                        <Button key={c.act} size="sm" variant="ghost" className={rowButton} aria-label={`${c.label}: ${w.name}`} onClick={() => onRun(w.at, c)}>{c.act === "stop" ? "Stop" : c.label}</Button>
                      ))}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {history.length > 0 && (
              <section aria-label="History" className="space-y-1">
                <h3 className={H}>History</h3>
                <ul>
                  {(past ? history : history.slice(0, 3)).map((h) => (
                    <li key={h.n} className="group/h flex items-start gap-2 border-b border-border py-2 last:border-0">
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm wrap-anywhere ${h.undone ? "text-muted-foreground line-through" : "text-foreground"}`}>{h.says}</p>
                        <p className="text-xs text-muted-foreground">{h.by.name} · {ago(h.at)}</p>
                      </div>
                      {!h.undone && h.says !== "Made it." && (
                        <Button size="sm" variant="ghost" className={`${rowButton} -mr-3.5`} aria-label={`Undo: ${h.says}`} onClick={() => onUndo(h.n)}>Undo</Button>
                      )}
                    </li>
                  ))}
                </ul>
                {history.length > 3 && <Button size="sm" variant="ghost" className={`${rowButton} -ml-3.5`} aria-expanded={past} onClick={() => setPast(!past)}>{past ? "Only the last few" : `${history.length - 3} before that`}</Button>}
              </section>
            )}
          </>
        )}
      </div>
    </aside>
  );
}

const ago = (at: string): string => {
  const min = Math.floor((Date.now() - when(at)) / 60_000);
  if (!Number.isFinite(min) || min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h ago`;
  return new Date(when(at)).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

function Goal({ goal, onSave }: { goal: string; onSave: (g: string) => void }) {
  const [text, setText] = useState(goal);
  return (
    <textarea
      aria-label="What this is for"
      placeholder="What's this for?"
      rows={1}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text.trim() !== goal && onSave(text.trim().slice(0, 1000))}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          e.stopPropagation();
          setText(goal);
          e.currentTarget.blur();
        }
      }}
      className="field-sizing-content w-full resize-none rounded-item bg-transparent py-1 text-sm text-foreground outline-none placeholder:text-muted-foreground hover:bg-surface focus-visible:bg-surface focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11"
    />
  );
}

// What only whichever agent holds a run says of it.
const AGENTS = ["take-work", "step", "hand-in"];

function One({ pick, things, verbs, onVerb, onAct, onAskAbout }: { pick: Picked; things: ReadonlyMap<Address, Thing>; verbs: VerbId[]; onVerb: (v: VerbId) => void; onAct: (on: Address, can: Can) => void; onAskAbout: () => void }) {
  const query = useMemo(() => ({ at: pick.at }), [pick.at]);
  const { seen, error, retry } = useLook(query);
  const t = seen?.thing;
  // Where it sits is already on screen, and what it shows goes by name, not by the end of its address.
  const links = (t?.links ?? []).filter((l) => l.as !== "in").map((l) => ({ ...l, name: things.get(l.to)?.name ?? l.name }));
  const backs = seen?.groups.find((g) => g.kind === "evidence")?.things ?? [];
  return (
    <>
      {pick.part && <p className={H}>In {t?.name ?? nameOf(pick.at)}</p>}
      {!t && error ? (
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>{error.message}</p>
          <Button size="sm" variant="secondary" className={rowButton} onClick={retry}>Try again</Button>
        </div>
      ) : !t ? (
        <Skeleton className="h-24" />
      ) : pick.part ? null : (
        <>
          <div className="space-y-1">
            {t.says !== t.name && <p className="text-sm wrap-anywhere text-foreground">{t.says}</p>}
            {t.state && <p className="text-xs text-muted-foreground"><StateSays state={t.state} says="" name="" /></p>}
          </div>
          {t.waits && <Answer thing={t} onSettled={() => undefined} />}
        </>
      )}
      <Verbs verbs={verbs} kind={partsOfAddress(pick.at).kind} onVerb={onVerb} />
      {t && !pick.part && <Detail thing={{ ...t, links, can: (t.can ?? []).filter((c) => c.act !== "direct" && !AGENTS.includes(c.act) && !(verbs as string[]).includes(c.act)) }} onAsk={onAskAbout} onAct={(c) => onAct(pick.at, c)} />}
      {backs.length > 0 && (
        <section aria-label="What backs it" className="space-y-1">
          <h3 className={H}>What backs it</h3>
          <ul>
            {backs.map((e) => (
              <li key={e.at} className="flex gap-2 py-1">
                <Shape tone={e.state?.tone ?? "quiet"} className="mt-1" />
                <span className="min-w-0 text-sm wrap-anywhere text-foreground">{e.name}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

// What they all say the same, and what to do with them together.
const inCommon = (things: Thing[]): Value[] => {
  const [first, ...rest] = things;
  return (first?.values ?? []).filter((v) => v.value !== null && rest.length > 0 && rest.every((t) => t.values?.some((x) => x.id === v.id && x.value === v.value)));
};
function Several({ picks, things, verbs, onVerb, onDrop }: { picks: Picked[]; things: ReadonlyMap<Address, Thing>; verbs: VerbId[]; onVerb: (v: VerbId) => void; onDrop: (key: string) => void }) {
  const known = picks.flatMap((p) => (p.part ? [] : ((t) => (t ? [t] : []))(things.get(p.at))));
  const same = known.length === picks.length ? inCommon(known) : [];
  return (
    <>
      <ul aria-label="Picked">
        {picks.map((p) => (
          <li key={pickKey(p)} className="flex items-center gap-2 border-b border-border py-1.5 last:border-0">
            <span className="min-w-0 flex-1 truncate text-sm text-foreground">{p.name}</span>
            <Button size="icon" variant="ghost" className="size-7 pointer-coarse:size-11" aria-label={`Leave out ${p.name}`} onClick={() => onDrop(pickKey(p))}><X /></Button>
          </li>
        ))}
      </ul>
      {same.length > 0 && (
        <section aria-label="In common" className="space-y-1">
          <h3 className={H}>In common</h3>
          <ul className="text-sm text-foreground tabular-nums">
            {same.map((v) => <li key={v.id}>{v.label}: {valueText(v)}</li>)}
          </ul>
        </section>
      )}
      <Verbs verbs={verbs} kind="several" onVerb={onVerb} />
    </>
  );
}
