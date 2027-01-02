// The captain's place in the row with the product's name: whether it's on, what it has used of its limit, and
// one press that stops it. Opened, it's the limit to turn it on with, and what it did and why.

import { ChevronDown, Compass, Square } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Tooltip } from "@/components/ui/tooltip";
import { note } from "@/lab/shell/ctx";
import { cn } from "@/lib/utils";
import { usd, type CaptainData, type CaptainHere, type Logged } from "./captain";
import { agoWords } from "./usePicture";

const IS: Record<CaptainData["is"], string> = { off: "Captain is off", paused: "Captain is paused", thinking: "Captain is thinking", working: "Captain has an agent on it", limit: "Captain is at its limit", watching: "Captain is watching" };
const SHORT: Record<CaptainData["is"], string> = { off: "Captain off", paused: "Paused", thinking: "Thinking", working: "Working", limit: "At its limit", watching: "Watching" };
const DAYS = ["0.5", "1", "2", "5"].map((value) => ({ value, label: value === "0.5" ? "50¢" : `$${value}` }));
const WORK = ["0", "1", "2", "4"].map((value) => ({ value, label: value === "0" ? "None" : value }));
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
  const live = d.is === "thinking" || d.is === "working";
  return (
    <span className="flex shrink-0 items-center">
      <Popover
        name={`${name}’s captain`}
        side="top"
        trigger={
          <button type="button" data-captain={d.is} aria-label={`${IS[d.is]}. ${d.is === "off" ? "Turn it on, or see what it is" : `${usd(d.used)} of ${usd(d.aDay)} used in 24 hours. Pause it, or see what it did`}`} className="flex h-7 items-center gap-1.5 rounded-item px-1.5 text-xs whitespace-nowrap text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection data-popup-open:bg-muted pointer-coarse:h-9">
            <Compass aria-hidden="true" className={cn("size-3.5", d.is !== "off" && d.is !== "paused" && "text-foreground")} />
            <span>{SHORT[d.is]}</span>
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
  return (
    <div className="space-y-3 text-sm">
      <div>
        <p className="font-medium">{d.now?.title ? `An agent is on “${d.now.title}”` : IS[d.is]}</p>
        <p className="text-pretty text-muted-foreground">{d.is === "off" ? "One agent that keeps this whole product in mind. It wakes when something happens, puts one Claude Code at a time on what’s worth doing, checks what comes back, and tells you." : `${usd(d.used)} of ${usd(d.aDay)} used in 24 hours, and ${d.jobs} of ${d.jobsADay} pieces of work handed out.`}</p>
      </div>
      {stopped || change ? (
        <div className="space-y-2.5">
          <div className="space-y-1"><p className="text-xs text-muted-foreground">Most it may use in 24 hours</p><SegmentedControl label="Most it may use in 24 hours" options={days} value={aDay} onValueChange={setADay} /></div>
          <div className="space-y-1"><p className="text-xs text-muted-foreground">Most work it may hand out in 24 hours</p><SegmentedControl label="Most work it may hand out in 24 hours" options={works} value={jobs} onValueChange={setJobs} /></div>
          <p className="text-xs text-pretty text-muted-foreground">It can’t merge, send, spend, post, or raise this. Code it has made stays on a branch on this computer until you merge it.</p>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" aria-disabled={busy} className={TALL} onClick={() => void press(async () => ((r) => (r.bad || setChange(false), r))(await of.turnOn({ a_day: Number(aDay), jobs: Number(jobs), may: d.may, rules: d.rules })))}>{stopped ? "Turn it on" : "Set this limit"}</Button>
            {d.is === "paused" && <Button size="sm" variant="ghost" className={TALL} onClick={() => void press(of.off)}>Turn it off</Button>}
            {change && <Button size="sm" variant="ghost" className={TALL} onClick={() => setChange(false)}>Cancel</Button>}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" className={TALL} onClick={() => void press(of.pause)}>{d.is === "working" || d.is === "thinking" ? "Stop it now" : "Pause"}</Button>
          <Button size="sm" variant="secondary" className={TALL} onClick={() => setChange(true)}>Change its limit</Button>
          <Button size="sm" variant="ghost" className={TALL} onClick={() => void press(of.off)}>Turn it off</Button>
        </div>
      )}
      {d.log.length > 0 && <Log log={d.log} />}
    </div>
  );
}

const when = (at: string) => agoWords(`${at.replace(" ", "T")}Z`);
// What it did and why, newest first. Most times it did nothing, and that's told too.
function Log({ log }: { log: Logged[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-border pt-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-7 items-center gap-1 rounded-item text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-11">What it did, and why<ChevronDown aria-hidden="true" className={cn("size-3.5 transition-transform", open && "rotate-180")} /></button>
      {open && (
        <ul className="max-h-72 space-y-3 overflow-y-auto pt-1">
          {log.slice(0, 40).map((e) => (
            <li key={e.id} className="space-y-0.5 wrap-anywhere">
              <p className="text-xs text-muted-foreground">{when(e.at)}{e.cost !== null && ` · ${usd(Math.round(e.cost * 100) / 100)}`}{e.what === "job" && " · work"}</p>
              {e.what === "job" ? <><p className="font-medium">{e.title}</p><p className="text-muted-foreground">{e.state === "running" ? "Being worked on now." : e.result}</p>{e.branch && <p className="font-mono text-xs text-muted-foreground">{e.branch}</p>}</> : <><p className="line-clamp-3 text-muted-foreground">{e.woke.join(" ")}</p><p>{e.state === "running" ? "Thinking now." : e.state === "done" ? e.did : e.result}</p>{e.why && <p className="text-muted-foreground">{e.why}</p>}</>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
