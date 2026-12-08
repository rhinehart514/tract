// The panels around the canvas, after pen.dev: the GTMs in this product's file (its pages), the
// Inbox, and the layers of the open one, cards grouped by the frame they sit in.

import { localDay } from "@core/dates.ts";
import { chanceShort, isAmount, paceOf } from "@core/bet.ts";
import { CircleDot, CircleHelp, Copy, FileText, Frame, GitBranch, GitPullRequest, Hash, Lightbulb, MessageSquareQuote, MoreHorizontal, PenLine, Plus, Rocket, Settings2, Split, Trash2, TriangleAlert, Users } from "lucide-react";
import { useState } from "react";
import { frameOf } from "@core/cards.ts";
import type { ArchNode, Architecture, Bet, GateItem, GateKind, PageInfo, Workspace } from "@core/types.ts";
import { daysTo, dueWords, Ring } from "@/components/patterns/Bet";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { cn, plural } from "@/lib/utils";
import { shortOf } from "../Gate";

const ROW = "flex h-7 w-full items-center gap-2 rounded-item px-2 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-selection";

function Heading({ children, action }: { children: string; action?: React.ReactNode }) {
  return (
    <div className="flex h-8 items-center justify-between pr-1 pl-2">
      <h2 className="text-xs font-medium text-muted-foreground">{children}</h2>
      {action}
    </div>
  );
}

