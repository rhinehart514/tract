// What's in a box: a small widget for its kind. Numbers and short words, changed where they are.

import { announces } from "@core/growth.ts";
import { X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { boxAt, LISTED, outs, ruleOf, shareOf, tends, WHENS, type Box, type Flow, type When } from "@core/flow.ts";
import { sortOf } from "@core/signals.ts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AGENTS } from "./edit";
import { Mark, ruleSays } from "./looks";

// An agent's own colour wherever it's named, so you always know which one it is.
const TAGS = ["bg-(--agent-2)", "bg-claude", "bg-(--agent-4)", "bg-(--agent-1)", "bg-(--agent-3)"];
export const tagOf = (name: string): string => {
  const i = Object.keys(AGENTS).indexOf(name);
  return TAGS[i >= 0 ? i : [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % TAGS.length] ?? "bg-primary";
};

const field = "rounded-item outline-none focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-selection";

// Words changed where they are: kept when you press Enter or leave, dropped on Escape.
export function Words({ value, shown, label, onCommit, className }: { value: string; shown?: string; label: string; onCommit: (v: string) => void; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const done = () => {
    if (draft?.trim() && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return (
    <textarea
      rows={1}
      aria-label={label}
      value={draft ?? shown ?? value}
      onFocus={() => shown !== undefined && shown !== value && setDraft(value)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          // Dropped before leaving, so leaving keeps nothing.
          setDraft(null);
        }
      }}
      className={cn("block field-sizing-content w-full resize-none bg-transparent px-1 -mx-1 leading-snug", field, className)}
    />
  );
}

// An agent's name: one line.
function Name({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      aria-label="Agent's name"
      value={draft ?? value}
      size={Math.max(3, (draft ?? value).length)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft?.trim() && draft !== value) onCommit(draft);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape") setDraft(null);
      }}
      className={cn("-mx-1 w-full min-w-8 bg-transparent px-1 text-sm font-medium", field)}
    />
  );
}

function Stepper({ value, label, min = 0, step = 1, unit, before, onChange }: { value: number; label: string; min?: number; step?: number; unit?: string; before?: string; onChange: (v: number) => void }) {
  const press = "grid size-8 shrink-0 place-items-center rounded-full bg-muted text-base outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-11";
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" aria-label={`Less ${label}`} className={press} onClick={() => onChange(Math.max(min, value - step))}>
        −
      </button>
      <label className="flex min-w-0 flex-1 items-baseline justify-center gap-1">
        <span className="sr-only">{label}</span>
        {before && <span className="text-2xl font-medium tracking-tight">{before}</span>}
        <input
          inputMode="decimal"
          value={value}
          size={Math.max(1, String(value).length)}
          onChange={(e) => {
            const n = Number(e.target.value.replace(/[^0-9.]/g, ""));
            if (Number.isFinite(n)) onChange(Math.max(min, n));
          }}
          className={cn("field-sizing-content bg-transparent text-center text-2xl font-medium tracking-tight tabular-nums", field)}
        />
        {unit && <span className="text-xs text-muted-foreground">{unit}</span>}
      </label>
      <button type="button" aria-label={`More ${label}`} className={press} onClick={() => onChange(value + step)}>
        +
      </button>
    </div>
  );
}

const pickLook = "h-8 rounded-full bg-muted px-2.5 text-xs text-foreground hover:bg-muted/70 pointer-coarse:h-11";

