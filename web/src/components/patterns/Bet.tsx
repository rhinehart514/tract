// A GTM's bet, drawn the way the GTM list, Compare and the right panel show it.
// Ring: how far the test has got, small, in lists. BetLine: the bet's own look, a line toward its
// target ending on its date. BetCard: the open GTM's bet as one object, with the call on it.

import { useLayoutEffect, useRef, useState } from "react";
import { modalOpen, typing } from "@/components/patterns/FloatPanel";
import type { Asset, Bet, Stage } from "@core/types.ts";
import { oddsWords } from "@core/chance.ts";
import { daysLeft, localDay } from "@core/dates.ts";
import { checkpointsOf, checkpointWords, isAmount, momentsOf, nextCheckpoint, paceDetail, paceInput, paceOf, paceWords, primaryOf, startOf, targetOf, type Moment, type PaceVerdict, type Tally } from "@core/bet.ts";
import { bindingOf, bindingWords, countsItself, howWords, kindsOf, type CountProposal } from "@core/binding.ts";
import { moneyWords } from "@core/outcomes.ts";
import { api } from "@/lib/api";
import { cn, monthDay } from "@/lib/utils";
import { useKeys } from "@/hooks/useKeys";

const todayIso = () => localDay();
const DAY = 86_400_000;

// Whole days from today to a YYYY-MM-DD date; negative once it's passed. The same count the CLI
// and the server give (core/dates.ts), from the same local day.
export const daysTo = (by: string, now = Date.now()): number | null => daysLeft(by, now);

export const dueWords = (days: number | null): string => (days === null ? "" : days < 0 ? `${-days}d over` : days === 0 ? "ends today" : `${days}d left`);

export { targetOf };


// The tone a pace verdict reads in: behind warns, passed and ahead go green, the rest stay quiet.
export const paceTone = (v: PaceVerdict | undefined): string => (v === "behind" || v === "over" ? "text-warning" : v === "passed" || v === "ahead" ? "text-success" : "text-muted-foreground");

