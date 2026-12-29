// What's in a box: a small widget for its kind. Numbers and short words, changed where they are.

import { announces } from "@core/growth.ts";
import { X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ruleOf, shareOf, tends, WHENS, outs, boxAt, type Box, type BoxKind, type Flow, type When } from "@core/flow.ts";
import { sortOf } from "@core/signals.ts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AGENTS } from "./edit";

// What a box is called, and its dot: one of the area pastels, never a fill.
export const KINDS: Record<BoxKind, { says: string; dot: string }> = {
  signal: { says: "Happens", dot: "bg-(--area-experiments)" },
  people: { says: "People", dot: "bg-(--area-intelligence)" },
  if: { says: "If", dot: "bg-(--area-revenue)" },
  agent: { says: "Agent", dot: "bg-(--area-operations)" },
  wait: { says: "Wait", dot: "bg-(--area-portfolio)" },
  yes: { says: "Your yes", dot: "bg-(--area-customer)" },
  page: { says: "Page", dot: "bg-(--area-distribution)" },
  split: { says: "Test", dot: "bg-(--area-creative)" },
  price: { says: "Price", dot: "bg-(--area-strategy)" },
  money: { says: "Money", dot: "bg-(--area-revenue)" },
  goal: { says: "Goal", dot: "bg-(--area-creative)" },
  note: { says: "Note", dot: "bg-(--area-portfolio)" },
};
const TAGS = ["bg-(--agent-2)", "bg-claude", "bg-(--agent-4)", "bg-(--agent-1)", "bg-(--agent-3)"];
export const tagOf = (name: string): string => {
  const i = Object.keys(AGENTS).indexOf(name);
  return TAGS[i >= 0 ? i : [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % TAGS.length] ?? "bg-primary";
};

const field = "rounded-item outline-none focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-selection";

// Words changed where they are: kept when you press Enter or leave, dropped on Escape.
export function Words({ value, label, onCommit, className }: { value: string; label: string; onCommit: (v: string) => void; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const done = () => {
    if (draft?.trim() && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return (
    <textarea
      rows={1}
      aria-label={label}
      value={draft ?? value}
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

// An agent's name on its tag: one line, as wide as the name.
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
      className={cn("field-sizing-content max-w-36 min-w-8 bg-transparent px-1 text-primary-foreground focus-visible:text-foreground", field)}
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
  // While trying it: how many of the made-up people are here and got here.
  tried: { here: number; reached: number; took: (to: string) => number } | null;
  troubles: string[];
  // Waiting on a yes, or with an agent.
  asks: number;
  working: number;
  onPatch: (patch: Partial<Box>, key?: string) => void;
  onRule: (to: string, rule: string) => void;
  onDelete: () => void;
  onOpen: () => void;
}

export function Card(p: CardProps) {
  const { box: b, flow } = p;
  const kind = KINDS[b.kind];
  const after = tends(flow, b.id);
  let body: ReactNode = null;
  const title = <Words value={b.title} label="Name" onCommit={(title) => p.onPatch({ title })} className="text-sm font-medium" />;
  const quiet = "text-xs text-muted-foreground";
  switch (b.kind) {
    case "signal":
      body = (
        <>
          {title}
          <Pick label="Which signal starts it" short={b.sort && b.title === sortOf(b.sort).says ? "Change" : undefined} value={b.sort ?? ""} options={[...(b.sort ? [] : ([["", "Pick a signal"]] as [string, string][])), ...[...new Set([...p.sorts, ...(b.sort ? [b.sort] : [])])].map((s): [string, string] => [s, sortOf(s).says])]} onChange={(sort) => p.onPatch({ sort, ...(b.title === (b.sort ? sortOf(b.sort).says : "") ? { title: sortOf(sort).says } : {}) })} />
          {/* One that's led to only says it happened: nothing comes in there. */}
          {b.sort && !p.tried && !announces(p.flow, b) && <p className={quiet}>{p.came ? `${p.came} came in` : "None has come in yet"}</p>}
        </>
      );
      break;
    case "people":
      body = (
        <>
          {title}
          <Stepper value={b.val ?? 0} label="people a month" step={10} unit="a month" onChange={(val) => p.onPatch({ val }, `val:${b.id}`)} />
        </>
      );
      break;
    case "agent":
      body = (
        <>
          <Words value={b.job ?? ""} label="Its job" onCommit={(job) => p.onPatch({ job })} className="text-sm font-medium" />
          {after && <p className={quiet}>Looks after “{boxAt(flow, after)?.title}”</p>}
          <div className="flex flex-wrap gap-1.5">
            <Pick label="When it works" value={b.when ?? WHENS[0]} options={WHENS.map((w): [string, string] => [w, w.replace(/^./, (c) => c.toUpperCase())])} onChange={(when) => p.onPatch({ when: when as When })} />
            <Pick label="Who sees it first" value={b.asks === false ? "0" : "1"} options={[["1", "Asks first"], ["0", "On its own"]]} onChange={(v) => p.onPatch({ asks: v === "1" })} />
          </div>
        </>
      );
      break;
    case "if": {
      const out = outs(flow, b.id);
      body = (
        <>
          {title}
          {out.map((l, i) => {
            const r = ruleOf(l.rule ?? "", b.title);
            const share = shareOf(flow, l);
            const to = boxAt(flow, l.b)?.title ?? l.b;
            return (
              <div key={`${l.b}>${i}`} className="rounded-tile bg-surface px-2.5 py-1.5">
                <div className="flex items-baseline gap-2">
                  <Words value={l.rule ?? "otherwise"} label={`Rule to ${to}`} onCommit={(rule) => p.onRule(l.b, rule)} className="min-w-0 flex-1 text-xs font-medium" />
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{p.tried ? p.tried.took(l.b) : `${share.guess ? "~" : ""}${Math.round(share.rate)}%`}</span>
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {r.is === "judge" ? "An agent decides" : r.is === "else" ? "Everyone else" : "Exact"} → {to}
                </p>
              </div>
            );
          })}
          {!out.length && <p className={quiet}>Pull the + to where people should go.</p>}
        </>
      );
      break;
    }
    case "wait":
      body = (
        <>
          {title}
          <Stepper value={b.val ?? 0} label="days to wait" unit={b.val === 1 ? "day" : "days"} onChange={(val) => p.onPatch({ val }, `val:${b.id}`)} />
        </>
      );
      break;
    case "split": {
      const v = b.val ?? 50;
      body = (
        <>
          {title}
          <div aria-hidden="true" className="flex h-8 overflow-hidden rounded-item text-xs font-medium">
            <span className="flex items-center bg-(--area-intelligence)/50 pl-2" style={{ width: `${100 - v}%` }}>{100 - v >= 15 && `${100 - v}%`}</span>
            <span className="flex items-center justify-end bg-(--area-experiments)/50 pr-2" style={{ width: `${v}%` }}>{v >= 15 && `${v}%`}</span>
          </div>
          <input type="range" min={0} max={100} step={5} value={v} aria-label="Share sent the second way" onChange={(e) => p.onPatch({ val: Number(e.target.value) }, `val:${b.id}`)} className="w-full accent-foreground pointer-coarse:h-11" />
        </>
      );
      break;
    }
    case "price":
      body = (
        <>
          {title}
          <Stepper value={b.val ?? 0} label="dollars" before="$" step={5} onChange={(val) => p.onPatch({ val }, `val:${b.id}`)} />
        </>
      );
      break;
    case "money":
      body = (
        <>
          {title}
          <p className="text-2xl font-medium tracking-tight tabular-nums">
            {p.tried ? p.tried.reached : p.paid} <span className="text-xs font-normal text-muted-foreground">{p.tried ? "made-up buyers" : "paid"}</span>
          </p>
        </>
      );
      break;
    case "goal":
      body = (
        <>
          {title}
          <Stepper value={b.val ?? 0} label="goal" onChange={(val) => p.onPatch({ val }, `val:${b.id}`)} />
          <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-success" style={{ width: `${Math.min(100, ((p.tried ? p.tried.reached : p.been) / Math.max(1, b.val ?? 1)) * 100)}%` }} />
          </div>
          <p className={quiet}>{p.tried ? p.tried.reached : p.been} so far</p>
        </>
      );
      break;
    case "page":
    case "yes":
    case "note":
      body = title;
      break;
  }
  return (
    <>
      <div className="flex h-10 cursor-grab items-center gap-2 pr-1.5 pl-3.5">
        {b.kind === "agent" ? (
          <span className={cn("-ml-3.5 flex h-7 min-w-0 items-center self-start rounded-tl-none rounded-tr-tile rounded-br-tile rounded-bl-tile px-2.5 text-xs font-medium text-primary-foreground", tagOf(b.title))}>
            <Name value={b.title} onCommit={(title) => p.onPatch({ title })} />
          </span>
        ) : (
          <>
            <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", kind.dot)} />
          </>
        )}
        <span className={cn("min-w-0 flex-1 truncate text-xs text-muted-foreground", b.kind === "agent" && "sr-only")}>{kind.says}</span>
        {b.kind === "agent" && <span className="flex-1" />}
        <button type="button" aria-label={`Remove ${b.title}`} onClick={p.onDelete} className="invisible grid size-8 place-items-center rounded-item text-muted-foreground outline-none group-focus-within/box:visible group-hover/box:visible hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-11">
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="space-y-2 px-3.5 pb-3.5">
        {body}
        {p.troubles.map((t) => (
          <p key={t} className="rounded-item text-xs text-destructive">
            {t}
          </p>
        ))}
        {p.tried && p.tried.reached > 0 && b.kind !== "goal" && b.kind !== "money" && (
          <p className="text-xs text-muted-foreground tabular-nums">
            {p.tried.here > 0 && `${p.tried.here} here · `}
            {p.tried.reached} got here
          </p>
        )}
        {!p.tried && (p.here > 0 || p.been > 0 || p.asks > 0 || p.working > 0) && (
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
            {p.been > 0 && <span className="text-xs text-muted-foreground tabular-nums">{p.been} got here</span>}
          </div>
        )}
      </div>
    </>
  );
}
