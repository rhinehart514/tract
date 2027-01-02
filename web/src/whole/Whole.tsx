// The main screen (docs/adr/0067): one whole product and its state, drawn from its own code, with the one
// thing that needs the person beside it, every coding agent where it says it is, who came and what was paid,
// and one line to say what should change. A part comes up out of it and goes back into it; nothing else is
// another screen. What nobody could read says so, with one button to connect it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addressOf } from "@protocol/client.ts";
import { isOurs, type Piece } from "@core/picture.ts";
import { stateOf, STATES, STATE_WORDS, type StateId } from "@core/picturefacts.ts";
import { touchesOf } from "@core/touches.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { leading } from "@/flow/leading";
import { Mini as Drawn } from "@/flow/Mini";
import { readFlow, type Flow } from "@core/flow.ts";
import { useKeys } from "@/hooks/useKeys";
import { useMedia } from "@/hooks/useMedia";
import { modalOpen } from "@/lib/focus";
import { useLook } from "@/lib/protocol";
import { inked } from "@/lib/ink";
import { cn } from "@/lib/utils";
import { hashOf } from "@/now/where";
import { CoderChips, Tag } from "./Coders";
import { wordsOf } from "./deck";
import { Dock, type DockHandle } from "./Dock";
import { LeadCard, useLeads } from "./Lead";
import { Part } from "./Part";
import { Picture, type LayoutProps } from "./layout";
import { Sides, type Side } from "./Sheets";
import { InBar } from "./Slot";
import { agoWords, num, sumsOf, useCoders, useMoving, usePicture, type Coder } from "./usePicture";
import { zoom } from "./zoom";
import "./whole.css";

const WHO = "Who else could we sell this to";
const NONE: Piece[] = [];
const QUIET = "text-sm text-muted-foreground";
const BAR = "h-7 rounded-item px-2 text-sm whitespace-nowrap text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-11";
const DOTS: Record<StateId, string> = { failing: "bg-destructive", changing: "bg-warning", out: "border border-dashed border-foreground", live: "bg-success", unknown: "border border-dotted border-muted-foreground" };

