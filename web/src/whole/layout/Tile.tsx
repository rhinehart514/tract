// One piece of the picture: a page in its own words, or what's behind the pages with a mark for each page
// that leans on it. How it's drawn says what's known of it, and nothing else does.

import { Bot, Boxes, Clock3, Cog, Database, Folder, KeyRound, ListOrdered, Mail, Sparkles, UserCheck, type LucideIcon } from "lucide-react";
import { createElement, type ReactNode } from "react";
import { brandOf } from "@core/brands.ts";
import type { PageWords } from "@core/pagewords.ts";
import type { Piece } from "@core/picture.ts";
import { stateOf, STATE_WORDS, type Facts, type StateId } from "@core/picturefacts.ts";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { LogoTile } from "@/logos/Logo";
import { whenWords } from "../when";
import { num } from "../usePicture";
import { isCheck } from "./places";

export type Lit = "on" | "may" | "off" | undefined;

const some = (w: PageWords | undefined): w is PageWords => Boolean(w && (w.head || w.line || w.button || w.price));
export function Page({ piece, product }: { piece: Piece; product: string }) {
  const w = piece.page?.words;
  return (
    <span aria-hidden="true" className="wp-page">
      <div>
        <span className="wp-bar">{product}</span>
        {some(w) ? (
          <>
            {w.head && <span className="wp-head">{w.head}</span>}
            {w.line && <span className="wp-says">{w.line}</span>}
            {w.price && <span className="wp-price">{w.price}</span>}
            {w.button && <span className="wp-button">{w.button}</span>}
          </>
        ) : <span className="wp-bare">{piece.at[0] ?? piece.name}</span>}
      </div>
    </span>
  );
}

const iconOf = (p: Piece): LucideIcon => (isCheck(p) ? UserCheck : p.is === "agent" ? Bot : p.is === "workflow" ? ListOrdered : p.is === "call" ? Sparkles : p.key.startsWith("data:") ? Database : p.key.startsWith("job:") ? Clock3 : p.key.startsWith("folder:") ? Folder : p.key === "code:email" ? Mail : /auth|sign-in/.test(p.key) ? KeyRound : p.is === "code" ? Cog : Boxes);

// What a state adds to a tile's own line. Live and unknown are drawn, and counted at the top, not repeated.
export const stateLine = (s: StateId, f: Facts | undefined): string => (s === "failing" ? `${num(f?.errors?.value ?? 0)} ${f?.errors?.what ?? "errors"}` : s === "changing" ? "Changed" : s === "out" ? "Not live yet" : "");

// What a step of the AI's does, as far as its code says, and that it's only a guess where it is one.
const doesOf = (p: Piece): string => {
  if (p.maybe) return "Not sure: only its name says a person checks here";
  if (!p.ai) return "";
  if (!p.ai.sure) return `Not sure: ${p.ai.because}`;
  if (p.is === "review") return p.ai.because.replace(/^./, (c) => c.toUpperCase());
  if (p.ai.steps.length) return p.ai.steps.join(" → ");
  const uses = p.ai.uses.length ? `, can use ${p.ai.uses.slice(0, 2).map(plain).join(" and ")}${p.ai.uses.length > 2 ? ` and ${p.ai.uses.length - 2} more` : ""}` : "";
  return p.is === "agent" ? `An agent${uses}` : p.is === "workflow" ? "Works step by step" : `Asks a model${uses}`;
};
// "sendRefund", as somebody would say it.
export const plain = (s: string): string => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();