// The bet's own look: a line toward its target, ending on its date. The count steps up from the
// test's start to today (ink, ending on a dot); a dashed line shows the straight way to the target;
// the target sits as a ring at the date, with where the count likely ends drawn as a soft fan from
// today to the date; a checkpoint is a small ring on the way (filled in warning when it was missed). Shape only;
// the numbers sit beside it.
export function BetLine({ tally, n, of, start, by, likely = null, checkpoint = null, className, height = 56 }: { tally: Tally[]; n: number; of: number | null; start: string | null; by: string; likely?: [number, number] | null; checkpoint?: { by: string; atLeast: number; missed: boolean } | null; className?: string; height?: number }) {
  // Drawn at its real width, so its dots stay round however wide the panel is.
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(240);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(80, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const today = localDay();
  const pts = [...tally];
  const last = pts.at(-1);
  if (!last || last.n !== n || last.on !== today) pts.push({ on: today, n });
  const from = start ?? pts[0]?.on ?? today;
  const to = by && by > today ? by : today;
  const t = (d: string) => Date.parse(`${d.slice(0, 10)}T12:00:00`);
  const span = Math.max(t(to) - t(from), 1);
  // Room at the right for the target's ring, at the top and foot for the dots.
  const pad = 5;
  const top = Math.max(of ?? 0, likely?.[1] ?? 0, checkpoint?.atLeast ?? 0, ...pts.map((p) => p.n), 1);
  const x = (d: string) => pad + Math.max(0, Math.min(1, (t(d) - t(from)) / span)) * (width - pad * 2);
  const y = (v: number) => height - pad - (v / top) * (height - pad * 2);
  // A step line: the count holds until the day it changes.
  let path = `M${pad},${y(0)}`;
  for (const p of pts) path += ` H${x(p.on).toFixed(1)} V${y(p.n).toFixed(1)}`;
  path += ` H${x(today).toFixed(1)}`;
  const ended = !by || by <= today;
  return (
    <div ref={box} className={className}>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} className="block overflow-visible" aria-hidden="true">
        <line x1={pad} y1={y(0)} x2={width - pad} y2={y(0)} className="stroke-border" strokeWidth={1} />
        {of && by && <line x1={pad} y1={y(0)} x2={x(by)} y2={y(of)} className="stroke-muted-foreground/35" strokeWidth={1.25} strokeDasharray="3 3" />}
        {likely && by && !ended && <polygon points={`${x(today)},${y(n)} ${x(by)},${y(likely[0])} ${x(by)},${y(likely[1])}`} className="fill-muted-foreground/10" />}
        {checkpoint && <circle cx={x(checkpoint.by)} cy={y(checkpoint.atLeast)} r={3} strokeWidth={1.25} className={checkpoint.missed ? "fill-warning stroke-warning" : "fill-background stroke-muted-foreground"} />}
        <path d={path} fill="none" className="stroke-foreground" strokeWidth={2} strokeLinejoin="round" />
        {of && by && <circle cx={x(by)} cy={y(of)} r={4} strokeWidth={1.5} className="fill-background stroke-foreground" />}
        {!ended && <circle cx={x(today)} cy={y(n)} r={3} className="fill-foreground" />}
      </svg>
    </div>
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
            <span className="mr-1.5 text-muted-foreground tabular-nums">{monthDay(m.on)}</span>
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

// The bet of the GTM that's open, as one object: the bet as a line toward its target ending on its
// date; the count and its chance of passing as the headline; where the count came from in one line;
// the next checkpoint; and the call. The call stands out (keep and scale, test longer, kill it,
// each with its key) only when one is due: the test ended or passed, or a checkpoint was missed.
// Otherwise the same three sit as a quiet row. Pulling results (children) is a quieter row below.
// A number a connected tool reports (a reading), offered as the bet's count.
export type Counter = { label: string; value: number; source: string };

const HEADLINE: Partial<Record<PaceVerdict, string>> = { passed: "Passed", over: "Test over", early: "Too early to tell" };

// byRef: the count filled in from results that came back by ref, and where it came from.
// children: the quieter row under the bet (when results were last pulled, and pulling them now).
// sent: whether anything has gone out on this branch. Until it has, the card says so and offers no call.
// proposal: what Tract would count the bet by, and from where, until the person accepts it.
export function BetCard({ product, bet: typed, gtm, onChanged, onEdit, counters = [], assets = [], byRef = null, proposal = null, sent = true, children }: { sent?: boolean; product: string; bet: Bet; gtm: string; onChanged: () => void; onEdit: () => void; counters?: Counter[]; assets?: Asset[]; byRef?: { n: number; says: string; tally: { on: string; n: number }[]; weeks?: { from: string; n: number }[]; currency?: string | null } | null; proposal?: CountProposal | null; children?: React.ReactNode }) {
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
  // The count being typed in: any number, 0 included. Null when not typing one.
  const [setting, setSetting] = useState<string | null>(null);
  const days = daysTo(bet.test?.by ?? "", now);
  const dead = bet.stage === "killed";
  const start = startOf(bet);
  const today = localDay(now);
  const pace = bet.stage === "testing" ? paceOf(paceInput(bet, n, byRef?.weeks?.map((w) => w.n)), today) : null;
  // What counts it: the binding you accepted, else the bet's words. A weekly rate is judged per
  // week, so its count is a week's number and "+ 1" doesn't fit; nor does it for visits.
  const binding = bindingOf(bet);
  const weekly = binding?.per === "week";
  const oneAtATime = !weekly && binding?.how !== "mrr" && binding?.how !== "revenue" && !kindsOf(binding).includes("visit");
  const amount = isAmount({ pass: bet.test?.pass, primary: bet.primary, binding: bet.binding });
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
    // From its date, or from today when that date is long gone: 14 days that are still to come.
    const from = bet.test?.by && !Number.isNaN(Date.parse(bet.test.by)) ? Math.max(Date.parse(`${bet.test.by}T12:00:00`), now) : now;
    const by = localDay(from + 14 * DAY);
    call("testing", "Testing 14 more days.", { by, pass: bet.test?.pass ?? "" });
  };
  // Nothing sent and nothing counted: there's no result to call yet, so the card offers no call.
  const fresh = !dead && !sent && n === 0 && pace?.verdict !== "over" && checkpoint?.state !== "missed";
  const options: { id: string; label: string; sub: string; key: string; run: () => void }[] = fresh
    ? []
    : dead
    ? [{ id: "back", label: "Bring it back", sub: "Test it again from today", key: "B", run: () => call("testing", "Brought back.") }]
    : [
        { id: "scale", label: "Keep and scale", sub: "Make this the branch you push", key: "K", run: () => call("scaling", "Passed the test.") },
        { id: "longer", label: "Test longer", sub: "Add 14 days, same stop rule", key: "T", run: longer },
        { id: "kill", label: "Kill it", sub: "Say why; the board stays as a record", key: "X", run: () => setKilling(true) },
      ];
  // The test is over short of its number: the stop rule says kill, so that's the one to press.
  const fellShort = (pace?.verdict === "over" && of !== null && n < of) || checkpoint?.state === "missed";
  if (!dead && !fresh && fellShort) options.unshift(...options.splice(2, 1));
  // A call is due when the test has ended or passed, or a checkpoint says stop.
  const due = !dead && (pace?.verdict === "over" || pace?.verdict === "passed" || checkpoint?.state === "missed");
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
  // The headline's right side: the chance of passing, or what stands in for it.
  const odds = pace?.chance != null && !pace.amount && pace.verdict !== "passed" && pace.verdict !== "over" && pace.daysLeft !== 0 ? oddsWords(pace.chance).replace(/^about /, "") : null;
  const verdictWord = pace ? (odds ? null : (HEADLINE[pace.verdict] ?? (pace.amount && pace.projected !== null && pace.verdict !== "unknown" ? `On track for ${pace.projected}` : null))) : null;
  // Under the line: the detail when the chance leads, else the plain sentence on how it's going.
  const status = pace ? (odds ? detail : pace.verdict === "unknown" || pace.verdict === "over" || pace.verdict === "early" || pace.amount || pace.daysLeft === 0 ? paceWords(pace) : detail) : null;
  // A bet that counts itself (Tract's own results, a granted tool) stands at 0 instead.
  const self = countsItself(proposal, typed.binding);
  const sourceWords = auto ? `Counting ${auto.label.toLowerCase()} from ${auto.source}, live` : byRef ? byRef.says : bet.count?.on ? `You counted it ${monthDay(bet.count.on)}` : self ? "Counting itself. Nothing has come back yet" : proposal && !bet.binding ? "Or by hand:" : "Count it by hand:";
  const stop = bet.test?.pass ? `Stop if fewer than ${bet.test.pass}${bet.test.by ? ` by ${monthDay(bet.test.by)}` : ""}.` : "No stop rule yet. Write one.";
  // Nothing has ever counted it: no number to lead with, no line to draw, no chance to give.
  const never = !dead && !auto && !byRef && !bet.count && !bet.tally?.length && !self;
  const lineShown = Boolean(of && bet.test?.by && !dead && !never);
  // Who made the call, by name, on a team's bet.
  const killedBy = dead ? [...bet.log].reverse().find((e) => e.stage === "killed")?.by : undefined;
  return (
    <section ref={card} tabIndex={-1} id="bet-card" aria-label={`The bet: ${gtm}`} className="rounded-panel bg-background shadow-card ring-1 ring-border/60 outline-none focus-visible:ring-2 focus-visible:ring-selection">
      <div className="space-y-4 p-4">
        <header className="space-y-1">
          <div className="flex items-baseline gap-2 text-xs text-muted-foreground">
            <h3 className="min-w-0 flex-1 truncate">{gtm}</h3>
            {dead ? (
              <span className="flex items-center gap-1.5 font-medium text-destructive">
                <span className="size-1.5 rounded-full bg-destructive" aria-hidden="true" />
                Killed{killedBy ? ` by ${killedBy}` : ""}
              </span>
            ) : (
              days !== null && <span className={cn("tabular-nums", days <= 7 && "font-medium text-warning")}>{dueWords(days)}</span>
            )}
          </div>
          <button type="button" onClick={onEdit} className="-mx-1 block w-[calc(100%+0.5rem)] space-y-0.5 rounded-item px-1 py-0.5 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-selection">
            <span className="block text-base leading-snug font-medium text-foreground">{bet.says || "Write what has to be true"}</span>
            <span className="block text-xs leading-relaxed text-muted-foreground">{stop}</span>
          </button>
        </header>

        <div className="space-y-1">
          <div className="flex items-end gap-3" aria-label={pace ? paceWords(pace) : undefined} role={pace ? "group" : undefined}>
            {never ? (
              <p className="min-w-0 flex-1 text-base font-medium text-foreground">{sent ? "Nothing counted yet" : "Nothing has gone out yet"}</p>
            ) : (
              <p className="min-w-0 flex-1 leading-none">
                <span className={cn("text-2xl font-medium tracking-tight tabular-nums", dead ? "text-destructive" : "text-foreground")}>{byRef?.currency ? moneyWords(byRef.currency, n) : amount ? n.toLocaleString() : n}</span>
                <span className="ml-1.5 text-sm text-muted-foreground tabular-nums">{of ? `of ${byRef?.currency ? moneyWords(byRef.currency, of) : of}${weekly ? " a week" : ""}` : weekly ? "a week" : "so far"}</span>
              </p>
            )}
            {!never && (odds || verdictWord) && (
              <p className="pb-0.5 text-right leading-tight">
                {odds && <span className="block text-sm font-medium text-foreground tabular-nums">{odds}</span>}
                {odds ? (
                  <span className="flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
                    <span className={cn("size-1.5 rounded-full", pace?.verdict === "behind" ? "bg-warning" : pace?.verdict === "ahead" ? "bg-success" : "bg-muted-foreground/50")} aria-hidden="true" />
                    chance of passing
                  </span>
                ) : (
                  <span className={cn("text-sm font-medium", paceTone(pace?.verdict))}>{verdictWord}</span>
                )}
              </p>
            )}
          </div>
          {!dead && !picking && (
            <div className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
              {auto && <span className="mt-[7px] size-1.5 shrink-0 animate-pulse rounded-full bg-success" aria-hidden="true" />}
              <span className="min-w-0 flex-1 pt-1">{sourceWords}</span>
              {auto ? (
                <button type="button" disabled={busy} onClick={() => save({ ...typed, primary: "" })} className="shrink-0 pt-1 outline-none hover:text-foreground focus-visible:underline">
                  Count by hand
                </button>
              ) : (
                <span className="flex shrink-0 items-center gap-1.5">
                  {setting !== null ? (
                    <form
                      className="flex items-center gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const v = Number(setting.trim());
                        if (!/^\d+$/.test(setting.trim())) return setError("Write the count as a whole number, like 0 or 4.");
                        setError(null);
                        setSetting(null);
                        save({ ...typed, count: { n: v, on: todayIso() } });
                      }}
                    >
                      <input
                        autoFocus
                        inputMode="numeric"
                        value={setting}
                        onChange={(e) => setSetting(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setSetting(null);
                        }}
                        aria-label={weekly ? "This week's count" : "The count today"}
                        className="h-7 w-16 rounded-full bg-surface px-2.5 text-center text-xs text-foreground tabular-nums ring-1 ring-border outline-none focus:ring-selection"
                      />
                      <button type="submit" disabled={busy} className="flex h-7 items-center rounded-full bg-muted px-3 font-medium text-foreground outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45">
                        Save
                      </button>
                    </form>
                  ) : (
                    <>
                      {never && (
                        <button type="button" disabled={busy} onClick={() => save({ ...typed, count: { n: 0, on: todayIso() } })} className="flex h-7 items-center rounded-full px-3 font-medium text-foreground ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45">
                          It's 0 today
                        </button>
                      )}
                      {n > 0 && oneAtATime && (
                        <button type="button" disabled={busy} onClick={() => save({ ...typed, count: { n: n - 1, on: todayIso() } })} aria-label="One fewer" className="grid size-7 place-items-center rounded-full ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-selection disabled:opacity-45">
                          −
                        </button>
                      )}
                      {oneAtATime && (
                        <button type="button" disabled={busy} onClick={() => save({ ...typed, count: { n: n + 1, on: todayIso() } })} className="flex h-7 items-center gap-1 rounded-full bg-muted px-3 font-medium text-foreground outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45">
                          + 1 {of && !never ? "more" : ""}
                        </button>
                      )}
                      <button type="button" disabled={busy} onClick={() => setSetting(never ? "" : String(n))} aria-label={weekly ? "Set this week's count" : "Set the count"} className={cn("h-7 outline-none disabled:opacity-45", oneAtATime ? "px-1 hover:text-foreground focus-visible:underline" : "flex items-center rounded-full bg-muted px-3 font-medium text-foreground hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-selection")}>
                        {weekly ? "Set this week" : "Set"}
                      </button>
                    </>
                  )}
                </span>
              )}
            </div>
          )}
          {!dead && !auto && counters.length > 0 && !picking && (
            <button type="button" onClick={() => setPicking(true)} className="text-xs font-medium text-foreground outline-none hover:underline focus-visible:underline">
              Count it from a tool
            </button>
          )}
          {!dead && !auto && picking && (
            <div role="group" aria-label="Count it from a tool" className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
              {counters.map((c) => (
                <button
                  key={`${c.source}-${c.label}`}
                  type="button"
                  onClick={() => {
                    setPicking(false);
                    save({ ...typed, primary: c.label });
                  }}
                  className="h-7 rounded-full bg-muted px-2.5 text-foreground outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-selection"
                >
                  {c.label} · {c.value.toLocaleString()} <span className="text-muted-foreground">({c.source})</span>
                </button>
              ))}
              <button type="button" onClick={() => setPicking(false)} className="h-7 px-2 text-muted-foreground hover:text-foreground">
                Cancel
              </button>
            </div>
          )}
        </div>

        {!dead && !auto && <Binding bet={typed} proposal={proposal} counted={Boolean(byRef)} busy={busy} onSave={save} />}

        {lineShown && of && bet.test?.by && (
          <figure aria-label={`The count so far, on its way to ${of} by ${monthDay(bet.test.by)}`} className="space-y-1">
            <BetLine tally={bet.tally ?? []} n={n} of={of} start={start} by={bet.test.by} likely={pace?.likely ?? null} checkpoint={checkpoint && checkpoint.state !== "met" ? { by: checkpoint.by, atLeast: checkpoint.atLeast, missed: checkpoint.state === "missed" } : null} height={56} />
            <figcaption className="flex justify-between text-xs text-muted-foreground tabular-nums">
              <span>{start ? monthDay(start) : ""}</span>
              <span>
                {of} by {monthDay(bet.test.by)}
              </span>
            </figcaption>
          </figure>
        )}

        {((status && !never) || checkpoint) && (
          <div className="space-y-1">
            {status && !never && (
              <p role="status" className={cn("text-xs leading-relaxed", odds ? "text-muted-foreground" : paceTone(pace?.verdict))}>
                {status}
              </p>
            )}
            {checkpoint && (
              <p className={cn("flex items-start gap-2 text-xs leading-relaxed", checkpoint.state === "missed" ? "text-warning" : "text-muted-foreground")}>
                <span className={cn("mt-[5px] size-1.5 shrink-0 rounded-full", checkpoint.state === "missed" ? "bg-warning" : "ring-1 ring-muted-foreground")} aria-hidden="true" />
                {checkpointWords(checkpoint)}
              </p>
            )}
          </div>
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
        ) : due || dead ? (
          <div role="group" aria-label="Your call" className="space-y-1.5">
            {due && <p className="text-sm font-medium text-foreground">Time to make the call</p>}
            {options.map((o, i) => (
              <button
                key={o.id}
                type="button"
                disabled={busy}
                onClick={o.run}
                className={cn(
                  "flex w-full items-center gap-3 rounded-tile px-3 py-2 text-left outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45",
                  i === 0 && due ? "bg-foreground text-background hover:bg-foreground/90" : "ring-1 ring-border hover:bg-muted/60",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{o.label}</span>
                  <span className={cn("block text-xs", i === 0 && due ? "text-background/65" : "text-muted-foreground")}>{o.sub}</span>
                </span>
                <kbd className={cn("grid size-5 place-items-center rounded-[5px] font-mono text-xs ring-1 max-lg:hidden", i === 0 && due ? "text-background/70 ring-background/30" : "text-muted-foreground ring-border")}>{o.key}</kbd>
              </button>
            ))}
          </div>
        ) : fresh ? null : (
          <div role="group" aria-label="Your call" className="-mx-2 flex flex-wrap items-center justify-between gap-y-1 text-xs">
            {options.map((o) => (
              <button key={o.id} type="button" disabled={busy} onClick={o.run} aria-keyshortcuts={o.key} className="flex h-7 items-center gap-1.5 rounded-full px-2 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45">
                {o.label}
                <kbd className="font-mono text-muted-foreground max-lg:hidden">{o.key}</kbd>
              </button>
            ))}
          </div>
        )}
        {error && <p className="text-xs text-destructive">{error}</p>}
        <Moments moments={moments} />
      </div>
      {!dead && children && <div className="border-t border-border px-4 py-3">{children}</div>}
    </section>
  );
}

// What counts the bet, on the card itself. Accepted: one line saying what counts it and from where,
// with Change. Not yet: Tract's proposal and Use this, one click. When no granted tool can see it,
// the one smallest step that makes it countable ("Add PostHog to buffaloprojects.com"), with
// counting by hand as the way to start today. Never a silent "not measured".
function Binding({ bet, proposal, counted, busy, onSave }: { bet: Bet; proposal: CountProposal | null; counted: boolean; busy: boolean; onSave: (b: Bet) => void }) {
  const accept = (b: NonNullable<Bet["binding"]>) => onSave({ ...bet, binding: { ...b, on: localDay() } });
  if (bet.binding) {
    // Accepted but nothing has come back from it yet: the step that starts it, until results arrive.
    const waiting = !counted && proposal?.step && proposal.binding.from === bet.binding.from ? proposal.step : null;
    return (
      <div aria-label="What counts it" className="space-y-1 text-xs leading-relaxed">
        <p className="flex items-start gap-2 text-muted-foreground">
          <span className="min-w-0 flex-1">{bindingWords(bet.binding)}</span>
          <button type="button" disabled={busy} onClick={() => onSave({ ...bet, binding: null })} className="shrink-0 outline-none hover:text-foreground focus-visible:underline disabled:opacity-45">
            Change
          </button>
        </p>
        {waiting && bet.binding.from !== "you" && <p className="font-medium text-warning">To start counting: {waiting}.</p>}
      </div>
    );
  }
  if (!proposal) return null;
  // Results by ref already count it (the line above says from where): no step to start counting,
  // and no "count by hand for now".
  if (counted && proposal.step) return null;
  const p = proposal.binding;
  const products = "products" in p.what;
  const where = products ? "from every product's results by ref" : p.from === "you" ? "counted by hand" : p.from ? `from ${p.from}` : "from any tool that reports it";
  // Nothing to accept: it already counts itself. Say how, and keep counting by hand one click away.
  if (countsItself(proposal))
    return (
      <p aria-label="What counts it" className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <span className="min-w-0 flex-1">
          Counts {howWords(p)} {where}.
        </span>
        <button type="button" disabled={busy} onClick={() => accept({ ...p, from: "you" })} className="shrink-0 outline-none hover:text-foreground focus-visible:underline disabled:opacity-45">
          By hand instead
        </button>
      </p>
    );
  return (
    <div role="group" aria-label="What counts it" className="space-y-2 rounded-tile bg-muted/50 px-3 py-2.5 text-xs leading-relaxed">
      {proposal.step ? (
        <>
          <p className="text-sm font-medium text-foreground">{proposal.step}</p>
          <p className="text-muted-foreground">
            {proposal.why} Then Tract counts {howWords(p)}.
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" disabled={busy} onClick={() => accept(p)} className="flex h-7 items-center rounded-full bg-foreground px-3 font-medium text-background outline-none hover:bg-foreground/90 focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45">
              Count it from {p.from}
            </button>
            <button type="button" disabled={busy} onClick={() => accept({ ...p, from: "you" })} className="flex h-7 items-center rounded-full px-3 font-medium text-foreground ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45">
              Count by hand for now
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 text-muted-foreground">
            <span className="font-medium text-foreground">Count {howWords(p)}</span> {where}.{!products && <span> {proposal.why}</span>}
          </p>
          <button type="button" disabled={busy} onClick={() => accept(p)} className="flex h-7 shrink-0 items-center rounded-full bg-foreground px-3 font-medium text-background outline-none hover:bg-foreground/90 focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45">
            Use this
          </button>
        </div>
      )}
    </div>
  );
}
