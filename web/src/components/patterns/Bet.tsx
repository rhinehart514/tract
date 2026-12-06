// A GTM's bet, drawn the way the GTM list and the right panel show it. After uibrik Progress
// (ring, pips) and SmoothUI AI Approval (the call as option rows) on 21st.dev.
// Ring: how far the test has got. BetCard: the bet, its stop rule, the pips, and the call
// (keep and scale, test longer, kill it) as three rows with their keys.

import { Hourglass } from "lucide-react";
import { useRef, useState } from "react";
import { modalOpen, typing } from "@/components/patterns/FloatPanel";
import type { Asset, Bet, Stage } from "@core/types.ts";
import { checkpointsOf, checkpointWords, isAmount, momentsOf, nextCheckpoint, paceDetail, paceOf, paceWords, primaryOf, startOf, targetOf, type Moment, type PaceVerdict, type Tally } from "@core/bet.ts";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useKeys } from "@/hooks/useKeys";

const todayIso = () => new Date().toLocaleDateString("en-CA");
const DAY = 86_400_000;

// Whole days from today to a YYYY-MM-DD date; negative once it's passed.
export const daysTo = (by: string, now = Date.now()): number | null => {
  if (!by) return null;
  const t = Date.parse(`${by}T23:59:59`);
  return Number.isNaN(t) ? null : Math.ceil((t - now) / DAY);
};

export const dueWords = (days: number | null): string => (days === null ? "" : days < 0 ? `${-days}d over` : days === 0 ? "ends today" : `${days}d left`);

export { targetOf };

const short = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

// The tone a pace verdict reads in: behind warns, passed and ahead go green, the rest stay quiet.
export const paceTone = (v: PaceVerdict | undefined): string => (v === "behind" || v === "over" ? "text-warning" : v === "passed" || v === "ahead" ? "text-success" : "text-muted-foreground");

