// The captain's place in the row with the product's name: whether it's on, what it has used of its limit, and
// one press that stops it. Opened, it's the limit to turn it on with, and what it did and why.

import { ChevronDown, Compass, Square } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Tooltip } from "@/components/ui/tooltip";
import { captainTerms } from "@core/captain.ts";
import { note } from "@/lab/shell/ctx";
import { cn } from "@/lib/utils";
import { usd, type CaptainData, type CaptainHere, type Logged } from "./captain";
import { agoWords } from "./usePicture";

const IS: Record<CaptainData["is"], string> = { reading: "Captain is reading the product", off: "Captain is off", paused: "Captain is paused", thinking: "Captain is thinking", working: "Captain has an agent on it", limit: "Captain is at its limit", watching: "Captain is watching" };
const SHORT: Record<CaptainData["is"], string> = { reading: "Reading", off: "Captain off", paused: "Paused", thinking: "Thinking", working: "Working", limit: "At its limit", watching: "Watching" };
const DAYS = ["2", "5", "10", "20"].map((value) => ({ value, label: `$${value}` }));
const WORK = ["0", "2", "4", "8"].map((value) => ({ value, label: value === "0" ? "None" : value }));
// The same words the yes is given to, in the order they were written: what it does, then its limits.
const termsOf = (d: CaptainData, aDay: string, jobs: number) => captainTerms({ a_day: Number(aDay), jobs, may: d.may, rules: d.rules }).map((t) => t.replaceAll("'", "’"));
const Terms = ({ lines }: { lines: string[] }) => <div className="max-w-prose space-y-1.5 text-xs text-pretty text-muted-foreground">{lines.map((l) => <p key={l}>{l}</p>)}</div>;
const TALL = "pointer-coarse:min-h-11";

export function CaptainSwitch({ space, name, of }: { space: string; name: string; of: CaptainHere }) {
  const d = of.data;
  const [busy, setBusy] = useState(false);
  if (!d) return null;
  const press = async (run: () => Promise<{ says: string; bad: boolean }>) => {
    if (busy) return;
    setBusy(true);
    const r = await run();
    note(r.says, r.bad);
    setBusy(false);
  };
  const short = d.trouble ? "Can’t start" : SHORT[d.is];
  const live = d.is === "thinking" || d.is === "working" || d.is === "reading";
  return (
    <span className="flex shrink-0 items-center">
      <Popover
        name={`${name}’s captain`}
        side="top"
        trigger={
          <button type="button" data-captain={d.is} aria-label={d.is === "off" ? `${SHORT.off}. Turn it on, or see what it is` : `${short} ${usd(d.used)} of ${usd(d.aDay)} used in 24 hours. The captain: pause it, or see what it did`} className="flex h-7 items-center gap-1.5 rounded-item px-1.5 text-xs whitespace-nowrap text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection data-popup-open:bg-muted pointer-coarse:h-9">
            <Compass aria-hidden="true" className={cn("size-3.5", d.is !== "off" && d.is !== "paused" && "text-foreground")} />
            <span>{short}</span>
            {d.is !== "off" && " "}
            {d.is !== "off" && <span className="tabular-nums max-md:hidden">{usd(d.used)} of {usd(d.aDay)}</span>}
            {live && <span aria-hidden="true" className="lab-live size-1.5 rounded-full bg-success" />}
          </button>
        }
      >
        <Panel key={`${space} ${d.is === "off" || d.is === "paused"}`} d={d} of={of} busy={busy} press={press} />
      </Popover>
      {live && <Tooltip label="Stop it now, and what it has running"><button type="button" aria-label="Stop the captain" onClick={() => void press(of.pause)} className="grid size-7 place-items-center rounded-item text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-9"><Square aria-hidden="true" className="size-3 fill-current" /></button></Tooltip>}
    </span>
  );
}