// The GTMs in the file. Opening one makes its board the one everything works on.
export function PagesList({ ws, onChanged, onError, onCompare, onOpened }: { ws: Workspace; onChanged: () => void; onError: (m: string) => void; onCompare?: () => void; onOpened?: () => void }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const run = (p: Promise<unknown>) => void p.then(onChanged, (e: Error) => onError(e.message));
  return (
    <section aria-label="GTMs" className="px-2 pt-2 pb-3">
      <Heading
        action={
          <span className="flex items-center gap-1">
          {onCompare && ws.pages.length > 1 && (
            <button type="button" onClick={onCompare} className="h-6 rounded-item px-1.5 text-xs text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
              Compare
            </button>
          )}
          <Menu>
            <Tooltip label="New GTM">
              <MenuTrigger render={<Button variant="ghost" size="icon" className="size-6 rounded-item text-muted-foreground" aria-label="New GTM" />}>
                <Plus className="size-3.5" />
              </MenuTrigger>
            </Tooltip>
            <MenuContent>
              <MenuItem onClick={() => void api.addPage(ws.product, "New GTM", false).then((w) => {
                    onChanged();
                    setRenaming(w.page);
                  }, (e: Error) => onError(e.message))}>
                <FileText /> Blank GTM
              </MenuItem>
              <MenuItem onClick={() => void api.addPage(ws.product, `${ws.pages.find((p) => p.id === ws.page)?.name ?? "GTM"} copy`, true).then((w) => {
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
        GTMs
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
                  aria-label="GTM name"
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
                      <Trash2 /> Delete GTM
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
  return <Ring value={v} size={28} stroke={3} tone={bet?.stage === "killed" ? "dead" : "ink"} label={bet?.of ? `${bet.n ?? 0} of ${bet.of}` : "No bet yet"} />;
}
const soon = (bet: PageInfo["bet"]): boolean => {
  const d = daysTo(bet?.by ?? "");
  return bet?.stage === "testing" && d !== null && d <= 7;
};
// "3 of 10 paid · 6d left", "Killed", or how many cards it has when there's no bet yet.
const betLine = (bet: PageInfo["bet"], cards: number): string => {
  if (!bet) return `No bet yet · ${plural(cards, "card")}`;
  if (bet.stage === "killed") return "Killed";
  if (bet.stage === "scaling") return "Scaling";
  // Nothing has counted it yet: say so, never a 0 nobody counted.
  if (bet.n === null && !bet.tally.length) return ["Not counted", dueWords(daysTo(bet.by))].filter(Boolean).join(" · ");
  const count = bet.of ? `${bet.n ?? 0} of ${bet.of}${bet.per ? " a week" : ""}` : "Testing";
  const due = dueWords(daysTo(bet.by));
  const p = paceOf({ n: bet.n ?? 0, of: bet.of, start: bet.start, by: bet.by, amount: isAmount({ pass: bet.pass }), per: bet.per ?? null, weeks: bet.n !== null ? [bet.n] : [] }, localDay());
  const pace = p.verdict === "passed" ? "passed" : (chanceShort(p) ?? (p.verdict === "early" ? "too early to tell" : ""));
  return [count, pace, due].filter(Boolean).join(" · ");
};

export const GATE_ICON: Record<GateKind, typeof CircleDot> = { call: CircleDot, keep: Split, bet: PenLine, count: Hash, copy: FileText, fact: CircleHelp, alert: TriangleAlert, ship: Rocket, asked: Users, find: MessageSquareQuote, proposal: GitPullRequest, change: GitBranch, advice: Lightbulb, setup: Settings2 };

// What waits on you, each in a few words, pointing at what it's about. Opening one shows it in the right panel.
export function InboxList({ items, bet, open, onOpen }: { items: GateItem[]; bet: Bet | null; open: string | null; onOpen: (item: GateItem) => void }) {
  return (
    <section aria-label="Inbox" className="px-2 pt-2 pb-3">
      <Heading>{`Inbox${items.length ? ` · ${items.length}` : ""}`}</Heading>
      {items.length === 0 ? (
        <p className="px-2 text-xs text-muted-foreground">Nothing waits on you.</p>
      ) : (
        <ul className="space-y-px">
          {items.map((t) => {
            const Icon = GATE_ICON[t.kind];
            const on = open === t.id;
            return (
              <li key={t.id}>
                <button type="button" aria-pressed={on} onClick={() => onOpen(t)} className={cn("flex w-full items-start gap-2.5 rounded-[10px] px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-selection", on ? "bg-selection/10" : "hover:bg-muted/60")}>
                  <Icon className={cn("mt-0.5 size-3.5 shrink-0", t.kind === "alert" || (t.kind === "fact" && !/^Is this true/.test(t.title)) ? "text-destructive" : t.kind === "call" || t.kind === "fact" ? "text-warning" : "text-muted-foreground")} aria-hidden="true" />
                  {/* A few words a row; the full wording and its detail open in the panel. */}
                  <span className="min-w-0 flex-1 truncate text-[12.5px] leading-snug text-foreground">{shortOf(t, bet)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// The open GTM's layers: each frame with the cards inside it, then the cards in no frame.
export function LayersList({ arch, nameOf, selected, onSelect }: { arch: Architecture; nameOf: (n: ArchNode) => string; selected: string[]; onSelect: (ids: string[]) => void }) {
  const frames = arch.frames ?? [];
  const groups = new Map<string | null, ArchNode[]>();
  for (const n of arch.nodes) {
    const f = n.at ? (frameOf({ frames }, n.at)?.id ?? null) : null;
    groups.set(f, [...(groups.get(f) ?? []), n]);
  }
  const row = (n: ArchNode, indent: boolean) => {
    const on = selected.includes(n.id);
    const name = nameOf(n);
    return (
      <li key={n.id}>
        <button type="button" aria-pressed={on} aria-label={`Layer: ${name}`} onClick={(e) => onSelect(e.shiftKey ? (on ? selected.filter((x) => x !== n.id) : [...selected, n.id]) : [n.id])} className={cn(ROW, indent && "pl-6", on ? "bg-selection/12 text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
          <span className="size-1.5 shrink-0 rounded-full bg-border" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{name}</span>
        </button>
      </li>
    );
  };
  const loose = groups.get(null) ?? [];
  return (
    <section aria-label="Layers" className="px-2 pt-2 pb-3">
      <Heading>Layers</Heading>
      {arch.nodes.length === 0 ? (
        <p className="px-2 text-xs text-muted-foreground">Nothing on this GTM yet.</p>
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
