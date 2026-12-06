// A GTM's bet: the ring the GTM list and the bet card draw, and the bet card itself (the
// count against its target, the stop rule, and the call: keep and scale, test longer, kill it).

import { Hourglass } from "lucide-react";
import { useRef, useState } from "react";
import type { Bet, Stage } from "@core/types.ts";
import { checkpointsOf, checkpointWords, isAmount, nextCheckpoint, paceDetail, paceOf, paceWords, primaryOf, startOf, targetOf, type Pace, type PaceVerdict } from "@core/bet.ts";
import { modalOpen, modded, typing, useKeys } from "@/hooks/useKeys";
import { api } from "@/lib/api";
import { cn, dateOf, messageOf, todayIso } from "@/lib/utils";

const DAY = 86_400_000;

// Whole days from today to a YYYY-MM-DD date; negative once it's passed.
export const daysTo = (by: string, now = Date.now()): number | null => {
  if (!by) return null;
  const t = Date.parse(`${by}T23:59:59`);
  return Number.isNaN(t) ? null : Math.ceil((t - now) / DAY);
};

export const dueWords = (days: number | null): string => {
  if (days === null) return "";
  if (days < 0) return `${-days}d over`;
  return days === 0 ? "ends today" : `${days}d left`;
};

const PACE_TONE: Record<PaceVerdict, string> = { behind: "text-warning", over: "text-warning", passed: "text-success", ahead: "text-success", "on-pace": "text-muted-foreground", early: "text-muted-foreground", unknown: "text-muted-foreground" };

// A thin ring: the share done, drawn from twelve o'clock clockwise. Killed bets draw in red.
export function Ring({ value, size = 28, stroke = 3, dead = false, children, label }: { value: number; size?: number; stroke?: number; dead?: boolean; children?: React.ReactNode; label: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-border" />
        {v > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} className={cn("transition-[stroke-dasharray] duration-500 ease-out", dead ? "stroke-destructive" : "stroke-foreground")} />}
      </svg>
      {children && <span className="absolute inset-0 grid place-items-center">{children}</span>}
    </span>
  );
}

// A number a connected tool reports (a reading), offered as the bet's count.
export type Counter = { label: string; value: number; source: string };
type Option = { id: string; label: string; sub: string; key: string; run: () => void };

// The count filled in from results that came back by ref: its number, where it came from, its steps.
export type ByRef = { n: number; says: string; tally: { on: string; n: number }[] } | null;

