// The whole product, drawn. What stands in front is what the product is: its pages with their visits, the
// work its AI does either side of one line, both, or neither. Everything else it's made of is under that,
// the same for all of them, and every tile stays where it is whatever happens to it.

import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { isOurs, type Piece } from "@core/picture.ts";
import { stateOf, type Facts, type StateId, type Whole } from "@core/picturefacts.ts";
import type { ShapeId } from "@core/shape.ts";
import type { Touches } from "@core/touches.ts";
import { inked } from "@/lib/ink";
import { cn } from "@/lib/utils";
import { Tag, type Move } from "../Coders";
import { linesOf, PHONE, ROOMY, SMALL, tiedTo, tileOf, type Line } from "./places";
import "./layout.css";
import { Street } from "./Street";
import { Rest, Tile, type Lit } from "./Tile";
import { Work } from "./Work";
import type { Coder } from "../usePicture";

const SAYS: Record<Line["id"], string> = { pages: "", more: "More pages", checks: "Where a person checks", steps: "Where it uses AI", work: "What makes it work", keep: "What it stores, and runs by itself", service: "Outside services it uses" };
const across = (n: number): CSSProperties => {
  const style: CSSProperties & { "--across": number } = { "--across": n };
  return style;
};
export interface LayoutProps {
  space: string;
  name: string;
  pieces: readonly Piece[];
  facts: Readonly<Record<string, Facts>>;
  whole: Whole | null;
  coders: readonly Coder[];
  move: Move;
  // Only the ones like this, and what the typed words touch.
  only: StateId | null;
  touches: Touches | null;
  size: "phone" | "small" | "roomy";
  shape: ShapeId;
  // Said about the product as a whole, for the layout to find a place for.
  slots: { people: ReactNode; visits: ReactNode; money: ReactNode };
  onOpen: (key: string) => void;
  // Everything there was no room for, under one name.
  onRest: (name: string, pieces: readonly Piece[]) => void;
  // Null while the captain is on it: its place says that instead.
  onConnect: (() => void) | null;
}
export function Picture({ space, name, pieces, facts, whole, coders, move, only, touches, size, shape, slots, onOpen, onRest, onConnect }: LayoutProps) {
  const phone = size === "phone";
  const left = (slots.people || slots.visits) && <>{slots.people}{slots.visits}</>;
  const right = slots.money;
  const lines = useMemo(() => linesOf(pieces, phone ? PHONE : size === "small" ? SMALL : ROOMY, shape), [pieces, phone, size, shape]);
  const pages = lines.find((l) => l.id === "pages")?.shown ?? [];
  const [point, setPoint] = useState<string | null>(null);
  const tied = useMemo(() => (point ? tiedTo(pieces, point) : null), [pieces, point]);
  const lit = (p: Piece): Lit => {
    if (touches?.on.length) return touches.on.includes(p) ? "on" : touches.may.includes(p) ? "may" : "off";
    if (only) return isOurs(p) && stateOf(facts[p.key]) === only ? undefined : "off";
    return undefined;
  };
  const restLit = (l: Line): Lit => ((all) => (all.every((x) => x === "off") ? "off" : all.includes("on") ? "on" : all.includes("may") ? "may" : undefined))(l.rest.map(lit));
  // Where a person is known to check, and not only likely to.
  const sure = useMemo(() => new Set(pieces.filter((p) => p.is === "review" && p.ai?.sure).map((p) => p.key)), [pieces]);
  const tagsOn = (key: string): ReactNode => {
    const its = coders.filter((c) => c.on?.key && tileOf(lines, c.on.key) === key);
    return its.length ? its.map((c) => <Tag key={c.at} coder={c} pieces={pieces} move={move} brief={phone || its.length > 1} />) : null;
  };
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  // Only once it rests on one, so a hand going across doesn't set everything off.
  const pointAt = (key: string) => (on: boolean) => {
    window.clearTimeout(timer.current);
    if (phone) return;
    timer.current = window.setTimeout(() => setPoint(on ? key : null), on ? 140 : 60);
  };
  // One stop for Tab, and the arrows go to whatever is next that way.
  const [stop, setStop] = useState<string | null>(null);
  const first = pages[0]?.key ?? lines.find((l) => l.shown.length)?.shown[0]?.key ?? null;
  const tabFor = (key: string) => ((stop ?? first) === key ? 0 : -1);
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const from = (e.target as HTMLElement).closest<HTMLElement>("[data-piece],[data-rest]");
    if (!way || !from || !box.current) return;
    e.preventDefault();
    const mid = (el: HTMLElement) => ((r) => [r.left + r.width / 2, r.top + r.height / 2] as const)(el.getBoundingClientRect());
    const [x, y] = mid(from);
    let best: HTMLElement | null = null;
    let least = Infinity;
    for (const el of box.current.querySelectorAll<HTMLElement>("[data-piece],[data-rest]")) {
      const [a, b] = mid(el);
      const along = (a - x) * (way[0] ?? 0) + (b - y) * (way[1] ?? 0);
      const off = Math.abs((a - x) * (way[1] ?? 0)) + Math.abs((b - y) * (way[0] ?? 0));
      if (el === from || along <= 4) continue;
      const d = along + off * 2.5;
      if (d < least) [least, best] = [d, el];
    }
    if (!best) return;
    setStop(best.dataset.piece ?? null);
    best.focus();
  };
  const tile = (p: Piece) => <Tile key={p.key} piece={p} product={name} facts={facts[p.key]} lit={lit(p)} pages={pages} tags={tagsOn(p.key)} checked={p.on.some((k) => sure.has(k))} tab={tabFor(p.key)} onOpen={() => onOpen(p.key)} onPoint={pointAt(p.key)} />;
  const tiles = (l: Line) => (
    <div className="wp-tiles h-full" style={across(l.across)}>
      {l.shown.map(tile)}
      {l.rest.length > 0 && <Rest pieces={l.rest} facts={facts} lit={restLit(l)} tags={tagsOn(`more:${l.id}`)} tab={0} onOpen={() => onRest(l.id === "more" && !pages.length ? "Its pages" : SAYS[l.id] || "More pages", l.rest)} />}
    </div>
  );
  const ties = point && tied?.size ? <Ties key={point} box={box} from={point} to={tied} lines={lines} /> : null;
  const style = inked(space);
  const street = pages.length > 0 && <Street pages={pages} facts={facts} known={whole?.visits ?? false} down={phone} onConnect={onConnect} />;
  const works = shape === "work" || shape === "both";
  const behind = lines.filter((l) => l.id !== "pages" && !(works && (l.id === "checks" || l.id === "steps")));
  const [checks, steps] = [lines.find((l) => l.id === "checks"), lines.find((l) => l.id === "steps")];
  const work = works && checks && steps && <Work checks={checks} steps={steps} all={pieces} jobs={whole?.jobs ?? []} draw={tiles} />;
  const called = (l: Line) => (l.id === "more" && !pages.length ? "Its pages" : SAYS[l.id]);

  const under = (l: Line) => <section key={l.id} aria-label={called(l)} className="space-y-1"><h2 className="text-xs text-muted-foreground">{called(l)}</h2>{tiles(l)}</section>;
  if (phone)
    return (
      <div ref={box} className="wp space-y-4" style={style} onKeyDown={keys}>
        {(left || right) && <div className={cn("flex items-end justify-between gap-3", !left && "*:text-left!")}>{left}{right}</div>}
        {pages.length > 0 && (
          <div className="grid grid-cols-[minmax(0,1.1fr)_2.25rem_minmax(0,1.6fr)] gap-2">
            <div className="grid auto-rows-[7.5rem] gap-1.5">{pages.map(tile)}</div>
            {/* As long as the pages it goes past, whatever is beside it. */}
            <div className="grid" style={{ height: `${pages.length * 7.5 + (pages.length - 1) * 0.375}rem` }}>{street}</div>
            <div className="space-y-3">{work ? behind.slice(0, 2).map(under) : behind.map(under)}</div>
          </div>
        )}
        {work}
        {(work && pages.length ? behind.slice(2) : pages.length ? [] : behind).map(under)}
      </div>
    );
  const sides = (mid: ReactNode, how: string, own: boolean) => (
    <div className={cn("wp-line", how)}>
      <div className="flex min-w-0 flex-col justify-end gap-3 pb-1">{own && left}</div>
      {mid}
      <div className="flex min-w-0 flex-col justify-end pb-1">{own && right}</div>
    </div>
  );
  return (
    <div ref={box} className="wp relative flex min-h-full flex-col gap-2.5" style={style} onKeyDown={keys}>
      {pages.length > 0 && sides(
        <section aria-label="Pages" className="flex min-w-0 flex-col gap-1.5">
          <div className="min-h-0 flex-1">{tiles(lines[0] as Line)}</div>
          {street}
        </section>, work ? "min-h-48 max-h-64 flex-[3]" : "min-h-52 max-h-72 flex-[3]", true)}
      {work && sides(work, pages.length ? "" : "min-h-60", !pages.length)}
      {!pages.length && !work && (left || right) && sides(<div />, "", true)}
      {behind.map((l) => (
        <section key={l.id} aria-label={called(l)} className={cn("wp-line items-center", l.id !== "service" && "flex-1", shape === "parts" && l.id === "work" && "min-h-40")} style={l.id === "service" ? undefined : { maxHeight: `${Math.ceil((l.shown.length + (l.rest.length ? 1 : 0)) / l.across) * 6}rem` }}>
          <h2 className="text-xs leading-snug text-balance text-muted-foreground">{called(l)}</h2>
          {tiles(l)}
        </section>
      ))}
      {ties}
    </div>
  );
}

