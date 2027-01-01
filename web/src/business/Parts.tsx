// What each part of a business looks like: people are dots, what's sold is a poster with a price hanging
// off it, what runs is a card with who got through, and money is the number and a coin for each sale.
// A number shows what it stands on wherever it's drawn.

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { cash, type Model, type Num, type Part } from "@core/operating.ts";
import type { Projected } from "@core/view.ts";
import { count } from "@core/numbers.ts";
import { cn } from "@/lib/utils";
import { LogoRow, LogoTile } from "@/logos/Logo";
import type { Slot } from "./places";

export const SPRING = { type: "spring", duration: 0.6, bounce: 0.14 } as const;

export const said = (n: Num): string => (n.v === null ? "?" : n.unit === "%" ? `${n.v} in 100` : n.unit === "people" || n.unit === "sales" ? count(n.v) : cash(n.v, n.unit));
export const STAND: Record<Num["is"], string> = { counted: "Counted", set: "As you set it", assumed: "Someone's number, not counted", projected: "Would be", unknown: "Nobody knows yet" };
export function N({ n, className, light = false }: { n: Num; className?: string; light?: boolean }) {
  return (
    <span
      className={cn(
        "tabular-nums",
        n.is === "assumed" && cn("underline decoration-dashed decoration-1 underline-offset-4", light ? "decoration-current" : "decoration-muted-foreground"),
        n.is === "projected" && "text-selection-ink",
        n.is === "unknown" && "rounded-item border border-dashed border-muted-foreground/60 px-1.5 text-muted-foreground",
        className,
      )}
    >
      {said(n)}
      {(n.is === "assumed" || n.is === "unknown") && <span className="sr-only"> ({STAND[n.is].toLowerCase()})</span>}
    </span>
  );
}
// The look a stretch of money has, by what it stands on.
export const strip = (n: Num): string => (n.is === "counted" || n.is === "set" ? "lab-measured" : n.is === "assumed" ? "lab-guess" : n.is === "projected" ? "lab-need" : "lab-unknown");

const numOf = (p: Part, id: string): Num | undefined => p.nums.find((n) => n.id === id);

// People stand together as a seed head does, the tightest way there is.
const MOST_DOTS = 180;
// `round`: how far out they start, when something stands in the middle of them.
export function Crowd({ n, size, hollow = false, round = 0 }: { n: number; size: number; hollow?: boolean; round?: number }) {
  const per = Math.max(1, Math.ceil(n / MOST_DOTS));
  const dots = Math.ceil(n / per);
  const wide = (size / 2) ** 2;
  const step = Math.min(4.2, Math.sqrt(Math.max(1, wide - round ** 2) / Math.max(1, dots)));
  return (
    <svg viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} width={size} height={size} aria-hidden="true" className="block overflow-visible">
      {n === 0 ? (
        <circle r={round ? round + 2 : size / 5} fill="none" strokeDasharray="3 4" className="stroke-muted-foreground/60" />
      ) : (
        Array.from({ length: dots }, (_, i) => {
          const [a, d] = [i * 2.39996, Math.sqrt(round ** 2 + (i + 0.5) * step ** 2)];
          return <circle key={i} cx={Math.cos(a) * d} cy={Math.sin(a) * d} r={step * 0.44} fill={hollow ? "none" : "var(--ink)"} stroke={hollow ? "var(--selection)" : undefined} />;
        })
      )}
    </svg>
  );
}

export function Tag({ children, filled = false, fresh = false }: { children: ReactNode; filled?: boolean; fresh?: boolean }) {
  return (
    <span className="relative block size-full -rotate-4 drop-shadow-md">
      <svg viewBox="0 0 128 74" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
        <path d="M24 1H114Q127 1 127 14V60Q127 73 114 73H24Q18 73 14 68L3 44Q0 37 3 30L14 6Q18 1 24 1Z" fill={filled ? "var(--ink)" : "var(--background)"} className={fresh ? "stroke-selection" : ""} strokeWidth={fresh ? 2 : 0} strokeDasharray="5 4" />
        <circle cx="17" cy="37" r="4" className="fill-canvas" />
      </svg>
      <span className={cn("absolute inset-0 grid place-items-center pl-5 text-2xl font-medium tracking-tight", filled ? "text-background" : "text-(--ink)")}>{children}</span>
    </span>
  );
}