// The bet's state and its writes: save, make a call, test 14 days longer. Saves send the
// person's own bet; the count shown may come from a tool or from results by ref.
function useBet(product: string, bet: Bet, counters: Counter[], { byRef, onChanged }: { byRef: ByRef; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const auto = primaryOf(bet.primary, counters);
  const n = auto ? auto.value : (byRef?.n ?? bet.count?.n ?? 0);
  const save = (next: Bet) => {
    setBusy(true);
    setError(null);
    api
      .setBet(product, next)
      .then(onChanged, (e: unknown) => setError(messageOf(e)))
      .finally(() => setBusy(false));
  };
  const call = (stage: Stage, why: string, test = bet.test) => save({ ...bet, stage, test, log: [...bet.log, { on: todayIso(), stage, why, n }] });
  const longer = () => {
    const by = bet.test?.by ?? "";
    const from = Number.isNaN(Date.parse(by)) ? Date.now() : Date.parse(`${by}T12:00:00`);
    call("testing", "Testing 14 more days.", { by: todayIso(new Date(from + 14 * DAY)), pass: bet.test?.pass ?? "" });
  };
  return { busy, error, auto, n, save, call, longer };
}

// How the test stands: its chance of passing, the detail, and the next checkpoint (missed says stop).
const outlookOf = (bet: Bet, n: number, o: { today: string; live: boolean; byRef: ByRef }) => {
  if (bet.stage !== "testing") return { pace: null, checkpoint: null };
  const of = targetOf(bet.test?.pass);
  const pace = paceOf({ n, of, start: startOf(bet), by: bet.test?.by ?? "", amount: isAmount({ pass: bet.test?.pass, primary: bet.primary }) }, o.today);
  // A tool's reading has no day-by-day history here, so today's count stands in for a checkpoint's day.
  const tally = o.byRef?.tally ?? bet.tally ?? [];
  return { pace, checkpoint: nextCheckpoint(checkpointsOf({ ...bet, tally }, n, o.today, o.live ? [] : tally)) };
};

// byRef: the count filled in from results by ref. children: what shows under the count (pulling results).
export function BetCard({ product, bet, gtm, onChanged, onEdit, counters, byRef, children }: { product: string; bet: Bet; gtm: string; onChanged: () => void; onEdit: () => void; counters: Counter[]; byRef: ByRef; children?: React.ReactNode }) {
  const [now] = useState(() => Date.now());
  const [killing, setKilling] = useState(false);
  const b = useBet(product, bet, counters, { byRef, onChanged });
  const of = targetOf(bet.test?.pass);
  const dead = bet.stage === "killed";
  const { pace, checkpoint } = outlookOf(bet, b.n, { today: todayIso(new Date(now)), live: b.auto !== null, byRef });
  const over = pace?.verdict === "over" && of !== null && b.n < of;
  const options = optionsFor(b, { dead, kill: () => setKilling(true), killFirst: over || checkpoint?.state === "missed" });
  // The keys on the rows work while the bet card has focus (B on the board brings it there).
  const card = useRef<HTMLElement>(null);
  useKeys((e) => {
    if (!card.current?.contains(document.activeElement) || typing(e.target) || modalOpen() || modded(e) || b.busy || killing) return;
    const o = options.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
    if (!o) return;
    e.preventDefault();
    o.run();
  });
  const days = daysTo(bet.test?.by ?? "", now);
  return (
    <section ref={card} tabIndex={-1} id="bet-card" aria-label={`The bet: ${gtm}`} className="space-y-4 rounded-[20px] bg-background p-4 shadow-card ring-1 ring-border/60 outline-none focus-visible:ring-2 focus-visible:ring-selection">
      <header className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{gtm}</h3>
        <Due days={days} dead={dead} />
      </header>
      <BetLine bet={bet} n={b.n} of={of} onEdit={onEdit} />
      {!dead && <Counting bet={bet} b={b} counters={counters} of={of} says={byRef?.says} />}
      {!dead && children}
      <Outlook pace={pace} checkpoint={checkpoint} />
      {killing ? <KillForm busy={b.busy} onKill={(why) => b.call("killed", why)} onCancel={() => setKilling(false)} /> : <Calls options={options} busy={b.busy} />}
      {b.error && <p className="text-xs text-destructive">{b.error}</p>}
    </section>
  );
}

// The call, as rows with keys. The test over short of its number puts Kill it first: the stop rule says so.
const optionsFor = (b: ReturnType<typeof useBet>, o: { dead: boolean; kill: () => void; killFirst: boolean }): Option[] => {
  if (o.dead) return [{ id: "back", label: "Bring it back", sub: "Test it again from today", key: "B", run: () => b.call("testing", "Brought back.") }];
  const kill: Option = { id: "kill", label: "Kill it", sub: "Say why; the board stays as a record", key: "X", run: o.kill };
  const rest: Option[] = [
    { id: "scale", label: "Keep and scale", sub: "Make this the GTM you push", key: "K", run: () => b.call("scaling", "Passed the test.") },
    { id: "longer", label: "Test longer", sub: "Add 14 days, same stop rule", key: "T", run: b.longer },
  ];
  return o.killFirst ? [kill, ...rest] : [...rest, kill];
};

// The count in its ring, and the bet with its stop rule (click to change it).
function BetLine({ bet, n, of, onEdit }: { bet: Bet; n: number; of: number | null; onEdit: () => void }) {
  return (
    <div className="flex items-center gap-4">
      <Ring value={of ? n / of : 0} size={88} stroke={8} dead={bet.stage === "killed"} label={of ? `${n} of ${of}` : "No target yet"}>
        <span className="text-center leading-none">
          <span className="block text-[28px] font-semibold tracking-tight text-foreground tabular-nums">{n}</span>
          <span className="mt-1 block text-[11px] text-muted-foreground">{of ? `of ${of}` : "so far"}</span>
        </span>
      </Ring>
      <button type="button" onClick={onEdit} className="min-w-0 flex-1 space-y-1 rounded-item text-left outline-none focus-visible:ring-2 focus-visible:ring-selection">
        <span className="block text-[15px] leading-snug font-medium text-foreground">{bet.says || "Write what has to be true"}</span>
        <span className="block text-xs leading-relaxed text-muted-foreground">{stopRule(bet)}</span>
      </button>
    </div>
  );
}

function Outlook({ pace, checkpoint }: { pace: Pace | null; checkpoint: ReturnType<typeof nextCheckpoint> }) {
  const detail = pace ? paceDetail(pace) : null;
  const missed = checkpoint?.state === "missed";
  return (
    <>
      {pace && <p role="status" className={cn("text-xs leading-relaxed", PACE_TONE[pace.verdict])}>{paceWords(pace)}</p>}
      {detail && <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">{detail}</p>}
      {checkpoint && (
        <p className={cn("flex items-start gap-2 text-xs leading-relaxed", missed ? "text-warning" : "text-muted-foreground")}>
          <span className={cn("mt-[5px] size-1.5 shrink-0 rounded-full", missed ? "bg-warning" : "ring-1 ring-muted-foreground")} aria-hidden="true" />
          {checkpointWords(checkpoint)}
        </p>
      )}
    </>
  );
}

const stopRule = (bet: Bet): string => {
  if (!bet.test?.pass) return "No stop rule yet. Click to write one.";
  return `Stop if fewer than ${bet.test.pass}${bet.test.by ? ` by ${dateOf(bet.test.by)}` : ""}.`;
};

function Due({ days, dead }: { days: number | null; dead: boolean }) {
  if (dead) return <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">Killed</span>;
  if (days === null) return null;
  return (
    <span className={cn("flex h-6 items-center gap-1.5 rounded-full px-2 text-xs font-medium", days <= 7 ? "bg-warning/12 text-warning" : "bg-muted text-muted-foreground")}>
      <Hourglass className="size-3" aria-hidden="true" />
      {dueWords(days)}
    </span>
  );
}

const PILL = "h-7 rounded-full bg-muted px-2.5 text-foreground outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45";

// How the bet is counted: live from a tool, or by hand with + 1 (and the pips under it).
function Counting({ bet, b, counters, of, says }: { bet: Bet; b: ReturnType<typeof useBet>; counters: Counter[]; of: number | null; says?: string }) {
  const [picking, setPicking] = useState(false);
  if (b.auto)
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="size-1.5 animate-pulse rounded-full bg-success" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">
          Counting {b.auto.label.toLowerCase()} from {b.auto.source}, live
        </span>
        <button type="button" disabled={b.busy} onClick={() => b.save({ ...bet, primary: "" })} className="outline-none hover:text-foreground focus-visible:underline">
          Count by hand
        </button>
      </div>
    );
  if (picking)
    return (
      <div role="group" aria-label="Count it from a tool" className="flex flex-wrap items-center gap-1.5 text-xs">
        {counters.map((c) => (
          <button key={`${c.source}-${c.label}`} type="button" className={PILL} onClick={() => b.save({ ...bet, primary: c.label })}>
            {c.label} · {c.value.toLocaleString()} <span className="text-muted-foreground">({c.source})</span>
          </button>
        ))}
        <button type="button" onClick={() => setPicking(false)} className="h-7 px-2 text-muted-foreground hover:text-foreground">
          Cancel
        </button>
      </div>
    );
  const count = (n: number) => b.save({ ...bet, count: { n, on: todayIso() } });
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {counters.length > 0 && (
          <button type="button" onClick={() => setPicking(true)} className="shrink-0 font-medium text-foreground outline-none hover:underline focus-visible:underline">
            Count it from a tool
          </button>
        )}
        <span className="min-w-0 flex-1 truncate">{says ?? (bet.count?.on ? `Last counted ${dateOf(bet.count.on)}` : "Not counted yet")}</span>
        {b.n > 0 && (
          <button type="button" disabled={b.busy} onClick={() => count(b.n - 1)} aria-label="One fewer" className={cn(PILL, "w-7 px-0")}>
            −
          </button>
        )}
        <button type="button" disabled={b.busy} onClick={() => count(b.n + 1)} className={cn(PILL, "px-3 font-medium")}>
          + 1 {of ? "more" : ""}
        </button>
      </div>
      {of !== null && of <= 40 && (
        <div className="flex gap-1" aria-hidden="true">
          {Array.from({ length: of }, (_, i) => (
            <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < b.n ? "bg-foreground" : "bg-muted")} />
          ))}
        </div>
      )}
    </div>
  );
}

