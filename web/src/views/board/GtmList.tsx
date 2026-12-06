// The GTMs in this product's file, in the left panel: each with its bet's ring and where its test
// stands. Open one, add a blank one or a copy (named as it's made), rename on double-click,
// delete any but the last.

import { chanceShort, isAmount, paceOf } from "@core/bet.ts";
import { Copy, FileText, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { PageInfo, Workspace } from "@core/types.ts";
import { daysTo, dueWords, Ring } from "@/components/patterns/Bet";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { cn, messageOf, plural, todayIso } from "@/lib/utils";

type Bet = PageInfo["bet"];

// "3 of 10 · behind · 6d left", "Killed", or how many cards it has when there's no bet yet.
const betLine = (bet: Bet, cards: number): string => {
  if (!bet) return `No bet yet · ${plural(cards, "card")}`;
  if (bet.stage === "killed") return "Killed";
  if (bet.stage === "scaling") return "Scaling";
  const count = bet.of ? `${bet.n ?? 0} of ${bet.of}` : "Testing";
  const pace = paceWord(paceOf({ n: bet.n ?? 0, of: bet.of, start: bet.start, by: bet.by, amount: isAmount({ pass: bet.pass }) }, todayIso()));
  return [count, pace, dueWords(daysTo(bet.by))].filter(Boolean).join(" · ");
};
// Passed, its chance of passing ("likely to pass"), or too early to tell.
const paceWord = (p: ReturnType<typeof paceOf>): string => {
  if (p.verdict === "passed") return "passed";
  return chanceShort(p) ?? (p.verdict === "early" ? "too early to tell" : "");
};
const soon = (bet: Bet): boolean => {
  const d = daysTo(bet?.by ?? "");
  return bet?.stage === "testing" && d !== null && d <= 7;
};

export function GtmList({ ws, onChanged, onError }: { ws: Workspace; onChanged: () => void; onError: (m: string) => void }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const run = (p: Promise<unknown>) => void p.then(onChanged, (e: unknown) => onError(messageOf(e)));
  const add = (copy: boolean) => {
    const name = copy ? `${ws.pages.find((p) => p.id === ws.page)?.name ?? "GTM"} copy` : "New GTM";
    api.addPage(ws.product, name, copy).then(
      (w) => {
        onChanged();
        setRenaming(w.page);
      },
      (e: unknown) => onError(messageOf(e)),
    );
  };
  return (
    <section aria-label="GTMs" className="px-2 pt-2 pb-3">
      <div className="flex h-8 items-center justify-between pr-1 pl-2">
        <h2 className="text-xs font-medium text-muted-foreground">GTMs</h2>
        <Menu>
          <Tooltip label="New GTM">
            <MenuTrigger render={<Button variant="ghost" size="icon" className="size-6 rounded-item text-muted-foreground" aria-label="New GTM" />}>
              <Plus className="size-3.5" />
            </MenuTrigger>
          </Tooltip>
          <MenuContent>
            <MenuItem onClick={() => add(false)}>
              <FileText /> Blank GTM
            </MenuItem>
            <MenuItem onClick={() => add(true)}>
              <Copy /> Copy of this one
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
      <ul className="space-y-px">
        {ws.pages.map((p) => (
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
              <GtmRow page={p} open={p.id === ws.page} onOpen={() => run(api.openPage(ws.product, p.id))} onRename={() => setRenaming(p.id)} onRemove={ws.pages.length > 1 ? () => run(api.removePage(ws.product, p.id)) : null} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function GtmRow({ page: p, open, onOpen, onRename, onRemove }: { page: PageInfo; open: boolean; onOpen: () => void; onRename: () => void; onRemove: (() => void) | null }) {
  const line = betLine(p.bet, p.cards);
  return (
    <>
      <button type="button" aria-current={open ? "page" : undefined} aria-label={`${p.name}, ${line}`} onClick={() => !open && onOpen()} onDoubleClick={onRename} className={cn("flex w-full items-center gap-2.5 rounded-[10px] py-2 pr-8 pl-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-selection", open ? "bg-muted" : "hover:bg-muted/60")}>
        <Ring value={p.bet?.of ? (p.bet.n ?? 0) / p.bet.of : 0} dead={p.bet?.stage === "killed"} label={p.bet?.of ? `${p.bet.n ?? 0} of ${p.bet.of}` : "No bet yet"} />
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-[13px]", open ? "font-medium text-foreground" : "text-foreground/80")}>{p.name}</span>
          <span className={cn("block truncate text-[11.5px]", soon(p.bet) ? "text-warning" : "text-muted-foreground")}>{line}</span>
        </span>
      </button>
      <Menu>
        <MenuTrigger render={<Button variant="ghost" size="icon" className="absolute top-0.5 right-0.5 size-6 rounded-item text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100" aria-label={`More for ${p.name}`} />}>
          <MoreHorizontal className="size-3.5" />
        </MenuTrigger>
        <MenuContent>
          <MenuItem onClick={onRename}>Rename</MenuItem>
          <MenuSeparator />
          <MenuItem disabled={!onRemove} onClick={() => onRemove?.()} className="text-destructive">
            <Trash2 /> Delete GTM
          </MenuItem>
        </MenuContent>
      </Menu>
    </>
  );
}
