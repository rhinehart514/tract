// Agents at work, many at once. A row is one run, moving as it goes; the open one shows its whole
// trail, and can be paused, told something else, forked, handed over or stopped, by button or by key.

import { ArrowLeft, Pause, Play, Square } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Address, Thing } from "@protocol/types.ts";
import { dayWords } from "@protocol/words.ts";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { LogoTile } from "@/logos/Logo";
import { brandOf } from "@core/brands.ts";
import { tagOf } from "@/flow/Card";
import { useLook } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { pickKey, type SurfaceProps } from "../types";
import { agentOf, costOf, going, handsOf, linesOf, offer, stepsOf, textIn, took, tookOf, type RunStep } from "./Run.data";

const WHO: Record<string, string> = { claude: "Claude", codex: "Codex", anyone: "whoever connects next" };
const money = (n: number) => `$${n.toFixed(2)}`;

const useNow = (on: boolean): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [on]);
  return now;
};

const Dot = ({ t }: { t: Thing }) => (
  <span
    role="img"
    aria-label={t.state?.label ?? ""}
    className={cn(
      "size-2 shrink-0 rounded-full",
      t.state?.tone === "good" ? "bg-success" : t.state?.tone === "bad" ? "bg-destructive" : t.state?.id === "paused" ? "ring-2 ring-muted-foreground ring-inset" : going(t) ? cn(agentOf(t) ? tagOf(agentOf(t)) : "bg-warning", "motion-safe:animate-pulse") : "bg-(--frame-line)",
    )}
  />
);