const Card = ({ children, className }: { children: ReactNode; className?: string }) => <span className={cn("flex size-full flex-col rounded-panel bg-background px-4 py-3 text-left shadow-card", className)}>{children}</span>;
const Dot = ({ p }: { p: Part }) => <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", p.state === "on" ? "bg-success" : "bg-border")} />;

interface FaceProps {
  p: Part;
  m: Model;
  lens: string;
  slot: Slot;
  projected: Projected | null;
}
function Face({ p, m, lens, slot, projected }: FaceProps) {
  const came = numOf(p, "came");
  if (p.kind === "who") return <span className={cn("grid size-full place-items-center rounded-tile px-2 text-center text-sm font-medium text-balance", p.state === "gap" && "border border-dashed border-muted-foreground/50 text-muted-foreground")}>{p.name}</span>;
  if (p.kind === "way") {
    // Where they come from stands in the middle, and they stand round it.
    const place = p.uses[0] ?? (/^[\w-]+(\.[\w-]+)+$/.test(p.name) ? { brand: null, name: p.name } : null);
    const size = place ? 86 : Math.min(86, 34 + Math.sqrt(came?.v ?? 0) * 6);
    return (
      <span className="flex size-full flex-col items-center justify-end gap-1 pb-1 text-center">
        <span className="relative grid flex-1 place-items-center"><Crowd n={came?.v ?? 0} size={size} round={place ? 25 : 0} />{place && <LogoTile brand={place.brand} name={place.name} className="absolute" />}</span>
        <span className="text-sm leading-tight font-medium">{came && <N n={came} />}</span>
        <span className="line-clamp-1 text-xs text-muted-foreground">{p.name}</span>
      </span>
    );
  }
  if (p.kind === "offer")
    return (
      <span className={cn("flex size-full flex-col rounded-panel p-4 text-left shadow-card", p.state === "gap" ? "border border-dashed border-muted-foreground/50 bg-background text-muted-foreground" : "bg-(--ink) text-background")}>
        <span className={cn(slot.h < 200 ? (p.uses.length ? "line-clamp-3" : "line-clamp-4") : "line-clamp-5", "text-2xl leading-tight font-medium tracking-tight text-pretty")}>{p.name}</span>
        <LogoRow uses={p.uses} most={slot.w < 180 ? 2 : 3} className="mt-auto pt-2" />
      </span>
    );
  if (p.kind === "price") {
    const t = projected?.tweak.of === "price" ? projected.tweak : null;
    return (
      <>
        <Tag><N n={numOf(p, "price") ?? { v: null, unit: m.unit, is: "unknown", from: "" }} /></Tag>
        {t && <span className="lab-rise absolute top-3 right-full mr-1 block size-full md:top-2 md:right-auto md:left-full md:mr-0 md:ml-1"><Tag fresh><span className="text-selection-ink">{cash(t.now, m.unit)}</span></Tag></span>}
      </>
    );
  }
  if (p.kind === "money") {
    const line = (id: string) => m.money.lines.find((l) => l.id === id)?.num ?? { v: null, unit: m.unit, is: "unknown" as const, from: "" };
    const sold = m.money.sold.v ?? 0;
    if (lens === "money")
      return (
        <span className="flex size-full flex-col overflow-hidden rounded-tile bg-background text-left shadow-card">
          <span className={cn("h-3 shrink-0", strip(line("in")))} />
          <span className="flex flex-1 items-center justify-between gap-3 px-4">
            <span><span className="block text-sm font-medium">Came in</span><span className="block text-xs text-muted-foreground">{m.money.lines[0]?.says}</span></span>
            <N n={line("in")} className="text-2xl font-medium tracking-tight" />
          </span>
        </span>
      );
    return (
      <span className="flex size-full flex-col items-start justify-center gap-1.5 px-1 text-left">
        {/* Dashed: it can take the money, and none of this was read from it. */}
        <span className="flex items-center gap-2.5"><N n={line("in")} className="text-4xl font-medium tracking-tight" />{p.uses.slice(0, 2).map((u) => <LogoTile key={u.name} brand={u.brand} name={u.name} gap={!u.read} />)}</span>
        <span className="text-sm text-muted-foreground">{line("in").v === null ? "No payment counted yet" : `${count(sold)} ${sold === 1 ? "sale" : "sales"} in ${m.money.span} days`}</span>
        {sold > 0 && <span aria-hidden="true" className="flex max-w-56 flex-wrap gap-1 py-1">{Array.from({ length: Math.min(sold, 48) }, (_, i) => <span key={i} className="size-2.5 rounded-full bg-(--ink)" />)}</span>}
        <span className="text-sm"><N n={line("left")} className="font-medium" /> <span className="text-muted-foreground">left after costs</span></span>
        {projected && <span className="text-sm text-selection-ink"><N n={projected.now.in} className="font-medium" /> would come in{projected.now.left.v !== null && <>, <N n={projected.now.left} className="font-medium" /> left</>}</span>}
      </span>
    );
  }
  if (p.kind === "make") {
    const [each, sold] = [numOf(p, "make"), numOf(p, "sold")];
    if (lens === "money") {
      const all = m.money.lines.find((l) => l.id === "make");
      return <Block label="Making it" n={all?.num} says={each?.v === null ? "What does one cost you? Tell me" : (all?.says ?? "")} />;
    }
    return (
      <Card className={cn("justify-center gap-1", p.state === "gap" && "border border-dashed border-muted-foreground/50 shadow-none")}>
        <span className="flex items-baseline justify-between gap-2 text-sm font-medium"><span>Making it</span>{each && <span><N n={each} /> each</span>}</span>
        <span className="text-xs text-muted-foreground">{each?.v === null ? "Say what one costs you" : `${said(sold ?? m.money.sold)} made in ${m.money.span} days`}</span>
      </Card>
    );
  }
  if (p.kind === "limit" || p.kind === "needs") {
    const most = numOf(p, "most");
    const used = most?.v ? Math.min(1, (m.money.sold.v ?? 0) / most.v) : null;
    return (
      <Card className="justify-center gap-1.5">
        <span className="flex items-baseline justify-between gap-2 text-sm"><span className="truncate font-medium">{p.name}</span>{most && <span className="shrink-0 text-xs text-muted-foreground">of <N n={most} /></span>}</span>
        {used === null ? <span className="text-xs text-muted-foreground">It stops without this</span> : <span className="h-2 overflow-hidden rounded-full ring-1 ring-border"><span className="block h-full rounded-full bg-(--ink)" style={{ width: `${Math.max(3, used * 100)}%` }} /></span>}
      </Card>
    );
  }
  const [inn, got, share] = [numOf(p, "in"), numOf(p, "won"), numOf(p, "share")];
  const sells = numOf(p, "made") !== undefined;
  return (
    <Card className={cn("justify-between gap-1", p.state === "idea" && "border border-dashed border-muted-foreground/50 shadow-none", p.state === "off" && "bg-muted shadow-none")}>
      <span className="flex items-center gap-2">
        <Dot p={p} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</span>
        <LogoRow uses={p.uses} most={3} />
      </span>
      {lens === "rules" ? (
        <span className="line-clamp-6 flex-1 pt-1 text-sm text-muted-foreground">{p.may}</span>
      ) : p.state === "idea" ? (
        <span className="text-xs text-muted-foreground">Drawn, and never turned on</span>
      ) : (
        <>
          <span className="h-2 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-(--ink)" style={{ width: `${share?.v ?? 0}%` }} /></span>
          <span className="flex justify-between text-xs text-muted-foreground">
            <span>{inn && said(inn)} in</span>
            {slot.w > 180 && p.of.length > 0 && <span>{p.of.length} together</span>}
            <span>{got && said(got)} {sells ? "paid" : "answered"}</span>
          </span>
        </>
      )}
    </Card>
  );
}