// `short`: what the closed pick says when its chosen words are already on the card, so nothing is said twice or cut off.
const Pick = ({ label, value, options, onChange, short }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void; short?: string }) => {
  const list = (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={cn("max-w-full min-w-0 cursor-pointer appearance-none truncate outline-none", short ? "absolute inset-0 size-full opacity-0" : cn(pickLook, "focus-visible:ring-2 focus-visible:ring-selection"))}>
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
  if (!short) return list;
  return (
    <span className={cn(pickLook, "relative inline-flex items-center self-start focus-within:ring-2 focus-within:ring-selection")}>
      <span aria-hidden="true">{short}</span>
      {list}
    </span>
  );
};

// How many of a hundred go this way: theirs to guess until real answers come.
function Share({ value, label, onChange }: { value: number; label: string; onChange: (v: number) => void }) {
  const press = "grid size-7 shrink-0 place-items-center rounded-full bg-background text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-11";
  const by = value <= 10 ? 1 : 5;
  return (
    <span className="flex shrink-0 items-center gap-1" role="group" aria-label={`${label}: ${Math.round(value)} of 100, your guess`}>
      <button type="button" aria-label={`Fewer ${label}`} className={press} onClick={() => onChange(Math.max(0, Math.round(value) - by))}>
        −
      </button>
      <span className="w-9 text-center text-sm font-medium tabular-nums">{Math.round(value)}%</span>
      <button type="button" aria-label={`More ${label}`} className={press} onClick={() => onChange(Math.min(100, Math.round(value) + (value < 10 ? 1 : 5)))}>
        +
      </button>
    </span>
  );
}
const GUESS = "Your guess, until real answers come";

export interface CardProps {
  box: Box;
  flow: Flow;
  // Sorts of signal that can be picked, and how many of this one have come in.
  sorts: string[];
  came: number;
  // While it's on: how many are here, and have got here.
  here: number;
  been: number;
  paid: number;
  // In a practice run: how many got here so far, whether it has stopped here for a yes, and how many
  // went each way once it's over.
  run: { count: number; waits: boolean; typed: string | null; took: ((to: string) => number) | null } | null;
  troubles: string[];
  // Waiting on a yes, or with an agent.
  asks: number;
  working: number;
  // The list it starts with: how many, and the first few.
  list: { total: number; names: string[] } | null;
  // Its letter, filled in for one of them.
  letter: string | null;
  onPatch: (patch: Partial<Box>, key?: string) => void;
  onRule: (to: string, rule: string) => void;
  onShare: (to: string, rate: number) => void;
  onDelete: () => void;
  onOpen: () => void;
  onYes: () => void;
}

export function Card(p: CardProps) {
  const { box: b, flow } = p;
  const after = tends(flow, b.id);
  let body: ReactNode = null;
  const quiet = "text-xs text-muted-foreground";
  const inside = "block w-full rounded-tile bg-surface px-2.5 py-2 text-left text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection";
  switch (b.kind) {
    case "signal":
      body =
        b.sort === LISTED ? (
          p.list ? (
            <button type="button" data-first onClick={p.onOpen} className={inside}>
              {p.list.names.slice(0, 3).map((n, i) => (
                <span key={i} className="block truncate">{n}</span>
              ))}
              <span className="block text-muted-foreground">See all {p.list.total.toLocaleString()}</span>
            </button>
          ) : (
            <Button size="sm" variant="secondary" data-first className="w-full pointer-coarse:min-h-11" onClick={p.onOpen}>
              Put a list on it
            </Button>
          )
        ) : (
          <>
            <Pick label="Which signal starts it" short={b.sort && b.title === sortOf(b.sort).says ? "Change" : undefined} value={b.sort ?? ""} options={[...(b.sort ? [] : ([["", "Pick a signal"]] as [string, string][])), ...[...new Set([...p.sorts, ...(b.sort ? [b.sort] : [])])].map((s): [string, string] => [s, sortOf(s).says])]} onChange={(sort) => p.onPatch({ sort, ...(b.title === (b.sort ? sortOf(b.sort).says : "") ? { title: sortOf(sort).says } : {}) })} />
            {/* One that's led to only says it happened: nothing comes in there. */}
            {b.sort && !p.run && !announces(p.flow, b) && <p className={quiet}>{p.came ? `${p.came} came in` : "None has come in yet"}</p>}
          </>
        );
      break;
    case "people":
      body = <Stepper value={b.val ?? 0} label="people a month" step={10} unit="a month" onChange={(val) => p.onPatch({ val }, `val:${b.id}`)} />;
      break;
    case "agent": {
      const words = p.run?.typed ?? p.letter;
      body = (
        <>
          <Words value={b.job ?? ""} label="Its job" onCommit={(job) => p.onPatch({ job })} className="text-xs text-muted-foreground focus-visible:text-foreground" />
          {after && <p className={quiet}>Looks after “{boxAt(flow, after)?.title}”</p>}
          {words !== null && (
            <button type="button" aria-label={`Open the words of ${b.title}`} onClick={p.onOpen} className={cn(inside, "h-24 overflow-hidden")}>
              <span className="line-clamp-5 leading-snug wrap-anywhere whitespace-pre-wrap">{words}</span>
            </button>
          )}
          <div className="flex flex-wrap gap-1.5">
            <Pick label="When it works" value={b.when ?? WHENS[0]} options={WHENS.map((w): [string, string] => [w, w.replace(/^./, (c) => c.toUpperCase())])} onChange={(when) => p.onPatch({ when: when as When })} />
            <Pick label="Who sees it first" value={b.asks === false ? "0" : "1"} options={[["1", "Asks first"], ["0", "On its own"]]} onChange={(v) => p.onPatch({ asks: v === "1" })} />
          </div>
        </>
      );
      break;
    }
    case "if": {
      const out = outs(flow, b.id);
      const guessed = out.some((l) => ruleOf(l.rule ?? "", b.title).is !== "else");
      body = (
        <>
          {out.map((l, i) => {
            const r = ruleOf(l.rule ?? "", b.title);
            const share = shareOf(flow, l);
            const to = boxAt(flow, l.b)?.title ?? l.b;
            // How often it has gone round isn't a guess about anybody.
            const sure = r.is === "else" || (r.is !== "judge" && r.fact === "tries");
            return (
              <div key={`${l.b}>${i}`} className="rounded-tile bg-surface px-2.5 py-1.5">
                <div className="flex items-center gap-1.5">
                  <Words value={l.rule ?? "otherwise"} shown={ruleSays(l.rule ?? "otherwise")} label={`Rule to ${to}`} onCommit={(rule) => p.onRule(l.b, rule)} className="min-w-0 flex-1 text-xs font-medium" />
                  {p.run?.took ? <span className="shrink-0 text-sm font-medium tabular-nums">{p.run.took(l.b)}</span> : null}
                  {!sure && <Share value={share.rate} label={l.rule ?? ""} onChange={(v) => p.onShare(l.b, v)} />}
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {r.is === "judge" ? "An agent decides " : ""}→ {to}
                </p>
              </div>
            );
          })}
          {guessed && <p className={quiet}>{GUESS}</p>}
          {!out.length && <p className={quiet}>Pull the + to where people should go.</p>}
        </>
      );
      break;
    }
    case "wait":
      body = <Stepper value={b.val ?? 0} label="days to wait" unit={b.val === 1 ? "day" : "days"} onChange={(val) => p.onPatch({ val }, `val:${b.id}`)} />;
      break;
    case "split": {
      const v = b.val ?? 50;
      body = (
        <>
          <div aria-hidden="true" className="flex h-8 overflow-hidden rounded-item text-xs font-medium">
            <span className="flex items-center bg-(--area-intelligence)/50 pl-2" style={{ width: `${100 - v}%` }}>{100 - v >= 15 && `${100 - v}%`}</span>
            <span className="flex items-center justify-end bg-(--area-experiments)/50 pr-2" style={{ width: `${v}%` }}>{v >= 15 && `${v}%`}</span>
          </div>
          <input type="range" min={0} max={100} step={5} value={v} aria-label="Share sent the second way" onChange={(e) => p.onPatch({ val: Number(e.target.value) }, `val:${b.id}`)} className="w-full accent-foreground pointer-coarse:h-11" />
        </>
      );
      break;
    }
    case "price": {
      const [on, more] = outs(flow, b.id);
      body = (
        <>
          <Stepper value={b.val ?? 0} label="dollars" before="$" step={(b.val ?? 0) >= 200 ? 25 : 5} onChange={(val) => p.onPatch({ val }, `val:${b.id}`)} />
          {on && !more && (
            <div className="rounded-tile bg-surface px-2.5 py-1.5">
              <div className="flex items-center justify-between gap-1.5 text-xs font-medium">
                Say yes
                <Share value={shareOf(flow, on).rate} label="say yes" onChange={(v) => p.onShare(on.b, v)} />
              </div>
              <p className={quiet}>{GUESS}</p>
            </div>
          )}
        </>
      );
      break;
    }
    case "money":
      body = (
        <p className="text-2xl font-medium tracking-tight tabular-nums">
          {p.run ? p.run.count : p.paid} <span className="text-xs font-normal text-muted-foreground">{p.run ? "in practice" : "paid"}</span>
        </p>
      );
      break;
    case "goal": {
      const n = p.run ? p.run.count : p.been;
      body = (
        <>
          <Stepper value={b.val ?? 0} label="goal" onChange={(val) => p.onPatch({ val }, `val:${b.id}`)} />
          <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-success" style={{ width: `${Math.min(100, (n / Math.max(1, b.val ?? 1)) * 100)}%` }} />
          </div>
          <p className={quiet}>{n} {p.run ? "in practice" : "so far"}</p>
        </>
      );
      break;
    }
    case "yes":
      body = <p className={quiet}>Nothing goes on without you.</p>;
      break;
    case "page":
    case "note":
      break;
  }
  const count = p.run ? p.run.count : p.been;
  return (
    <div className="space-y-2 p-2.5">
      <div className="flex min-h-8 cursor-grab items-center gap-2">
        <Mark box={b} flow={flow} />
        <div className="min-w-0 flex-1">
          {b.kind === "agent" ? <Name value={b.title} onCommit={(title) => p.onPatch({ title })} /> : <Words value={b.title} label="Name" onCommit={(title) => p.onPatch({ title })} className="text-sm font-medium" />}
        </div>
        {count > 0 && <span className="text-base font-medium tabular-nums group-focus-within/box:hidden group-hover/box:hidden">{count.toLocaleString()}</span>}
        <button type="button" aria-label={`Remove ${b.title}`} onClick={p.onDelete} className="hidden size-8 shrink-0 place-items-center rounded-item text-muted-foreground outline-none group-focus-within/box:grid group-hover/box:grid hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-11">
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      {body}
      {p.run?.waits && (
        // On a phone it's under the thumb, at the foot of the screen.
        <Button size="sm" data-first className="w-full max-md:hidden" onClick={p.onYes}>
          Say yes to {p.run.count.toLocaleString()}
        </Button>
      )}
      {p.troubles.map((t) => (
        <p key={t} className="text-xs text-destructive">
          {t}
        </p>
      ))}
      {!p.run && (p.here > 0 || p.asks > 0 || p.working > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {p.asks > 0 && (
            <Button size="sm" data-first className="pointer-coarse:min-h-11" onClick={p.onOpen}>
              {p.asks} waiting for your yes
            </Button>
          )}
          {(p.working > 0 || (p.here > 0 && !p.asks)) && (
            <Button size="sm" variant="secondary" data-first className="pointer-coarse:min-h-11" onClick={p.onOpen}>
              {p.working ? `${p.working} being worked on` : `${p.here} here`}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