// Drawn straight onto the page once the tiles are where they are: it's only a line between two of them.
function Ties({ box, from, to, lines }: { box: React.RefObject<HTMLDivElement | null>; from: string; to: ReadonlySet<string>; lines: readonly Line[] }) {
  const path = useRef<SVGPathElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = el.getBoundingClientRect();
    const at = (key: string) => ((tile) => (tile?.startsWith("more:") ? null : el.querySelector(`[data-piece="${CSS.escape(key)}"]`)?.getBoundingClientRect()))(tileOf(lines, key));
    const a = at(from);
    path.current?.setAttribute("d", a ? [...to].map((k) => {
      const b = at(k);
      if (!b) return "";
      const down = b.top >= a.bottom;
      if (!down && b.bottom > a.top) return "";
      const [x1, y1] = [a.left + a.width / 2 - o.left, (down ? a.bottom : a.top) - o.top];
      const [x2, y2] = [b.left + b.width / 2 - o.left, (down ? b.top : b.bottom) - o.top];
      const m = (y1 + y2) / 2;
      return `M${x1} ${y1}C${x1} ${m} ${x2} ${m} ${x2} ${y2}`;
    }).join("") : "");
  }, [box, from, to, lines]);
  return <svg className="wp-ties" aria-hidden="true"><path ref={path} /></svg>;
}