function KillForm({ busy, onKill, onCancel }: { busy: boolean; onKill: (why: string) => void; onCancel: () => void }) {
  const [why, setWhy] = useState("");
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (why.trim()) onKill(why.trim());
      }}
    >
      <input autoFocus value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Why it didn't work, in a line" aria-label="Why you're killing it" className="h-9 w-full rounded-tile bg-surface px-3 text-sm ring-1 ring-border outline-none focus:ring-selection" />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="h-8 rounded-full px-3 text-sm text-muted-foreground hover:text-foreground">
          Cancel
        </button>
        <button type="submit" disabled={!why.trim() || busy} className="h-8 rounded-full bg-destructive px-3.5 text-sm font-medium text-background disabled:opacity-45">
          Kill it
        </button>
      </div>
    </form>
  );
}

function Calls({ options, busy }: { options: Option[]; busy: boolean }) {
  return (
    <div role="group" aria-label="Your call" className="space-y-1.5">
      {options.map((o, i) => (
        <button
          key={o.id}
          type="button"
          disabled={busy}
          onClick={o.run}
          className={cn("flex w-full items-center gap-3 rounded-tile px-3 py-2 text-left outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45", i === 0 ? "bg-foreground text-background hover:bg-foreground/90" : "ring-1 ring-border hover:bg-muted/60")}
        >
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">{o.label}</span>
            <span className={cn("block text-xs", i === 0 ? "text-background/65" : "text-muted-foreground")}>{o.sub}</span>
          </span>
          <kbd className={cn("grid size-5 place-items-center rounded-[5px] font-mono text-[10.5px] ring-1", i === 0 ? "text-background/70 ring-background/30" : "text-muted-foreground ring-border")}>{o.key}</kbd>
        </button>
      ))}
    </div>
  );
}
