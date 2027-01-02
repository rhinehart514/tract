// The coding agents on a product. Where one is, is its own word, or yours once you've moved it: that's
// always said. Whether it's running is what its own tool says. Only one Cofork started can be stopped here.

import { ArrowUpRight, Check, ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { brandOf } from "@core/brands.ts";
import { isOurs, type Piece } from "@core/picture.ts";
import { partsOfAddress } from "@protocol/client.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover } from "@/components/ui/popover";
import { Tooltip } from "@/components/ui/tooltip";
import { note } from "@/lab/shell/ctx";
import { Square } from "@/lab/shell/Sidebar";
import { receiptWords } from "@/lab/shell/data";
import { sayMine } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { LogoTile } from "@/logos/Logo";
import { hashOf } from "@/now/where";
import { agoWords, DOING, type Coder } from "./usePicture";

export type Move = (c: Coder, key: string | null) => void;
export const Dot = ({ doing }: { doing: Coder["doing"] }) => <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", doing === "running" ? "lab-live bg-success" : doing === "waiting" ? "bg-warning" : doing === "idle" ? "bg-muted-foreground/60" : "border border-dotted border-muted-foreground")} />;
const SHORT: Record<Coder["doing"], string> = { running: "Running", waiting: "Waiting", idle: "Idle", unseen: "Can’t see in" };
const ORDER: Coder["doing"][] = ["waiting", "running", "unseen", "idle"];
const logo = (c: Coder) => <LogoTile brand={brandOf(c.agent)} name={c.agent} size="sm" />;

// On the part it says it's on.
export function Tag({ coder: c, pieces, move, brief = false, off = false }: { coder: Coder; pieces: readonly Piece[]; move: Move; brief?: boolean; off?: boolean }) {
  const shown = off ? (c.on?.isNew ? `Says ${c.on.name}, not in the code` : c.on ? "On no one part" : "Hasn’t said where") : c.on?.yours ? "You put it here" : "Says it’s here";
  return (
    <Popover
      name={`${c.agent}, and where it is`}
      align="end"
      trigger={
        <button type="button" data-coder={c.at} aria-label={`${brief ? "" : `${shown}. `}${c.says} ${DOING[c.doing]}. Move it, or see more`} className="flex max-w-full items-center gap-1.5 rounded-item max-md:max-w-none bg-background py-0.5 pr-1.5 pl-0.5 text-xs whitespace-nowrap shadow-float outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection data-popup-open:bg-muted pointer-coarse:min-h-7">
          {logo(c)}
          {!brief && <span className="truncate">{shown}</span>}
          <Dot doing={c.doing} />
        </button>
      }
    >
      <CoderCard coder={c} pieces={pieces} move={move} />
    </Popover>
  );
}

// Everything known about one, and the two or three places it's most likely to be, one press each.
export function CoderCard({ coder: c, pieces, move, flat = false }: { coder: Coder; pieces: readonly Piece[]; move: Move; flat?: boolean }) {
  const [more, setMore] = useState(false);
  const [find, setFind] = useState("");
  const here = c.on?.key ?? null;
  const likely = c.guesses.filter((g) => g.key !== here);
  const all = pieces.filter((p) => isOurs(p) && p.key !== here && p.name.toLowerCase().includes(find.trim().toLowerCase()));
  const press = (act: string) => void sayMine({ space: partsOfAddress(c.work ?? c.at).space, act, on: c.work ?? c.at, input: {} }).then((r) => ((o) => note(o.says, o.bad))(receiptWords(r)), (e: Error) => note(e.message, true));
  const facts = [c.app && c.app !== "Cofork" ? `in ${c.app}` : c.app === "Cofork" && "started by Cofork", c.branch && `on ${c.branch}`, c.files > 0 && `${c.files} ${c.files === 1 ? "file" : "files"} changed`, c.since && agoWords(c.since)].filter(Boolean).join(" · ");
  const to = "rounded-item bg-background px-2 py-1 text-sm ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11";
  return (
    <div className="space-y-2.5">
      <div className="flex items-start gap-2">
        {!flat && logo(c)}
        <div className="min-w-0 flex-1">
          <p className="font-medium wrap-anywhere">{c.says}</p>
          {c.title && <p className="line-clamp-2 text-muted-foreground wrap-anywhere">{c.title}</p>}
          <p className="pt-0.5 text-xs text-muted-foreground"><span className="mr-1.5 inline-flex align-middle"><Dot doing={c.doing} /></span><span className={cn(c.doing === "waiting" && "font-medium text-foreground")}>{DOING[c.doing]}</span>{facts && ` · ${facts}`}</p>
        </div>
      </div>
      {c.on?.isNew && <p className="text-xs text-muted-foreground">There’s no {c.on.name} in the code yet.</p>}
      {c.on?.yours && c.on.said && <p className="text-xs text-muted-foreground">It said {c.on.said}.</p>}
      <div role="group" aria-label="Move it to" className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-muted-foreground">{here ? "Move to" : "Put it on"}</span>
        {likely.map((g) => <button key={g.key} type="button" className={to} onClick={() => move(c, g.key)}>{g.name}</button>)}
        <button type="button" aria-expanded={more} className={cn(to, "flex items-center gap-1 text-muted-foreground")} onClick={() => setMore(!more)}>{likely.length ? "Another" : "Choose a part"}<ChevronDown aria-hidden="true" className={cn("size-3.5 transition-transform", more && "rotate-180")} /></button>
      </div>
      {more && (
        <div className="space-y-1">
          {pieces.length > 12 && <Input autoFocus aria-label="Find a part" placeholder="Find a part" value={find} onChange={(e) => setFind(e.target.value)} className="h-8" />}
          <ul className="max-h-48 overflow-y-auto">
            {all.map((p) => <li key={p.key}><button type="button" onClick={() => move(c, p.key)} className="w-full rounded-item px-2 py-1 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-2.5">{p.name}</button></li>)}
            {here && <li><button type="button" onClick={() => move(c, null)} className="flex w-full items-center gap-1.5 rounded-item px-2 py-1 text-left text-sm text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-2.5"><Check aria-hidden="true" className="size-3.5" />It isn’t on one part</button></li>}
          </ul>
        </div>
      )}
      {(c.can.length > 0 || c.open || c.work) && (
        <div className="flex flex-wrap gap-1.5">
          {c.can.map((k) => <Button key={k.act} size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => press(k.act)}>{k.act === "pause" ? "Pause" : k.act === "stop" ? "Stop" : k.act === "resume-run" ? "Carry on" : k.label}</Button>)}
          {c.open && <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => window.open(c.open, "_blank", "noopener,noreferrer")}>Open in {c.app}<ArrowUpRight /></Button>}
          {c.work && <a href={hashOf(c.work)} className="inline-flex h-7 items-center rounded-item px-2 text-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-11">See its work</a>}
        </div>
      )}
      {!c.can.length && <p className="text-xs text-muted-foreground">Cofork didn’t start this one, so it can’t stop or pause it.</p>}
    </div>
  );
}