export function Run(p: SurfaceProps) {
  const { things, total, picked, onPick, ask, width, height, at } = p;
  const [open, setOpen] = useState<Address | null>(null);
  const [note, setNote] = useState("");
  const [past, setPast] = useState(false);
  // Which box of the open run to put the cursor in, when a key asked for it.
  const [wants, setWants] = useState<{ box: "redirect" | "fork-run" | "delegate"; n: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const split = width >= 640;
  const chosen = things.find((t) => t.at === open) ?? null;
  const now = useNow(things.some(going));

  const say = (act: string, t: Thing, input?: Record<string, unknown>) => {
    setNote("");
    void ask(act, t.at, input).then((r) => r.was === "refused" && setNote(r.says));
  };
  const show = (t: Thing, more: boolean) => {
    onPick({ at: t.at, name: t.name }, more);
    if (!more) setOpen(t.at);
  };
  const back = () => {
    const from = open;
    setOpen(null);
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-run="${from ?? ""}"]`)?.focus());
  };
  const rowKeys = (e: KeyboardEvent, t: Thing) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    const rows = [...(root.current?.querySelectorAll<HTMLElement>("[data-run]") ?? [])];
    const i = rows.indexOf(e.currentTarget as HTMLElement);
    const box = ({ r: "redirect", d: "fork-run", h: "delegate" } as const)[k as "r" | "d" | "h"];
    if (k === "arrowdown" || k === "j") rows[i + 1]?.focus();
    else if (k === "arrowup" || k === "k") rows[i - 1]?.focus();
    else if (k === "p" && offer(t, "pause")) say("pause", t);
    else if (k === "p" && offer(t, "resume-run")) say("resume-run", t);
    else if (k === "s" && offer(t, "stop")) say("stop", t);
    else if (box && offer(t, box)) {
      setOpen(t.at);
      setWants((was) => ({ box, n: (was?.n ?? 0) + 1 }));
    } else if (k === "escape" && open) setOpen(null);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  // Finished work is its count, until somebody wants to read it; the newest is always there.
  const over = things.filter((t) => t.state?.id === "done").slice(1);
  const shown = past || over.length < 3 || over.some((t) => t.at === open) ? things : things.filter((t) => !over.includes(t));

  if (!things.length) return <p className="px-4 py-3 text-sm text-muted-foreground">Nothing running.</p>;

  const rows = (
    <ul className="min-w-0 overflow-y-auto overscroll-contain" style={{ maxHeight: height }}>
      {shown.map((t) => {
        const ms = tookOf(t, now);
        const cost = costOf(t);
        const pause = offer(t, "pause");
        const resume = offer(t, "resume-run");
        const stop = offer(t, "stop");
        const is = picked.has(pickKey({ at: t.at }));
        const icon = "size-7 pointer-coarse:size-11";
        return (
          <li key={t.at} className={cn("group/row relative flex items-center border-b border-border last:border-b-0", open === t.at && "bg-muted/60")}>
            <button type="button" data-run={t.at} aria-current={open === t.at} aria-pressed={is} onClick={(e) => show(t, e.shiftKey || e.metaKey)} onKeyDown={(e) => rowKeys(e, t)} className="flex min-w-0 flex-1 items-start gap-2.5 py-2 pr-3 pl-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-selection focus-visible:ring-inset aria-pressed:ring-2 aria-pressed:ring-selection aria-pressed:ring-inset">
              <span className="flex h-5 items-center">
                <Dot t={t} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{t.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {agentOf(t) ? `${agentOf(t)} · ` : ""}
                  {t.says}
                </span>
              </span>
              {((b) => b && <LogoTile brand={b} size="sm" />)(brandOf(agentOf(t)))}
              <span className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                <span className="block leading-5">{ms !== null ? took(ms) : t.day ? dayWords(t.day) : ""}</span>
                {cost !== null && <span className="block">{money(cost)}</span>}
              </span>
            </button>
            <span className={cn("absolute top-1/2 right-2 flex -translate-y-1/2 rounded-full bg-background opacity-0 ring-1 ring-border group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-coarse:static pointer-coarse:mr-1 pointer-coarse:translate-y-0 pointer-coarse:opacity-100 pointer-coarse:ring-0 pointer-coarse:w-23 pointer-coarse:justify-end", (!(pause || resume || stop) || (split && open === t.at)) && "hidden pointer-coarse:invisible pointer-coarse:flex")}>
              {(pause || resume) && (
                <Tooltip label={(pause ?? resume)?.label} keys="P">
                  <Button size="icon" variant="ghost" aria-label={`${pause ? "Pause" : "Resume"} ${t.name}`} className={icon} onClick={() => say(pause ? "pause" : "resume-run", t)}>
                    {pause ? <Pause /> : <Play />}
                  </Button>
                </Tooltip>
              )}
              {stop && (
                <Tooltip label={stop.label} keys="S">
                  <Button size="icon" variant="ghost" aria-label={`Stop ${t.name}`} className={icon} onClick={() => say("stop", t)}>
                    <Square />
                  </Button>
                </Tooltip>
              )}
            </span>
          </li>
        );
      })}
      {over.length >= 3 && (
        <li>
          <button type="button" aria-expanded={past} onClick={() => setPast(!past)} className="w-full px-4 py-2.5 text-left text-xs text-muted-foreground outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-selection focus-visible:ring-inset pointer-coarse:min-h-11">
            {past ? "Fold what's finished" : `${over.length} more finished`}
          </button>
        </li>
      )}
      {total > things.length && <li className="px-4 py-2 text-xs text-muted-foreground">{total - things.length} more</li>}
    </ul>
  );

  return (
    <div ref={root} className="relative" style={{ width, height }}>
      {split ? (
        <div className={cn("grid h-full", chosen ? "grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : "grid-cols-1")}>
          <div className={cn("min-w-0", chosen && "border-r border-border")}>{rows}</div>
          {chosen && <Trail key={chosen.at} p={p} t={chosen} now={now} say={say} wants={wants} onClose={back} />}
        </div>
      ) : chosen ? (
        <Trail key={chosen.at} p={p} t={chosen} now={now} say={say} wants={wants} onClose={back} />
      ) : (
        rows
      )}
      {note && (
        <p role="status" id={`${at}-note`} className="absolute inset-x-0 bottom-0 z-raised border-t border-border bg-background px-4 py-2 text-sm text-destructive">
          {note}
        </p>
      )}
    </div>
  );
}

type Say = (act: string, t: Thing, input?: Record<string, unknown>) => void;

function Trail({ p, t: listed, now, say, wants, onClose }: { p: SurfaceProps; t: Thing; now: number; say: Say; wants: { box: string; n: number } | null; onClose: () => void }) {
  // Only the open one is read whole.
  const { seen, error } = useLook({ at: listed.at });
  const whole = seen?.thing ?? null;
  const t: Thing = whole ?? listed;
  const steps = stepsOf(whole);
  const made = linesOf(whole, "made");
  const waits = linesOf(whole, "waits");
  const response = textIn(whole, "response");
  const words = textIn(whole, "words");
  const [forking, setForking] = useState(false);
  const [handing, setHanding] = useState(false);
  const redirect = useRef<HTMLInputElement>(null);
  const fork = useRef<HTMLInputElement>(null);
  const hand = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const ms = tookOf(t, now);
  const cost = costOf(t);
  const can = (a: string) => offer(t, a);
  const delegate = can("delegate");

  // A new step is followed only by someone already at the end.
  useEffect(() => {
    const el = scroller.current;
    if (el && atEnd.current && going(t)) el.scrollTop = el.scrollHeight;
  }, [steps.length, t]);
  // A key on the row asks for a box here: opened as it's asked, then given the cursor.
  const [asked, setAsked] = useState(0);
  if (wants && wants.n !== asked) {
    setAsked(wants.n);
    if (wants.box === "fork-run") setForking(true);
    if (wants.box === "delegate") setHanding(true);
  }
  const read = whole !== null;
  useEffect(() => {
    if (!wants) return;
    const f = requestAnimationFrame(() => (wants.box === "redirect" ? redirect.current : wants.box === "fork-run" ? fork.current : hand.current?.querySelector("button"))?.focus());
    return () => cancelAnimationFrame(f);
    // What it can do arrives with the whole thing, a moment after the key.
  }, [wants, read]);

  const box = (act: "redirect" | "fork-run", ref: typeof redirect, placeholder: string) => (
    <input
      ref={ref}
      aria-label={can(act)?.label ?? act}
      placeholder={placeholder}
      onKeyDown={(e) => {
        e.stopPropagation();
        const v = e.currentTarget.value.trim();
        // Out of the box but still in the run, so the next Escape closes it.
        if (e.key === "Escape") scroller.current?.focus();
        if (e.key !== "Enter" || !v) return;
        e.currentTarget.value = "";
        say(act, t, { words: v });
        setForking(false);
      }}
      className="h-8 w-full min-w-0 rounded-item bg-muted px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-11"
    />
  );
  const pill = "text-xs pointer-coarse:min-h-11";

  return (
    <section
      aria-label={t.name}
      className="flex h-full min-h-0 min-w-0 flex-col"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="flex items-start gap-2 px-4 pt-2 pb-1">
        <Button size="icon" variant="ghost" aria-label="Back to every run" className="-ml-2 size-7 pointer-coarse:size-11" onClick={onClose}>
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-medium leading-7">{t.name}</h3>
          <p className="truncate text-xs text-muted-foreground tabular-nums">{[t.state?.label, agentOf(t), ms !== null ? took(ms) : "", cost !== null ? money(cost) : ""].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1 px-4 pb-2">
        {can("pause") && (
          <Button size="sm" variant="secondary" className={pill} onClick={() => say("pause", t)}>
            <Pause /> Pause
          </Button>
        )}
        {can("resume-run") && (
          <Button size="sm" variant="secondary" className={pill} onClick={() => say("resume-run", t)}>
            <Play /> Resume
          </Button>
        )}
        {can("fork-run") && (
          <Button size="sm" variant="ghost" className={pill} aria-expanded={forking} onClick={() => (setForking(!forking), requestAnimationFrame(() => fork.current?.focus()))}>
            Fork
          </Button>
        )}
        {delegate && (
          <Button size="sm" variant="ghost" className={pill} aria-expanded={handing} onClick={() => setHanding(!handing)}>
            Hand over
          </Button>
        )}
        {can("stop") && (
          <Button size="sm" variant="ghost" className={cn(pill, "ml-auto")} onClick={() => say("stop", t)}>
            <Square /> Stop
          </Button>
        )}
      </div>
      {handing && delegate && (
        <div ref={hand} role="group" aria-label="Hand it to" className="flex flex-wrap gap-1 px-4 pb-2">
          {handsOf(delegate).map((w) => (
            <Button key={w} size="sm" variant="outline" className={pill} onClick={() => (say("delegate", t, { to: w }), setHanding(false))}>
              {WHO[w] ?? w}
            </Button>
          ))}
        </div>
      )}
      {forking && can("fork-run") && <div className="px-4 pb-2">{box("fork-run", fork, "What should the second one do?")}</div>}

      <div
        ref={scroller}
        tabIndex={0}
        aria-label="Its steps"
        role="region"
        onScroll={(e) => (atEnd.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 40)}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-border px-4 py-2 outline-none focus-visible:ring-2 focus-visible:ring-selection focus-visible:ring-inset"
      >
        {words && <p className="pb-2 text-sm whitespace-pre-wrap wrap-anywhere">{words}</p>}
        {!whole && !error && <p className="text-xs text-muted-foreground">Reading its steps</p>}
        {error && <p className="text-xs text-destructive">{error.message}</p>}
        <ol>
          {steps.map((s, i) => (
            <Step key={s.n} s={s} last={i === steps.length - 1 && going(t)} />
          ))}
        </ol>
        {response && <p className="border-t border-border pt-2 text-sm whitespace-pre-wrap wrap-anywhere">{response}</p>}
        {[
          { title: "Waiting on you", lines: waits, dot: "bg-warning" },
          { title: "Made", lines: made, dot: "bg-(--area-revenue)" },
        ].map(
          (g) =>
            g.lines.length > 0 && (
              <div key={g.title} className="pt-3">
                <h4 className="text-xs text-muted-foreground">{g.title}</h4>
                {g.lines.map((m, i) => (
                  <button key={`${m.at} ${i}`} type="button" onClick={() => p.onOpen({ at: m.at, name: m.says })} className="flex min-h-8 w-full items-center gap-2 rounded-item text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11">
                    <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", g.dot)} />
                    <span className="min-w-0 flex-1 truncate">{m.says}</span>
                  </button>
                ))}
              </div>
            ),
        )}
      </div>
      {can("redirect") && <div className="px-4 py-2">{box("redirect", redirect, going(t) ? "Tell it something else" : "Go on with…")}</div>}
    </section>
  );
}

function Step({ s, last }: { s: RunStep; last: boolean }) {
  const more = Boolean(s.input || s.output);
  const head = (
    <>
      <span aria-hidden="true" className={cn("mt-2 size-1.5 shrink-0 rounded-full", last ? "bg-selection motion-safe:animate-pulse" : s.kind === "blocked" ? "bg-destructive" : "bg-(--frame-line)")} />
      <span className={cn("min-w-0 flex-1 wrap-anywhere", s.kind === "thinking" && "text-muted-foreground")}>{s.says}</span>
      {s.tool && <span className="max-w-28 shrink-0 truncate font-mono text-xs leading-5 text-muted-foreground">{s.tool}</span>}
      {s.ms !== null && <span className="shrink-0 text-xs leading-5 text-muted-foreground tabular-nums">{s.ms < 1000 ? `${Math.round(s.ms)}ms` : took(s.ms)}</span>}
    </>
  );
  const pre = (label: string, text: string) =>
    text && (
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <pre tabIndex={0} aria-label={`${label}, step ${s.n}`} className="max-h-40 overflow-auto rounded-item bg-surface px-2 py-1 font-mono text-xs whitespace-pre-wrap wrap-anywhere">{text}</pre>
      </div>
    );
  return (
    <li className="text-sm">
      {more ? (
        <details>
          <summary className="flex cursor-pointer list-none items-start gap-2 rounded-item py-1 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-3 [&::-webkit-details-marker]:hidden">{head}</summary>
          <div className="space-y-1.5 pb-2 pl-3.5">
            {pre("Given", s.input)}
            {pre(s.outside ? "Came back, from outside" : "Came back", s.output)}
          </div>
        </details>
      ) : (
        <div className="flex items-start gap-2 py-1">{head}</div>
      )}
    </li>
  );
}
