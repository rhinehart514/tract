// The panels around the canvas, after pen.dev. Left: the GTMs in this product's file (its
// pages) and the layers of the open one, cards grouped by the frame they sit in. Right, on an
// open card: how it looks (its shape), which part of the go-to-market it's in (its area) and
// its picture, above the rest of the card.

import { localDay } from "@core/dates.ts";
import { chanceShort, isAmount, paceOf } from "@core/bet.ts";
import { Check, ChevronRight, CircleDot, CircleHelp, Copy, FileText, Frame, GitBranch, GitPullRequest, Hash, Lightbulb, MessageCircleReply, MessageSquareQuote, MoreHorizontal, PenLine, Plus, Rocket, Settings2, Trash2, TriangleAlert, Users } from "@/components/ui/icons";
import { useState } from "react";
import { AREA_LABEL, SHAPE_LABEL, areaOf, frameOf, shapeOf } from "@core/shapes.ts";
import { AREAS, SHAPES, type Area, type ArchNode, type Architecture, type GateItem, type GateKind, type PageInfo, type Shape, type Workspace } from "@core/types.ts";
import { daysTo, dueWords, Ring } from "@/components/patterns/Bet";
import { Button } from "@/components/ui/button";
import { Face } from "@/components/ui/face";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { cn, plural } from "@/lib/utils";
import { AREA_BG } from "../story/StoryCard";
import { unquote } from "@core/claimtext.ts";
import { shortOf, whoOf } from "../Gate";

const ROW = "flex h-7 w-full items-center gap-2 rounded-item px-2 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-selection";

function Heading({ children, action }: { children: string; action?: React.ReactNode }) {
  return (
    <div className="flex h-8 items-center justify-between pr-1 pl-2">
      <h2 className="text-xs font-medium text-muted-foreground">{children}</h2>
      {action}
    </div>
  );
}