// The top of the panel the product speaks from: its name, and the agents on it, each with the part it says
// it's on, or what it was asked while it hasn't said. The same tags are on the picture, so they read as the same few agents.
export function Crew({ space, name, coders, pieces, move, onAll, most, captain }: { space: string; name: string; coders: readonly Coder[]; pieces: readonly Piece[]; move: Move; onAll: () => void; most: number; captain?: ReactNode }) {
  const shown = [...coders].sort((a, b) => ORDER.indexOf(a.doing) - ORDER.indexOf(b.doing)).slice(0, most);
  return (
    <div className="flex min-h-10 min-w-0 items-center gap-1 pt-1.5 pr-22 pb-0.5 pl-3.5">
      <span className="flex max-w-3/5 shrink-0 items-center gap-2 pr-1.5 text-sm font-medium"><Square space={space} name={name} className="size-5" /><span className="truncate">{name}</span></span>
      {captain}
      {shown.map((c) => (
        <Popover
          key={c.at}
          name={`${c.agent}, and where it is`}
          side="top"
          trigger={
            <button type="button" aria-label={`${SHORT[c.doing]}. ${c.says}`} className="flex h-7 min-w-0 items-center gap-1.5 rounded-item px-1 text-xs whitespace-nowrap text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection data-popup-open:bg-muted pointer-coarse:h-9">
              {logo(c)}
              <span className="max-w-44 min-w-0 truncate max-md:hidden">{c.on?.key ? `on ${c.on.name}` : c.on?.isNew ? `on ${c.on.name}, not in the code` : c.title || (c.on ? "on no one part" : "hasn’t said where")}</span>
              <Dot doing={c.doing} />
            </button>
          }
        >
          <CoderCard coder={c} pieces={pieces} move={move} />
        </Popover>
      ))}
      {coders.length > shown.length && <Tooltip label="Every agent on it"><button type="button" onClick={onAll} aria-label={`All ${coders.length} agents`} className="h-7 shrink-0 rounded-item px-1.5 text-xs text-muted-foreground tabular-nums outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-9">+{coders.length - shown.length}</button></Tooltip>}
    </div>
  );
}