export function Whole({ space, name, piece }: { space: string; name: string; piece: string | null }) {
  const { data, says, read, error, tick, retry } = usePicture(space);
  const seen = useCoders(space);
  const pieces = data?.pieces ?? NONE;
  const { coders, move } = useMoving(space, seen.all, pieces);
  const leads = useLeads(space, data, coders, tick);
  const waiting = useLook({ at: space, kind: "sent" }).seen?.groups.find((g) => g.kind === "sent");
  const phone = useMedia("(max-width: 767px)");
  const roomy = useMedia("(min-width: 1360px)");
  const [only, setOnly] = useState<StateId | null>(null);
  const [text, setText] = useState("");
  const [side, setSide] = useState<Side | null>(null);
  const dock = useRef<DockHandle>(null);
  const part = piece ? (pieces.find((p) => p.key === piece) ?? null) : null;
  useEffect(() => {
    document.title = `${part ? `${part.name} · ` : ""}${name} · Cofork`;
  }, [name, part]);

  const open = useCallback((key: string) => (piece ? void (window.location.hash = hashOf(addressOf(space, "picture", key))) : zoom(hashOf(addressOf(space, "picture", key)), key, "in")), [space, piece]);
  const back = useCallback(() => piece && zoom(hashOf(space), piece, "out"), [space, piece]);
  const who = () => void (window.location.hash = hashOf(addressOf(space, "view", WHO)));
  useKeys((e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || modalOpen() || (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable],[role=dialog],[role=menu]"))) return;
    if (e.key === "Escape" && (piece || only)) return e.preventDefault(), piece ? back() : setOnly(null);
    if (e.key === "w") return e.preventDefault(), who();
  });

  const typed = text.trim();
  const touches = useMemo(() => (typed.length > 2 && pieces.length ? touchesOf(typed, pieces) : null), [typed, pieces]);
  const whole = data?.whole ?? null;
  const facts = data?.facts ?? {};
  const counts = STATES.map((s) => ({ s, n: pieces.filter((p) => isOurs(p) && stateOf(facts[p.key]) === s).length })).filter((c) => c.n > 0);
  const visits = pieces.flatMap((p) => facts[p.key]?.visits ?? []);
  const unplaced = coders.filter((c) => !c.on?.key);
  const live = coders.filter((c) => c.doing !== "idle");

  const people = waiting && waiting.total > 0 && (
    <button type="button" onClick={() => setSide({ is: "people" })} className="group w-full space-y-1.5 rounded-tile text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11">
          <span aria-hidden="true" className="flex -space-x-1">{waiting.things.slice(0, 4).map((t) => <span key={t.at} className="grid size-6 place-items-center rounded-full bg-(--ink) text-xs font-semibold text-background ring-2 ring-canvas">{t.name.replace(/^(a|the) |^u\/|^@/i, "").charAt(0).toUpperCase()}</span>)}</span>
          <span className="block leading-snug text-balance"><span className="font-medium group-hover:underline">Waiting to hear</span> <span className="text-muted-foreground">from {waiting.total === 1 ? waiting.things[0]?.name : num(waiting.total)}</span></span>
    </button>
  );
  const came = whole?.visits && visits.length > 0 ? (
    <p className="text-sm leading-snug"><span className="block text-xl font-medium tracking-tight tabular-nums">{num(visits.reduce((n, v) => n + v.value, 0))}</span><span className="text-muted-foreground">{visits[0]?.what}{/visitor/.test(visits[0]?.what ?? "") ? ", page by page," : ""} in {visits[0]?.days} days</span></p>
  ) : phone && whole && !whole.visits && pieces.some((p) => p.is === "page") && (
    <button type="button" onClick={() => setSide({ is: "connect", what: "visits" })} className="rounded-item text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11"><span className="block text-muted-foreground">Who comes isn’t known.</span>Connect visits</button>
  );
  const right = whole && (whole.paid ? (
    <Tooltip label={`${num(whole.paid.count)} ${whole.paid.count === 1 ? "payment" : "payments"}, the last ${agoWords(whole.paid.last)}`}>
      <a href={hashOf(addressOf(space, "business", "now"))} className={cn("block rounded-tile text-sm leading-snug outline-none focus-visible:ring-2 focus-visible:ring-selection", phone && "text-right")}>
        <span className="block text-xl font-medium tracking-tight tabular-nums">{sumsOf(whole.paid.totals)}</span>
        <span className="text-muted-foreground">paid in 30 days</span>
      </a>
    </Tooltip>
  ) : whole.told ? (
    <Tooltip label={`${num(whole.told.count)} ${whole.told.count === 1 ? "payment" : "payments"} read in ${whole.told.from}. Nobody has confirmed them.`}>
      <button type="button" onClick={() => setSide({ is: "kept" })} className={cn("rounded-tile text-left text-sm leading-snug outline-none focus-visible:ring-2 focus-visible:ring-selection", phone && "text-right")}>
        <span className="block text-xl font-medium tracking-tight tabular-nums">{sumsOf(whole.told.totals)}</span>
        <span className="text-muted-foreground">read in {whole.told.from}, not confirmed</span>
      </button>
    </Tooltip>
  ) : (
    <button type="button" onClick={() => setSide({ is: "connect", what: "money" })} className={cn("rounded-tile text-left text-sm leading-snug outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11", phone && "text-right")}>
      <span className="block text-muted-foreground">No payment on record in 30 days.</span><span className="underline decoration-border underline-offset-4">Connect payments</span>
    </button>
  ));

  const c = whole?.checks.is;
  const line = whole && [
    c === "passed" ? "Checks passed on the last merge" : c === "failed" ? "Checks failed on the last merge" : c === "running" ? "Checks are running" : c === "none" ? "No checks on the last merge" : null,
    whole.live && `last put live ${agoWords(whole.live.at)}`,
    whole.shared.length > 0 && `${whole.shared.length} shared ${whole.shared.length === 1 ? "file is" : "files are"} changed`,
  ].filter(Boolean).join(" · ");
  const band = (
    <div className="min-w-0 flex-1 space-y-1.5">
      <h1 tabIndex={-1} className="text-xl leading-snug font-medium tracking-tight text-balance outline-none md:text-2xl md:leading-snug">{says || name}</h1>
      {counts.length > 0 && (
        <div role="group" aria-label="Show only" className="-mx-1.5 flex flex-wrap gap-x-1 gap-y-0.5">
          {counts.map(({ s, n }) => (
            <button key={s} type="button" aria-pressed={only === s} onClick={() => setOnly(only === s ? null : s)} className={cn("flex h-7 items-center gap-1.5 rounded-item px-1.5 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:h-9", only === s ? "bg-muted font-medium" : "text-muted-foreground")}>
              <span aria-hidden="true" className={cn("size-2 rounded-full", DOTS[s])} /><span className="tabular-nums">{n}</span> {STATE_WORDS[s].many}
            </button>
          ))}
        </div>
      )}
      {whole && (whole.github === "cant-ask" || whole.github === "no-remote" ? (
        <p className={QUIET}>{whole.github === "no-remote" ? "It isn’t on GitHub, so what’s live can’t be known." : <>GitHub can’t be asked from here, so checks and what’s live aren’t known. <button type="button" onClick={() => setSide({ is: "connect", what: "github" })} className="rounded-item text-foreground underline decoration-border underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-selection">Connect it</button></>}</p>
      ) : line && <p className={QUIET}>{line.charAt(0).toUpperCase() + line.slice(1)}</p>)}
      {data?.note && <p className={QUIET}>{data.note}</p>}
      {unplaced.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-xs text-muted-foreground">On no part yet</span>
          {unplaced.slice(0, 4).map((k: Coder) => <Tag key={k.at} coder={k} pieces={pieces} move={move} off />)}
          {unplaced.length > 4 && <button type="button" onClick={() => setSide({ is: "without" })} className="rounded-item px-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">{unplaced.length - 4} more</button>}
        </div>
      )}
    </div>
  );
  const lead = <LeadCard of={leads} name={name} coders={coders} pieces={pieces} move={move} onPart={open} onSay={(w) => dock.current?.say(w)} onWho={who} phone={phone} />;
  const size = phone ? "phone" : roomy ? "roomy" : "small";
  const body = !read && !data ? (
    error ? <div className="space-y-2 text-sm"><p role="alert" className="text-destructive">Can’t read {name}: {error.message}</p><Button variant="secondary" onClick={retry}>Try again</Button></div>
      : <div aria-busy="true" aria-label={`Reading ${name}`} className="flex flex-1 flex-col gap-2.5"><Skeleton className="min-h-56 flex-1 rounded-tile" /><Skeleton className="h-16 rounded-tile" /><Skeleton className="h-16 rounded-tile" /></div>
  ) : data && data.pieces.length > 0 ? (
    <Picture space={space} name={name} pieces={pieces} facts={facts} whole={whole} coders={coders} move={move} only={only} touches={touches} size={size} slots={{ people, visits: came, money: right }} onOpen={open} onRest={(called, rest) => setSide({ is: "parts", name: called, pieces: rest })} onConnect={() => setSide({ is: "connect", what: "visits" })} />
  ) : <NoCode space={space} name={name} slots={{ people, visits: came, money: right }} />;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <InBar>
        {!phone && <CoderChips coders={live} pieces={pieces} move={move} onAll={() => setSide({ is: "without" })} most={roomy ? 3 : 2} />}
        {!phone && <Tooltip label="Who else would want this" keys="W"><button type="button" onClick={who} className={BAR}>Who next</button></Tooltip>}
        <button type="button" onClick={() => setSide({ is: "without" })} className={BAR}>{phone ? "Agents" : "Without you"}</button>
        <button type="button" onClick={() => setSide({ is: "kept" })} className={BAR}>Kept</button>
      </InBar>
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        {piece ? (
          part && data ? <Part key={part.key} space={space} name={name} piece={part} data={data} coders={coders} move={move} phone={phone} onOpen={open} onBack={back} onSay={(w) => dock.current?.say(w)} onConnect={(what) => setSide({ is: "connect", what })} />
            : read ? <div className="p-6 text-sm"><p className="text-base">That part isn’t in the code any more.</p><a href={hashOf(space)} className="underline underline-offset-4">Back to all of {name}</a></div> : null
        ) : phone ? (
          <div className="space-y-4 px-4 pt-4 pb-4">{band}{body}</div>
        ) : (
          <div className="mx-auto flex min-h-full max-w-[120rem] flex-col gap-4 px-5 pt-4 pb-2">
            <div className="flex items-start gap-6">{band}<div className={cn("shrink-0", roomy ? "w-112" : "w-88")}>{lead}</div></div>
            <div className="flex min-h-0 flex-1 flex-col *:flex-1">{body}</div>
          </div>
        )}
      </div>
      {/* In the flow, over the line and under the picture, so nothing it says covers anything. */}
      {phone && !piece && typed.length < 3 && <div className="shrink-0 px-3 pt-2">{lead}</div>}
      <Dock ref={dock} space={space} text={text} onText={setText} touches={touches} part={part} here={{ name, pieces, facts, whole, agents: coders.map((k) => ({ agent: k.agent, title: k.title, doing: k.doing, part: k.on?.key ? k.on.name : null })) }} />
      <Sides space={space} name={name} side={side} facts={facts} coders={coders} pieces={pieces} move={move} close={() => setSide(null)} onOpen={open} />
    </div>
  );
}