// A stretch of the bar the money makes.
export function Block({ label, n, says }: { label: string; n: Num | undefined; says: string }) {
  return (
    <span className="flex size-full flex-col overflow-hidden rounded-tile bg-background text-left shadow-card">
      {n && <span className={cn("h-3 shrink-0", n.is === "unknown" ? "border-b border-dashed border-muted-foreground/60" : strip(n))} />}
      <span className="flex flex-1 flex-col justify-center gap-0.5 px-4">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="text-sm font-medium">{label}</span>{n && <N n={n} className="text-base font-medium" />}</span>
        <span className="line-clamp-2 text-xs text-muted-foreground">{says}</span>
      </span>
    </span>
  );
}

interface NodeProps {
  p: Part;
  m: Model;
  slot: Slot;
  lens: string;
  projected: Projected | null;
  picked: boolean;
  faint: boolean;
  // What it's holding back, or something that's ready on it.
  holds: boolean;
  ready: boolean;
  still: boolean;
  onPick: () => void;
}
export function PartNode({ p, m, slot, lens, projected, picked, faint, holds, ready, still, onPick }: NodeProps) {
  const waits = numOf(p, "waits");
  const card = p.kind !== "way" && p.kind !== "who" && p.kind !== "money";
  const words = [p.name, p.says, ...p.nums.map((n) => `${n.label}: ${said(n)}${n.is === "counted" || n.is === "set" ? "" : `, ${STAND[n.is].toLowerCase()}`}`), ...(p.uses.length ? [`With ${p.uses.map((u) => `${u.name}${p.kind === "money" && !u.read ? ", which nothing was read from" : ""}`).join(", ")}`] : []), ...(holds ? ["This is what holds it back"] : []), ...(ready ? ["Something is ready here"] : [])].join(". ");
  return (
    <motion.button
      type="button"
      data-part={p.id}
      aria-description={words}
      aria-pressed={picked}
      onClick={onPick}
      className={cn(
        "absolute top-0 left-0 cursor-pointer outline-none select-none",
        card || lens === "money" ? "rounded-panel" : "rounded-tile hover:bg-background/60",
        p.kind === "price" ? "z-card-selected" : "z-raised",
        holds && p.kind !== "price" && "ring-2 ring-warning ring-offset-3 ring-offset-canvas",
        faint && "stepped-back",
        picked && "ring-2 ring-selection ring-offset-3 ring-offset-canvas",
        "focus-visible:ring-2 focus-visible:ring-selection focus-visible:ring-offset-3 focus-visible:ring-offset-canvas",
      )}
      initial={{ x: slot.x, y: slot.y + (still ? 0 : 12), width: slot.w, height: slot.h, opacity: 0 }}
      animate={{ x: slot.x, y: slot.y, width: slot.w, height: slot.h, opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: still ? 0 : 0.18 } }}
      transition={still ? { duration: 0 } : SPRING}
    >
      {p.of.length > 1 && card && <span aria-hidden="true" className="absolute inset-x-2 -bottom-1.5 -z-1 h-8 rounded-panel bg-background shadow-card" />}
      <Face p={p} m={m} lens={lens} slot={slot} projected={projected} />
      {(ready || (waits && lens === "whole")) && <span aria-hidden="true" className={cn("absolute -top-2.5 right-3 rounded-full px-2 py-0.5 text-xs font-medium text-background", ready ? "bg-selection-ink" : "bg-foreground")}>{ready ? "Ready" : `${said(waits as Num)} ${waits?.v === 1 ? "waits" : "wait"} for you`}</span>}
    </motion.button>
  );
}