// The count over the test, step by step, against the straight line it needs to pass by its
// date. Above the dashed line is on pace. Shape only; the numbers sit beside it.
export function PaceLine({ tally, n, of, start, by, className, width = 240, height = 48 }: { tally: Tally[]; n: number; of: number | null; start: string | null; by: string; className?: string; width?: number; height?: number }) {
  const today = new Date().toLocaleDateString("en-CA");
  const pts = [...tally];
  const last = pts.at(-1);
  if (!last || last.n !== n || last.on !== today) pts.push({ on: today, n });
  const from = start ?? pts[0]?.on ?? today;
  const to = by && by > today ? by : today;
  const t = (d: string) => Date.parse(`${d.slice(0, 10)}T12:00:00`);
  const span = Math.max(t(to) - t(from), 1);
  const top = Math.max(of ?? 0, ...pts.map((p) => p.n), 1);
  const x = (d: string) => Math.max(0, Math.min(1, (t(d) - t(from)) / span)) * width;
  const y = (v: number) => height - 2 - (v / top) * (height - 4);
  // A step line: the count holds until the day it changes.
  let path = `M0,${y(0)}`;
  for (const p of pts) path += ` H${x(p.on).toFixed(1)} V${y(p.n).toFixed(1)}`;
  path += ` H${x(today).toFixed(1)}`;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={cn("w-full overflow-visible", className)} preserveAspectRatio="none" aria-hidden="true">
      {of && by && <line x1={0} y1={y(0)} x2={x(by)} y2={y(of)} className="stroke-border" strokeWidth={1.5} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
      {by && by > today && <line x1={x(today)} y1={0} x2={x(today)} y2={height} className="stroke-border/70" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
      <path d={path} fill="none" className="stroke-foreground" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const STAGE_WORD: Record<Stage, string> = { testing: "Testing", holding: "Holding", scaling: "Kept and scaled", killed: "Called it off" };

// What happened on the bet, newest first: counts, the copy that went out, and your calls.
export function Moments({ moments }: { moments: Moment[] }) {
  const [all, setAll] = useState(false);
  if (!moments.length) return null;
  const shown = all ? moments : moments.slice(0, 5);
  return (
    <section aria-label="What happened" className="space-y-2">
      <h4 className="text-xs font-medium text-muted-foreground">What happened</h4>
      <ol className="space-y-2.5 border-l border-border pl-3">
        {shown.map((m, i) => (
          <li key={`${m.kind}-${m.on}-${i}`} className="relative text-xs leading-relaxed">
            <span className={cn("absolute top-1.5 -left-[15.5px] size-1.5 rounded-full", m.kind === "count" ? (m.n > m.was ? "bg-foreground" : "bg-warning") : m.kind === "call" ? (m.stage === "killed" ? "bg-destructive" : "bg-success") : "bg-border")} aria-hidden="true" />
            <span className="mr-1.5 text-muted-foreground tabular-nums">{short(m.on)}</span>
            {m.kind === "count" && (
              <>
                <span className="font-medium text-foreground tabular-nums">
                  {m.n > m.was ? `+${m.n - m.was}` : `−${m.was - m.n}`} to {m.n}
                </span>
                {m.after.length > 0 && <span className="block text-muted-foreground">After {m.after.map((a) => `“${a}”`).join(", ")} went out</span>}
              </>
            )}
            {m.kind === "published" && <span className="text-foreground">“{m.title}” went out</span>}
            {m.kind === "call" && (
              <>
                <span className="font-medium text-foreground">{STAGE_WORD[m.stage]}</span>
                {m.n !== null && <span className="text-muted-foreground tabular-nums"> at {m.n}</span>}
                {m.why && <span className="block text-muted-foreground">{m.why}</span>}
              </>
            )}
          </li>
        ))}
      </ol>
      {moments.length > 5 && (
        <button type="button" onClick={() => setAll(!all)} className="text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:underline">
          {all ? "Show less" : `Show all ${moments.length}`}
        </button>
      )}
    </section>
  );
}

// A thin ring: the share done, drawn from twelve o'clock clockwise. Killed bets draw in red.
export function Ring({ value, size = 28, stroke = 3, tone = "ink", children, label }: { value: number; size?: number; stroke?: number; tone?: "ink" | "dead"; children?: React.ReactNode; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} role={label ? "img" : undefined} aria-label={label}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-border" />
        {v > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} className={cn("transition-[stroke-dasharray] duration-500 ease-out", tone === "dead" ? "stroke-destructive" : "stroke-foreground")} />}
      </svg>
      {children && <span className="absolute inset-0 grid place-items-center">{children}</span>}
    </span>
  );
}

// The bet of the GTM that's open, and the call on it.
// A number a connected tool reports (a reading), offered as the bet's count.
export type Counter = { label: string; value: number; source: string };

// byRef: the count filled in from results that came back by ref, and where it came from.
// children: shown under the line that says where the count came from (when results were last pulled).
export function BetCard({ product, bet: typed, gtm, onChanged, onEdit, counters = [], assets = [], byRef = null, children }: { product: string; bet: Bet; gtm: string; onChanged: () => void; onEdit: () => void; counters?: Counter[]; assets?: Asset[]; byRef?: { n: number; says: string; tally: { on: string; n: number }[] } | null; children?: React.ReactNode }) {
  // Pace and what moved it read the count filled in from results; saving sends the person's own.
  const bet: Bet = byRef ? { ...typed, tally: byRef.tally.map(({ on, n }) => ({ on, n })) } : typed;
  const [now] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [killing, setKilling] = useState(false);
  const [why, setWhy] = useState("");
  const [error, setError] = useState<string | null>(null);
  const of = targetOf(bet.test?.pass);
  // A bet whose primary number is a tool's reading counts itself; otherwise you count by hand.
  const auto = primaryOf(bet.primary, counters);
  const n = auto ? auto.value : (byRef?.n ?? bet.count?.n ?? 0);
  const [picking, setPicking] = useState(false);
  const days = daysTo(bet.test?.by ?? "", now);
  const dead = bet.stage === "killed";
  const start = startOf(bet);
  const today = new Date(now).toLocaleDateString("en-CA");
  const pace = bet.stage === "testing" ? paceOf({ n, of, start, by: bet.test?.by ?? "", amount: isAmount({ pass: bet.test?.pass, primary: bet.primary }) }, today) : null;
  const detail = pace ? paceDetail(pace) : null;
  // A tool's reading has no day-by-day history here, so today's count stands in for a checkpoint's day.
  const checkpoint = bet.stage === "testing" ? nextCheckpoint(checkpointsOf(bet, n, today, auto ? [] : (bet.tally ?? []))) : null;
  const moments = momentsOf(bet, assets);
  const save = (next: Bet) => {
    setBusy(true);
    setError(null);
    api
      .setBet(product, next)
      .then(onChanged, (e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  const call = (stage: Stage, reason: string, test = bet.test) => save({ ...typed, stage, test, log: [...bet.log, { on: todayIso(), stage, why: reason, n }] });
  const longer = () => {
    const from = bet.test?.by && !Number.isNaN(Date.parse(bet.test.by)) ? Date.parse(`${bet.test.by}T12:00:00`) : now;
    const by = new Date(from + 14 * DAY).toLocaleDateString("en-CA");
    call("testing", "Testing 14 more days.", { by, pass: bet.test?.pass ?? "" });
  };
  const options: { id: string; label: string; sub: string; key: string; run: () => void }[] = dead
    ? [{ id: "back", label: "Bring it back", sub: "Test it again from today", key: "B", run: () => call("testing", "Brought back.") }]
    : [
        { id: "scale", label: "Keep and scale", sub: "Make this the GTM you push", key: "K", run: () => call("scaling", "Passed the test.") },
        { id: "longer", label: "Test longer", sub: "Add 14 days, same stop rule", key: "T", run: longer },
        { id: "kill", label: "Kill it", sub: "Say why; the board stays as a record", key: "X", run: () => setKilling(true) },
      ];
  // The test is over short of its number: the stop rule says kill, so that's the one to press.
  if (!dead && ((pace?.verdict === "over" && of !== null && n < of) || checkpoint?.state === "missed")) options.unshift(...options.splice(2, 1));
  // The keys on the rows work while the bet card has focus (B on the board brings it there), so
  // they never collide with the board's own keys.
  const card = useRef<HTMLElement>(null);
  useKeys((e: KeyboardEvent) => {
      if (!card.current?.contains(document.activeElement)) return;
      if (typing(e.target) || modalOpen() || e.metaKey || e.ctrlKey || e.altKey || busy || killing) return;
      const o = options.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
      if (!o) return;
      e.preventDefault();
      o.run();
  });
  return (
    <section ref={card} tabIndex={-1} id="bet-card" aria-label={`The bet: ${gtm}`} className="space-y-4 rounded-[20px] bg-background p-4 shadow-card ring-1 ring-border/60 outline-none focus-visible:ring-2 focus-visible:ring-selection">
      <header className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{gtm}</h3>
        {days !== null && !dead && (
          <span className={cn("flex h-6 items-center gap-1.5 rounded-full px-2 text-xs font-medium", days <= 7 ? "bg-warning/12 text-warning" : "bg-muted text-muted-foreground")}>
            <Hourglass className="size-3" aria-hidden="true" />
            {dueWords(days)}
          </span>
        )}
        {dead && <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">Killed</span>}
      </header>
      <div className="flex items-center gap-4">
        <Ring value={of ? n / of : 0} size={88} stroke={8} tone={dead ? "dead" : "ink"} label={of ? `${n} of ${of}` : "No target yet"}>
          <span className="text-center leading-none">
            <span className="block text-[28px] font-semibold tracking-tight text-foreground tabular-nums">{n}</span>
            <span className="mt-1 block text-[11px] text-muted-foreground">{of ? `of ${of}` : "so far"}</span>
          </span>
        </Ring>
        <button type="button" onClick={onEdit} className="min-w-0 flex-1 space-y-1 rounded-item text-left outline-none focus-visible:ring-2 focus-visible:ring-selection">
          <span className="block text-[15px] leading-snug font-medium text-foreground">{bet.says || "Write what has to be true"}</span>
          <span className="block text-xs leading-relaxed text-muted-foreground">{bet.test?.pass ? `Stop if fewer than ${bet.test.pass}${bet.test.by ? ` by ${new Date(`${bet.test.by}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : ""}.` : "No stop rule yet. Click to write one."}</span>
        </button>
      </div>
      {!dead && auto && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="size-1.5 animate-pulse rounded-full bg-success" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">
            Counting {auto.label.toLowerCase()} from {auto.source}, live
          </span>
          <button type="button" disabled={busy} onClick={() => save({ ...typed, primary: "" })} className="text-muted-foreground outline-none hover:text-foreground focus-visible:underline">
            Count by hand
          </button>
        </div>
      )}
      {!dead && !auto && picking && (
        <div role="group" aria-label="Count it from a tool" className="flex flex-wrap items-center gap-1.5 text-xs">
          {counters.map((c) => (
            <button key={`${c.source}-${c.label}`} type="button" onClick={() => {
              setPicking(false);
              save({ ...typed, primary: c.label });
            }} className="h-7 rounded-full bg-muted px-2.5 text-foreground outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-selection">
              {c.label} · {c.value.toLocaleString()} <span className="text-muted-foreground">({c.source})</span>
            </button>
          ))}
          <button type="button" onClick={() => setPicking(false)} className="h-7 px-2 text-muted-foreground hover:text-foreground">
            Cancel
          </button>
        </div>
      )}
      {!dead && !auto && !picking && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {counters.length > 0 && (
            <button type="button" onClick={() => setPicking(true)} className="shrink-0 font-medium text-foreground outline-none hover:underline focus-visible:underline">
              Count it from a tool
            </button>
          )}
          <span className="min-w-0 flex-1 truncate">{byRef ? byRef.says : bet.count?.on ? `Last counted ${new Date(`${bet.count.on}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "Not counted yet"}</span>
          {n > 0 && (
            <button type="button" disabled={busy} onClick={() => save({ ...typed, count: { n: n - 1, on: todayIso() } })} aria-label="One fewer" className="grid size-7 place-items-center rounded-full ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-selection disabled:opacity-45">
              −
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => save({ ...typed, count: { n: n + 1, on: todayIso() } })} className="flex h-7 items-center gap-1 rounded-full bg-muted px-3 font-medium text-foreground outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45">
            + 1 {of ? "more" : ""}
          </button>
        </div>
      )}
      {!dead && children}
      {of && of <= 40 && (
        <div className="flex gap-1" aria-hidden="true">
          {Array.from({ length: of }, (_, i) => (
            <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < n ? (dead ? "bg-destructive" : "bg-foreground") : "bg-muted")} />
          ))}
        </div>
      )}
      {pace && (
        <div className="space-y-1.5">
          {(bet.tally?.length ?? 0) > 0 && of && bet.test?.by && (
            <figure aria-label={`The count so far against the line it needs to pass by ${short(bet.test.by)}`} className="space-y-1">
              <PaceLine tally={bet.tally ?? []} n={n} of={of} start={start} by={bet.test.by} className="h-12" />
              <figcaption className="flex justify-between text-[10.5px] text-muted-foreground tabular-nums">
                <span>{start ? short(start) : ""}</span>
                <span>Needs {of} by {short(bet.test.by)}</span>
              </figcaption>
            </figure>
          )}
          <p role="status" className={cn("text-xs leading-relaxed", paceTone(pace.verdict))}>{paceWords(pace)}</p>
          {detail && <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">{detail}</p>}
        </div>
      )}
      {checkpoint && (
        <p className={cn("flex items-start gap-2 text-xs leading-relaxed", checkpoint.state === "missed" ? "text-warning" : "text-muted-foreground")}>
          <span className={cn("mt-[5px] size-1.5 shrink-0 rounded-full", checkpoint.state === "missed" ? "bg-warning" : "ring-1 ring-muted-foreground")} aria-hidden="true" />
          {checkpointWords(checkpoint)}
        </p>
      )}
      {killing ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (why.trim()) call("killed", why.trim());
          }}
        >
          <input autoFocus value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Why it didn't work, in a line" aria-label="Why you're killing it" className="h-9 w-full rounded-tile bg-surface px-3 text-sm ring-1 ring-border outline-none focus:ring-selection" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setKilling(false)} className="h-8 rounded-full px-3 text-sm text-muted-foreground hover:text-foreground">
              Cancel
            </button>
            <button type="submit" disabled={!why.trim() || busy} className="h-8 rounded-full bg-destructive px-3.5 text-sm font-medium text-background disabled:opacity-45">
              Kill it
            </button>
          </div>
        </form>
      ) : (
        <div role="group" aria-label="Your call" className="space-y-1.5">
          {options.map((o, i) => (
            <button
              key={o.id}
              type="button"
              disabled={busy}
              onClick={o.run}
              className={cn(
                "flex w-full items-center gap-3 rounded-tile px-3 py-2 text-left outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45",
                i === 0 ? "bg-foreground text-background hover:bg-foreground/90" : "ring-1 ring-border hover:bg-muted/60",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{o.label}</span>
                <span className={cn("block text-xs", i === 0 ? "text-background/65" : "text-muted-foreground")}>{o.sub}</span>
              </span>
              <kbd className={cn("grid size-5 place-items-center rounded-[5px] font-mono text-[10.5px] ring-1", i === 0 ? "text-background/70 ring-background/30" : "text-muted-foreground ring-border")}>{o.key}</kbd>
            </button>
          ))}
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <Moments moments={moments} />
    </section>
  );
}