const drawnIn = (text: string): Flow | null => {
  try {
    return readFlow(text);
  } catch {
    return null;
  }
};
// No code to read: what's drawn of it instead, if anything is, and how to get more.
function NoCode({ space, name, slots }: { space: string; name: string; slots: LayoutProps["slots"] }) {
  const flow = leading(useLook({ at: space, kind: "flow", limit: 50 }).seen?.groups.find((g) => g.kind === "flow")?.things ?? []);
  const text = flow ? wordsOf(flow, "on-text") || wordsOf(flow, "drawing") : "";
  const drawn = useMemo(() => (text ? drawnIn(text) : null), [text]);
  return (
    <div className="max-w-3xl space-y-5" style={inked(space)}>
      {(slots.people || slots.visits || slots.money) && <div className="flex flex-wrap items-end gap-x-10 gap-y-3 *:max-w-48">{slots.people && <div>{slots.people}</div>}{slots.visits && <div>{slots.visits}</div>}{slots.money && <div>{slots.money}</div>}</div>}
      <a href={hashOf(addressOf(space, "business", "now"))} className="block overflow-hidden rounded-panel bg-background shadow-card outline-none hover:shadow-float focus-visible:ring-2 focus-visible:ring-selection">
        {drawn?.boxes.length ? <Drawn flow={drawn} text={text} label={`${flow?.name ?? name}, drawn`} className="h-64" /> : <span className="grid h-40 place-items-center text-sm text-muted-foreground">No pages to draw</span>}
        <span className="block border-t border-border px-4 py-3 text-sm"><span className="font-medium">How {name} makes money</span><span className="block text-muted-foreground">What it sells, to whom, and what each step brings</span></span>
      </a>
    </div>
  );
}
