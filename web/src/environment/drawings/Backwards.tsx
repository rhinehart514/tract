// What would have to be true: the channel from the people who arrive to the money asked for. Solid is
// measured, hatched is a guess, a blue dashed outline is what it would take. Drag any bar and every
// step after it, and what each would need, moves with your hand.

import { useState } from "react";
import { amount, type Input, type Model } from "@core/model.ts";
import { cn } from "@/lib/utils";
import { tryOf, tryPatch } from "@/work/surfaces/Model.data";
import { FOCUSABLE, SMALL, count, money, type DrawProps } from "./draw";
import { dragShare, flowing, logHeight, type Channel } from "./geometry";
import { useWidth } from "./useWidth";

const TALL = 168;
const percent = (v: number) => `${v * 100 >= 10 ? Math.round(v * 100) : Number((v * 100).toPrecision(2))}%`;
const short = (name: string) => name.replace(/^Reaching “(.*)”$/, "$1").replace(/ a month$/, "");

export function Backwards({ channel, model, surface, change }: DrawProps & { channel: Channel; model: Model }) {
  const kept = tryOf(model);
  const [live, setLive] = useState<Record<string, number> | null>(null);
  const set = live ?? kept;
  const goal = model.goal?.at ?? null;
  const f = flowing(channel, goal, set);
  const [ref, width] = useWidth();
  const upright = width > 0 && width < 520;
  const value = (x: Input) => set[x.id] ?? x.value;
  const keep = (next: Record<string, number>) => {
    setLive(null);
    change(tryPatch(model, next), `try:${surface.id}`);
  };
  const columns = [channel.top, ...channel.stages.map((s) => s.rate)];
  const names = [short(channel.top.name), ...channel.stages.map((s) => short(s.out.name))];
  const most = Math.max(...f.counts, ...f.needs.map((n) => n ?? 0), 1);
  // How much of each column is what it rests on: measured, somebody's guess, or what it would take.
  const kind = (i: number): "measured" | "guess" | "need" => {
    const x = columns[i] as Input;
    if (x.id in set) return "guess";
    // A share carried on from a measured count stays measured only if the share is.
    if (i === 0) return x.from ? "measured" : "guess";
    return x.from ? "measured" : "need";
  };

  const drag = (x: Input, share: boolean) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const from = value(x);
    const start = upright ? e.clientX : e.clientY;
    let next = set;
    const move = (ev: PointerEvent) => {
      const by = upright ? start - ev.clientX : ev.clientY - start;
      const v = share ? dragShare(from, by) : Math.max(0, Math.round(from * 10 ** (-by / 260)));
      next = { ...set, [x.id]: v };
      setLive(next);
    };
    const up = () => {
      el.removeEventListener("pointermove", move as EventListener);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      if (next !== set) keep(next);
    };
    el.addEventListener("pointermove", move as EventListener);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  const keys = (x: Input, share: boolean) => (e: React.KeyboardEvent) => {
    const up = e.key === "ArrowUp" || e.key === "ArrowRight";
    if (!up && e.key !== "ArrowDown" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const by = up ? 1.1 : 1 / 1.1;
    keep({ ...set, [x.id]: share ? Math.min(1, Number((value(x) * by).toPrecision(3))) : Math.round(value(x) * by) });
  };

  const bar = (i: number) => {
    const x = columns[i] as Input;
    const share = i > 0;
    const have = f.counts[i] ?? 0;
    const need = f.needs[i];
    const h = logHeight(have, most, TALL, 3);
    const nh = need === null || need === undefined ? 0 : logHeight(need, most, TALL, 3);
    const k = kind(i);
    return (
      <div
        role="slider"
        tabIndex={0}
        aria-label={share ? `Share reaching ${names[i]}` : names[i]}
        aria-valuemin={0}
        aria-valuemax={share ? 100 : Math.round((x.max ?? x.value * 2) || 1)}
        aria-valuenow={share ? Number((value(x) * 100).toPrecision(3)) : Math.round(value(x))}
        aria-valuetext={`${count(have)} a month${share ? `, ${percent(value(x))} of the step before` : ""}`}
        onPointerDown={drag(x, share)}
        onKeyDown={keys(x, share)}
        onDoubleClick={() => keep(Object.fromEntries(Object.entries(set).filter(([id]) => id !== x.id)))}
        className={cn("relative cursor-grab touch-none rounded-item active:cursor-grabbing", FOCUSABLE, upright ? "h-9 flex-1" : "w-full")}
        style={upright ? undefined : { height: TALL }}
      >
        {need !== null && need !== undefined && <span className="lab-need pointer-events-none absolute rounded-sm" style={upright ? { left: 0, top: 0, bottom: 0, width: `${(nh / TALL) * 100}%` } : { left: 0, right: 0, bottom: 0, height: nh }} />}
        <span className={cn("pointer-events-none absolute rounded-sm", k === "measured" ? "lab-measured" : k === "guess" ? "lab-guess" : "bg-selection/25")} style={upright ? { left: 0, top: 5, bottom: 5, width: `${(h / TALL) * 100}%` } : { left: 8, right: 8, bottom: 0, height: h }} />
        {!upright && <span aria-hidden className="pointer-events-none absolute left-1/2 h-1.5 w-8 -translate-x-1/2 rounded-full bg-background ring-1 ring-foreground/40" style={{ bottom: Math.max(0, h - 3) }} />}
      </div>
    );
  };
  const words = (i: number) => {
    const k = kind(i);
    const have = f.counts[i] ?? 0;
    return (
      <>
        <p className={cn("text-2xl leading-tight font-medium tracking-tight tabular-nums", k === "need" && "text-selection-ink")}>{count(have)}<span className="text-sm font-normal text-muted-foreground"> a month</span></p>
        <p className="text-sm text-foreground">{names[i]}</p>
        <p className="text-xs text-muted-foreground">
          {i > 0 && <>{percent(value(columns[i] as Input))} of the step before · </>}
          {k === "measured" ? (columns[i] as Input).from : k === "guess" ? "your guess" : "what it would take, not measured"}
        </p>
      </>
    );
  };

  const price = channel.price;
  const gap = goal !== null ? goal - (f.money ?? f.counts.at(-1) ?? 0) : null;
  const outcome = (
    <div className="shrink-0 space-y-1">
      <p className="text-2xl leading-tight font-medium tracking-tight tabular-nums">{f.money === null ? count(f.counts.at(-1) ?? 0) : money(f.money)}<span className="text-sm font-normal text-muted-foreground"> a month</span></p>
      {goal !== null && <p className="text-sm">{(gap ?? 0) > goal * 0.005 ? <><span className="font-medium">{f.money === null ? count(gap ?? 0) : money(gap ?? 0)} short</span> of {f.money === null ? count(goal) : money(goal)}</> : <span className="font-medium">Reaches {f.money === null ? count(goal) : money(goal)}</span>}</p>}
      {price && (
        <label className="block pt-1 text-xs text-muted-foreground">
          {amount(value(price), price.unit)} each, {value(price) === price.value && price.from ? "from your offer" : "your guess"}
          <input type="range" className="block w-40 accent-(--foreground)" min={price.min ?? price.value / 2} max={price.max ?? price.value * 2} step={1} value={value(price)} aria-label="Price" onChange={(e) => setLive({ ...set, [price.id]: Number(e.target.value) })} onPointerUp={() => live && keep(live)} onKeyUp={() => live && keep(live)} />
        </label>
      )}
      {Object.keys(kept).length > 0 && <button type="button" className={SMALL} onClick={() => keep({})}>Put the numbers back</button>}
    </div>
  );

  return (
    <div ref={ref}>
      {upright ? (
        <div className="space-y-4">
          {columns.map((x, i) => (
            <div key={x.id}>
              {words(i)}
              <div className="mt-1 flex">{bar(i)}</div>
            </div>
          ))}
          <div className="border-t border-border pt-3">{outcome}</div>
        </div>
      ) : (
        <div className="flex items-start gap-4">
          {columns.map((x, i) => (
            <div key={x.id} className="max-w-60 min-w-0 flex-1">
              {bar(i)}
              <div className="mt-2 border-t border-foreground/80 pt-2">{words(i)}</div>
            </div>
          ))}
          <div className="w-44 shrink-0 self-stretch border-l border-border pl-4" style={{ paddingTop: TALL - 28 }}>{outcome}</div>
        </div>
      )}
      <p className="mt-4 text-xs text-muted-foreground">Drag a bar. Heights are on a log scale. Solid is measured, hatched is your guess, blue is what it would take.</p>
    </div>
  );
}