function Panel({ d, of, busy, press }: { d: CaptainData; of: CaptainHere; busy: boolean; press: (run: () => Promise<{ says: string; bad: boolean }>) => Promise<void> }) {
  const stopped = d.is === "off" || d.is === "paused";
  const [change, setChange] = useState(false);
  const [aDay, setADay] = useState(String(d.aDay));
  const [jobs, setJobs] = useState(String(d.jobsADay));
  const days = DAYS.some((o) => o.value === aDay) ? DAYS : [...DAYS, { value: aDay, label: usd(Number(aDay)) }];
  const works = WORK.some((o) => o.value === jobs) ? WORK : [...WORK, { value: jobs, label: jobs }];
  const [what = "", ...limits] = termsOf(d, aDay, Number(jobs));
  return (
    <div className="space-y-3 text-sm">
      <div>
        <p className="font-medium">{d.now?.title ? `An agent is on “${d.now.title}”` : d.trouble ? "Captain can’t start" : IS[d.is]}</p>
        {d.trouble && <p className="text-pretty wrap-anywhere">{d.trouble}</p>}
        <p className="text-pretty text-muted-foreground">{d.is === "off" ? what : `${usd(d.used)} of ${usd(d.aDay)} used in 24 hours, and ${d.jobs} of ${d.jobsADay} pieces of work started.`}</p>
      </div>
      {stopped || change ? (
        <div className="space-y-2.5">
          <div className="space-y-1"><p className="text-xs text-muted-foreground">Most it may use in 24 hours</p><SegmentedControl label="Most it may use in 24 hours" options={days} value={aDay} onValueChange={setADay} /></div>
          <div className="space-y-1"><p className="text-xs text-muted-foreground">Most pieces of work in 24 hours</p><SegmentedControl label="Most pieces of work in 24 hours" options={works} value={jobs} onValueChange={setJobs} /></div>
          <Terms lines={d.is === "off" ? limits : [what, ...limits]} />
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" aria-disabled={busy} className={TALL} onClick={() => void press(async () => ((r) => (r.bad || setChange(false), r))(await of.turnOn({ a_day: Number(aDay), jobs: Number(jobs), may: d.may, rules: d.rules })))}>{stopped ? "Turn it on" : "Set this limit"}</Button>
            {d.is === "paused" && <Button size="sm" variant="ghost" className={TALL} onClick={() => void press(of.off)}>Turn it off</Button>}
            {change && <Button size="sm" variant="ghost" className={TALL} onClick={() => setChange(false)}>Cancel</Button>}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" className={TALL} onClick={() => void press(of.pause)}>{d.is === "working" || d.is === "thinking" || d.is === "reading" ? "Stop it now" : "Pause"}</Button>
          <Button size="sm" variant="secondary" className={TALL} onClick={() => setChange(true)}>Change its limit</Button>
          <Button size="sm" variant="ghost" className={TALL} onClick={() => void press(of.off)}>Turn it off</Button>
        </div>
      )}
      {!stopped && d.next.length > 0 && <div><p className="text-xs text-muted-foreground">Next on its list</p><ol className="list-inside list-decimal">{d.next.map((m) => <li key={m.id} className="text-pretty">{m.title}</li>)}</ol></div>}
      {d.log.length > 0 && <Log log={d.log} />}
    </div>
  );
}

// Where it's first met: what it would do, the limit it would have, and one press.
export function TurnOn({ name, of, onLater }: { name: string; of: CaptainHere; onLater: () => void }) {
  const d = of.data;
  const [busy, setBusy] = useState(false);
  const [aDay, setADay] = useState(String(d?.aDay ?? 5));
  if (!d) return null;
  const go = async () => {
    if (busy) return;
    setBusy(true);
    const r = await of.turnOn({ a_day: Number(aDay), jobs: d.jobsADay, may: d.may, rules: d.rules });
    note(r.says, r.bad);
    setBusy(false);
  };
  const [what = "", ...limits] = termsOf(d, aDay, d.jobsADay);
  return (
    <div className="space-y-2 pr-16">
      <p className="flex min-h-6 items-center gap-2 text-sm font-medium"><Compass aria-hidden="true" className="size-4 shrink-0" />Give {name} a captain</p>
      <p className="text-base text-pretty">{what}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-sm text-muted-foreground">At most</span><SegmentedControl label="Most it may use in 24 hours" options={DAYS} value={aDay} onValueChange={setADay} /><span className="text-sm text-muted-foreground">in any 24 hours</span>
      </div>
      <Terms lines={limits} />
      <div className="flex gap-1.5"><Button size="sm" data-answer="yes" aria-disabled={busy} className={TALL} onClick={() => void go()}>{busy ? "Turning it on" : "Turn it on"}</Button><Button size="sm" variant="ghost" data-answer="later" className={TALL} onClick={onLater}>Later</Button></div>
    </div>
  );
}

const when = (at: string) => agoWords(`${at.replace(" ", "T")}Z`);
// What it did and why, newest first.
function Log({ log }: { log: Logged[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-border pt-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-7 items-center gap-1 rounded-item text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-11">What it did, and why<ChevronDown aria-hidden="true" className={cn("size-3.5 transition-transform", open && "rotate-180")} /></button>
      {open && (
        <ul tabIndex={0} aria-label="What it did" className="max-h-72 space-y-3 overflow-y-auto pt-1 outline-none">
          {log.slice(0, 40).map((e) => (
            <li key={e.id} className="space-y-0.5 wrap-anywhere">
              <p className="text-xs text-muted-foreground">{when(e.at)}{e.cost !== null && ` · ${usd(Math.round(e.cost * 100) / 100)}`}{e.what === "job" ? " · work" : e.what === "read" && " · reading"}</p>
              {e.what === "job" ? <><p className="font-medium">{e.title}</p><p className="text-muted-foreground">{e.state === "running" ? "Being worked on now." : e.result}</p>{e.branch && <p className="font-mono text-xs text-muted-foreground">{e.branch}</p>}</> : <><p className="line-clamp-3 text-muted-foreground">{e.woke.join(" ")}</p><p>{e.state === "running" ? (e.what === "read" ? "Reading now." : "Thinking now.") : e.state === "done" ? e.did : e.result}</p>{e.why && <p className="text-muted-foreground">{e.why}</p>}</>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