// Main and the branches in the file. Opening one makes its board the one everything works on.
export function PagesList({ ws, onChanged, onError, onCompare, onOpened }: { ws: Workspace; onChanged: () => void; onError: (m: string) => void; onCompare?: () => void; onOpened?: () => void }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const run = (p: Promise<unknown>) => void p.then(onChanged, (e: Error) => onError(e.message));
  return (
    <section aria-label="Branch list" className="px-2 pt-2 pb-3">
      <Heading
        action={
          <span className="flex items-center gap-1">
          {onCompare && ws.pages.length > 1 && (
            <button type="button" onClick={onCompare} className="h-6 rounded-item px-1.5 text-xs text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
              Compare
            </button>
          )}
          <Menu>
            <Tooltip label="New branch">
              <MenuTrigger render={<Button variant="ghost" size="icon" className="size-6 rounded-item text-muted-foreground" aria-label="New branch" />}>
                <Plus className="size-3.5" />
              </MenuTrigger>
            </Tooltip>
            <MenuContent>
              <MenuItem onClick={() => void api.addPage(ws.product, "New branch", false).then((w) => {
                    onChanged();
                    setRenaming(w.page);
                  }, (e: Error) => onError(e.message))}>
                <FileText /> Blank branch
              </MenuItem>
              <MenuItem onClick={() => void api.addPage(ws.product, `${ws.pages.find((p) => p.id === ws.page)?.name ?? "Main"} copy`, true).then((w) => {
                    onChanged();
                    setRenaming(w.page);
                  }, (e: Error) => onError(e.message))}>
                <Copy /> Copy of this one
              </MenuItem>
            </MenuContent>
          </Menu>
          </span>
        }
      >
        Branches
      </Heading>
      <ul className="space-y-px">
        {ws.pages.map((p) => {
          const open = p.id === ws.page;
          return (
            <li key={p.id} className="group relative">
              {renaming === p.id ? (
                <input
                  autoFocus
                  defaultValue={p.name}
                  aria-label="Branch name"
                    onFocus={(e) => e.currentTarget.select()}
                  className="h-7 w-full rounded-item bg-background px-2 text-[13px] ring-1 ring-selection outline-none"
                  onBlur={(e) => {
                    const v = e.currentTarget.value.trim();
                    setRenaming(null);
                    if (v && v !== p.name) run(api.renamePage(ws.product, p.id, v));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "Escape") setRenaming(null);
                  }}
                />
              ) : (
                <button
                  type="button"
                  aria-current={open ? "page" : undefined}
                  aria-label={`${p.name}, ${betLine(p.bet, p.cards)}`}
                  onClick={() => {
                    if (open) return;
                    onOpened?.();
                    run(api.openPage(ws.product, p.id));
                  }}
                  onDoubleClick={() => setRenaming(p.id)}
                  className={cn("flex w-full items-center gap-2.5 rounded-[10px] py-2 pr-8 pl-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-selection", open ? "bg-muted" : "hover:bg-muted/60")}
                >
                  <GtmRing bet={p.bet} />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[13px]", open ? "font-medium text-foreground" : "text-foreground/80")}>{p.name}</span>
                    <span className={cn("block truncate text-[11.5px]", soon(p.bet) ? "text-warning" : "text-muted-foreground")}>{betLine(p.bet, p.cards)}</span>
                  </span>
                </button>
              )}
              {renaming !== p.id && (
                <Menu>
                  <MenuTrigger render={<Button variant="ghost" size="icon" className="absolute top-0.5 right-0.5 size-6 rounded-item text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100" aria-label={`More for ${p.name}`} />}>
                    <MoreHorizontal className="size-3.5" />
                  </MenuTrigger>
                  <MenuContent>
                    <MenuItem onClick={() => setRenaming(p.id)}>Rename</MenuItem>
                    <MenuSeparator />
                    <MenuItem disabled={ws.pages.length < 2} onClick={() => run(api.removePage(ws.product, p.id))} className="text-destructive">
                      <Trash2 /> Delete branch
                    </MenuItem>
                  </MenuContent>
                </Menu>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// A GTM's ring: its bet's count against its target; red once killed, empty with no bet.
function GtmRing({ bet }: { bet: PageInfo["bet"] }) {
  const v = bet?.of ? (bet.n ?? 0) / bet.of : 0;
  return <Ring value={v} size={28} stroke={3} tone={bet?.stage === "killed" ? "dead" : "ink"} label={bet?.of ? `${bet.n ?? 0} of ${bet.of}` : "No prediction yet"} />;
}
const soon = (bet: PageInfo["bet"]): boolean => {
  const d = daysTo(bet?.by ?? "");
  return bet?.stage === "testing" && d !== null && d <= 7;
};
// "3 of 10 paid · 6d left", "Killed", or how many cards it has when there's no bet yet.
const betLine = (bet: PageInfo["bet"], cards: number): string => {
  if (!bet) return `No prediction yet · ${plural(cards, "card")}`;
  if (bet.stage === "killed") return "Killed";
  if (bet.stage === "scaling") return "Scaling";
  // Nothing has counted it yet: say so, never a 0 nobody counted.
  if (bet.n === null && !bet.tally.length) return ["Nothing counted yet", dueWords(daysTo(bet.by))].filter(Boolean).join(" · ");
  const count = bet.of ? `${bet.n ?? 0} of ${bet.of}${bet.per ? " a week" : ""}` : "Testing";
  const due = dueWords(daysTo(bet.by));
  const p = paceOf({ n: bet.n ?? 0, of: bet.of, start: bet.start, by: bet.by, amount: isAmount({ pass: bet.pass }), per: bet.per ?? null, weeks: bet.n !== null ? [bet.n] : [] }, localDay());
  const pace = p.verdict === "passed" ? "passed" : (chanceShort(p) ?? (p.verdict === "early" ? "too early to tell" : ""));
  return [count, pace, due].filter(Boolean).join(" · ");
};

export const GATE_ICON: Record<GateKind, typeof CircleDot> = { call: CircleDot, bet: PenLine, count: Hash, copy: FileText, fact: CircleHelp, alert: TriangleAlert, ship: Rocket, asked: Users, find: MessageSquareQuote, proposal: GitPullRequest, change: GitBranch, advice: Lightbulb, setup: Settings2, person: MessageCircleReply };

// What waits on you, each in a few words, pointing at what it's about. Opening one shows it in the right panel.
// `cleared`: the last one that left the list, so a decision you just made reads as done even when another takes its place.
export function InboxList({ items, open, onOpen, cleared = null }: { items: GateItem[]; cleared?: GateItem | null; open: string | null; onOpen: (item: GateItem) => void }) {
  return (
    <section aria-label="Waiting on you" className="px-2 pt-2 pb-1">
      <Heading>{`Waiting on you${items.length ? ` · ${items.length}` : ""}`}</Heading>
      {items.length === 0 ? (
        <p className="px-2 text-xs text-muted-foreground">Nothing waits on you.</p>
      ) : (
        <ul className="space-y-px">
          {items.map((t) => {
            const Icon = GATE_ICON[t.kind];
            const who = whoOf(t);
            const on = open === t.id;
            return (
              <li key={t.id}>
                <button type="button" aria-pressed={on} onClick={() => onOpen(t)} className={cn("flex w-full items-start gap-2.5 rounded-[10px] px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-selection", on ? "bg-selection/10" : "hover:bg-muted/60")}>
                  {who ? <Face name={who} size="sm" className="-mx-[3px] -my-px" /> : <Icon className={cn("mt-0.5 size-3.5 shrink-0", t.kind === "alert" || (t.kind === "fact" && !/^Is this true/.test(t.title)) ? "text-destructive" : t.kind === "call" || t.kind === "fact" ? "text-warning" : "text-muted-foreground")} aria-hidden="true" />}
                  {/* A few words a row; the full wording and its detail open in the panel. */}
                  <span className="min-w-0 flex-1 truncate text-[12.5px] leading-snug text-foreground">{shortOf(t)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <Cleared item={cleared} />
    </section>
  );
}

// The decision that just left the list, by name.
export function Cleared({ item }: { item: GateItem | null }) {
  return (
    <p role="status" className={cn(item && "flex items-center gap-2.5 px-2 py-1.5 text-xs text-muted-foreground")}>
      {item && (
        <>
          <Check className="size-3.5 shrink-0 text-success" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">Cleared: {shortOf(item)}</span>
        </>
      )}
    </p>
  );
}
// Which decision left the list last, on this product and branch. One that comes back (Undo) isn't cleared.
export function useCleared(scope: string, items: GateItem[]): GateItem | null {
  const [seen, setSeen] = useState<{ scope: string; items: GateItem[]; cleared: GateItem | null }>({ scope, items, cleared: null });
  const same = seen.items.length === items.length && seen.items.every((t, i) => t.id === items[i]?.id);
  if (seen.scope !== scope) setSeen({ scope, items, cleared: null });
  else if (!same) {
    const here = new Set(items.map((t) => t.id));
    const left = seen.items.find((t) => !here.has(t.id));
    setSeen({ scope, items, cleared: left ?? (seen.cleared && here.has(seen.cleared.id) ? null : seen.cleared) });
  }
  return seen.scope === scope ? seen.cleared : null;
}

// The open GTM's layers: each frame with the cards inside it, then the cards in no frame.
export function LayersList({ arch, selected, onSelect }: { arch: Architecture; selected: string[]; onSelect: (ids: string[]) => void }) {
  const frames = arch.frames ?? [];
  const groups = new Map<string | null, ArchNode[]>();
  for (const n of arch.nodes) {
    const f = frameOf(n.at, frames)?.id ?? null;
    groups.set(f, [...(groups.get(f) ?? []), n]);
  }
  const row = (n: ArchNode, indent: boolean) => {
    const on = selected.includes(n.id);
    const area = areaOf(n);
    return (
      <li key={n.id}>
        <button type="button" aria-pressed={on} aria-label={`Layer: ${n.label}`} onClick={(e) => onSelect(e.shiftKey ? (on ? selected.filter((x) => x !== n.id) : [...selected, n.id]) : [n.id])} className={cn(ROW, indent && "pl-6", on ? "bg-selection/12 text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
          <span className={cn("size-1.5 shrink-0 rounded-full", area ? AREA_BG[area] : "bg-border")} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate" title={`${n.label} · ${SHAPE_LABEL[shapeOf(n)]}`}>
            {n.label}
          </span>
        </button>
      </li>
    );
  };
  const loose = groups.get(null) ?? [];
  return (
    <section aria-label="Layers" className="px-2 pt-2 pb-3">
      <Heading>Layers</Heading>
      {arch.nodes.length === 0 ? (
        <p className="px-2 text-xs text-muted-foreground">Nothing on this branch yet.</p>
      ) : (
        <ul className="space-y-px">
          {frames.map((f) => (
            <li key={f.id}>
              <span className={cn(ROW, "font-medium text-foreground")}>
                <Frame className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{f.label}</span>
              </span>
              <ul className="space-y-px">{(groups.get(f.id) ?? []).map((n) => row(n, true))}</ul>
            </li>
          ))}
          {loose.map((n) => row(n, false))}
        </ul>
      )}
    </section>
  );
}

// How the open card looks and where it belongs, folded under "Style" at the foot of the card panel
// (above Delete):
// it's rarely what you came for. "Auto" follows what the card says and its kind.
export function CardLook({ node, onChange }: { node: ArchNode; onChange: (change: Partial<ArchNode>, said: string) => void }) {
  const shape = shapeOf(node);
  const area = areaOf(node);
  const [image, setImage] = useState(node.image ?? "");
  const [seen, setSeen] = useState(node.id);
  if (seen !== node.id) {
    setSeen(node.id);
    setImage(node.image ?? "");
  }
  return (
    <details className="group">
      <summary className="flex h-7 cursor-pointer list-none items-center gap-1.5 rounded-item text-xs font-medium text-muted-foreground outline-none select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3.5 transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
        Style
        <span className="font-normal">· {[SHAPE_LABEL[shape], area && AREA_LABEL[area]].filter(Boolean).join(", ")}</span>
      </summary>
      <section aria-label="How it looks" className="space-y-4 pt-3">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium text-muted-foreground">Shape</h3>
            {node.shape && (
              <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => onChange({ shape: undefined }, `“${unquote(node.label)}” looks like its words again`)}>
                Auto
              </button>
            )}
          </div>
          <div className="grid grid-cols-5 gap-1" role="radiogroup" aria-label="Shape">
            {SHAPES.map((s: Shape) => (
              <Tooltip key={s} label={SHAPE_LABEL[s]}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={s === shape}
                  aria-label={SHAPE_LABEL[s]}
                  onClick={() => s !== shape && onChange({ shape: s }, `“${unquote(node.label)}” is now a ${SHAPE_LABEL[s].toLowerCase()}`)}
                  className={cn("grid h-9 place-items-center rounded-item outline-none focus-visible:ring-2 focus-visible:ring-selection", s === shape ? "bg-background shadow-card ring-1 ring-selection" : "bg-muted hover:bg-muted/60")}
                >
                  <ShapeMini shape={s} on={s === shape} />
                </button>
              </Tooltip>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <h3 className="text-xs font-medium text-muted-foreground">Area</h3>
          <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Area">
            {AREAS.map((a: Area) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={a === area}
                onClick={() => a !== area && onChange({ area: a }, `“${unquote(node.label)}” moved to ${AREA_LABEL[a]}`)}
                className={cn("flex h-6 items-center gap-1.5 rounded-[6px] px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-selection", a === area ? cn(AREA_BG[a], "font-medium text-foreground") : "text-muted-foreground hover:bg-muted")}
              >
                {a !== area && <span className={cn("size-1.5 rounded-full", AREA_BG[a])} aria-hidden="true" />}
                {AREA_LABEL[a]}
              </button>
            ))}
          </div>
        </div>
        <label className="block space-y-2">
          <span className="block text-xs font-medium text-muted-foreground">Picture</span>
          <input
            value={image}
            onChange={(e) => setImage(e.target.value)}
            onBlur={() => {
              const v = image.trim();
              if (v !== (node.image ?? "")) onChange({ image: v || undefined }, v ? `Gave “${unquote(node.label)}” a picture` : `Took the picture off “${unquote(node.label)}”`);
            }}
            placeholder="A face, a logo or a screenshot (image link)"
            className="h-8 w-full rounded-item bg-surface px-2.5 text-[13px] ring-1 ring-border outline-none placeholder:text-muted-foreground focus:ring-selection"
          />
        </label>
      </section>
    </details>
  );
}

// A shape, drawn small, for the picker.
function ShapeMini({ shape, on }: { shape: Shape; on: boolean }) {
  const ink = on ? "bg-foreground" : "bg-muted-foreground/60";
  const line = on ? "border-foreground" : "border-muted-foreground/60";
  switch (shape) {
    case "entity":
      return <span className={cn("h-2.5 w-7 rounded-full", ink)} />;
    case "quote":
      return <span className={cn("h-3.5 w-6 rounded-[6px_6px_6px_1px]", ink)} />;
    case "page":
      return <span className={cn("h-4 w-6 rounded-[2px] border-[1.5px] border-t-[3px]", line)} />;
    case "metric":
      return <span className={cn("text-[11px] font-semibold", on ? "text-foreground" : "text-muted-foreground")}>$9</span>;
    case "bet":
      return <span className={cn("h-[3px] w-6 rounded-full", ink)} />;
    case "statement":
      return <span className={cn("text-[11px] font-semibold", on ? "text-foreground" : "text-muted-foreground")}>Aa</span>;
    case "stage":
      return (
        <span className="flex gap-px">
          {[0, 1, 2].map((i) => (
            <span key={i} className={cn("h-2 w-2", i === 1 ? ink : "bg-muted-foreground/25")} />
          ))}
        </span>
      );
    case "channel":
      return <span className={cn("size-4 rounded-full border-[1.5px]", line)} />;
    case "container":
      return <span className={cn("h-4 w-6 rounded-[3px] border border-dashed", line)} />;
    case "note":
      return <span className={cn("h-4 w-4 rounded-[1px_1px_1px_5px]", on ? "bg-(--note-ink)" : "bg-(--note)")} />;
  }
}