interface TileProps {
  piece: Piece;
  product: string;
  facts: Facts | undefined;
  lit?: Lit;
  // The pages drawn above it, for its marks.
  pages: readonly Piece[];
  tags?: ReactNode;
  // Work of the AI's that the code shows a person checking.
  checked?: boolean;
  tab: number;
  onOpen: () => void;
  onPoint: (on: boolean) => void;
}
export function Tile({ piece: p, product, facts, lit, pages, tags, checked = false, tab, onOpen, onPoint }: TileProps) {
  const s = stateOf(facts);
  const line = stateLine(s, facts);
  const visits = facts?.visits;
  const label = `${p.name}. ${p.is === "service" ? "An outside service" : STATE_WORDS[s].one}${s === "failing" ? `: ${line}` : ""}${visits ? `. ${num(visits.value)} ${visits.what} in ${visits.days} days` : ""}`;
  const common = { "data-piece": p.key, "data-state": s, "data-lit": lit, "aria-label": label, tabIndex: tab, onClick: onOpen, onMouseEnter: () => onPoint(true), onMouseLeave: () => onPoint(false), onFocus: (e: React.FocusEvent) => e.currentTarget.matches(":focus-visible") && onPoint(true), onBlur: () => onPoint(false) };
  const mark = line && <span className={cn("shrink-0 text-xs", s === "failing" ? "font-medium text-destructive" : "text-muted-foreground")}>{line}</span>;
  if (p.is === "page" && pages.includes(p))
    return (
      <div className="relative flex min-h-0">
        <button type="button" {...common} className="wp-tile min-h-0 flex-1">
          <Page piece={p} product={product} />
          <span className="flex shrink-0 flex-wrap items-baseline justify-between gap-x-2 px-2 py-1.5">
            <span className="line-clamp-2 text-sm leading-tight font-medium wrap-anywhere">{p.name}</span>
            {mark || ((p.page?.count ?? 0) > 1 && <span className="text-xs text-muted-foreground">{p.page?.count} pages</span>)}
          </span>
        </button>
        {tags && <div className="wp-tags">{tags}</div>}
      </div>
    );
  if (p.is === "service")
    return (
      <div className="relative flex min-h-0">
        <button type="button" {...common} className="wp-tile wp-service min-h-8 flex-1 flex-row! items-center gap-2 px-2 py-1 pointer-coarse:min-h-11">
          <LogoTile brand={p.brand ?? brandOf(p.name)} name={p.name} size="sm" />
          <span className="min-w-0 text-sm leading-tight font-medium wrap-anywhere">{p.name}</span>
        </button>
      </div>
    );
  const does = p.by === "agent" ? (p.does ?? "") : p.ai || p.maybe ? doesOf(p) : "";
  if (does)
    return (
      <div className="relative flex min-h-0">
        <button type="button" {...common} data-sure={p.ai?.sure || p.by === "agent" ? undefined : "no"} className="wp-tile wp-step flex-1 gap-0.5 px-2.5 py-2">
          <span className="flex w-full items-start gap-1.5">
            {createElement(iconOf(p), { "aria-hidden": true, className: "mt-0.5 size-3.5 shrink-0 text-muted-foreground" })}
            <span className="line-clamp-2 min-w-0 flex-1 text-sm leading-tight font-medium wrap-break-word">{p.name}</span>
            {mark || (checked && <Tooltip label="A person checks this one"><UserCheck aria-hidden="true" className="mt-px size-3.5 shrink-0" /></Tooltip>)}
          </span>
          <span className="line-clamp-2 text-xs leading-snug text-muted-foreground">{does}</span>
        </button>
        {tags && <div className="wp-tags wp-tags-low">{tags}</div>}
      </div>
    );
  const sub = line ? null : p.when ? whenWords(p.when) : null;
  return (
    <div className="relative flex min-h-0">
      <button type="button" {...common} className="wp-tile wp-small flex-1 justify-between gap-1.5 px-2 py-1.5">
        <span className="flex w-full items-start gap-1.5">
          {createElement(iconOf(p), { "aria-hidden": true, className: "mt-0.5 size-3.5 shrink-0 text-muted-foreground max-md:hidden" })}
          <span className="line-clamp-2 min-w-0 flex-1 text-sm leading-tight font-medium wrap-break-word">{p.name}</span>
          {/* An agent's tag sits over the lower corner, so what's said there moves up. */}
          {tags && mark}
        </span>
        <span className="flex w-full items-center gap-1.5">
          {(!tags && mark) || (tags ? null : sub ? <span className="line-clamp-1 text-xs text-muted-foreground">{sub}</span> : p.is === "page" ? <span className="line-clamp-1 text-xs break-all text-muted-foreground">{visits ? `${num(visits.value)} ${visits.what}` : (p.page?.count ?? 0) > 1 ? `${p.page?.count} pages` : (p.at[0] ?? "")}</span> : p.files ? <span className="text-xs text-muted-foreground">{num(p.files)} files</span> : <Leans piece={p} pages={pages} />)}
        </span>
      </button>
      {tags && <div className="wp-tags wp-tags-low">{tags}</div>}
    </div>
  );
}

// A mark for each page up there, filled where that page leans on this.
function Leans({ piece, pages }: { piece: Piece; pages: readonly Piece[] }) {
  if (!pages.length) return null;
  const on = pages.filter((x) => piece.all || x.on.includes(piece.key)).length;
  if (!on) return null;
  return (
    <span aria-hidden="true" className="flex min-w-0 flex-1 gap-0.5">
      {pages.map((x) => <span key={x.key} className={cn("h-2 max-w-2.5 flex-1 rounded-xs", piece.all || x.on.includes(piece.key) ? "bg-(--ink) opacity-70" : "bg-border")} />)}
    </span>
  );
}

// What there was no room for. Anything true of something in it is said on it.
export function Rest({ pieces, facts, lit, tags, tab, onOpen }: { pieces: readonly Piece[]; facts: Readonly<Record<string, Facts>>; lit?: Lit; tags?: ReactNode; tab: number; onOpen: () => void }) {
  const of = (s: StateId) => pieces.filter((p) => stateOf(facts[p.key]) === s).length;
  const [bad, changed, out] = [of("failing"), of("changing"), of("out")];
  const says = [bad && `${bad} with errors`, changed && `${changed} changed`, out && `${out} not live yet`].filter(Boolean).join(", ");
  return (
    <div className="relative flex min-h-0">
      <button type="button" data-rest="" data-lit={lit} tabIndex={tab} onClick={onOpen} data-state={bad ? "failing" : changed ? "changing" : out ? "out" : of("unknown") ? "unknown" : "live"} className="wp-tile min-h-8 flex-1 justify-between gap-1.5 px-2 py-1.5">
        <span className="text-sm leading-tight font-medium">{pieces.length} more</span>
        {says && <span className={cn("text-xs", bad ? "text-destructive" : "text-muted-foreground")}>{says}</span>}
      </button>
      {tags && <div className="wp-tags wp-tags-low">{tags}</div>}
    </div>
  );
}
