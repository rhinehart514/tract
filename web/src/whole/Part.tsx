// One part, close up: what it looks like or what it does, what's known of it and where that came from, what
// it leans on and holds up, and who's on it. The whole stays in the corner, and is one press or Escape away.

import type { ReactNode } from "react";
import { isOurs, SORT_WORDS, type Piece } from "@core/picture.ts";
import { isStep } from "@core/shape.ts";
import { stateOf, STATE_WORDS, type Counted, type Whole } from "@core/picturefacts.ts";
import { brandOf } from "@core/brands.ts";
import { shortDay } from "@core/dates.ts";
import { Button } from "@/components/ui/button";
import { inked } from "@/lib/ink";
import { cn } from "@/lib/utils";
import { LogoTile } from "@/logos/Logo";
import { CoderCard, type Move } from "./Coders";
import { Mini, Page, plain } from "./layout";
import { whenWords } from "./when";
import { agoWords, num, type Coder, type PictureData } from "./usePicture";
import type { Connects } from "./Sheets";

const LINK = "rounded-item bg-background px-2.5 py-1 text-sm ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11";
const Sec = ({ name, children }: { name: string; children: ReactNode }) => <section aria-label={name} className="space-y-2 border-t border-border py-4"><h2 className="text-sm text-muted-foreground">{name}</h2>{children}</section>;
const Big = ({ n }: { n: Counted }) => <div><p className="text-2xl font-medium tracking-tight tabular-nums">{num(n.value)}</p><p className="text-sm text-muted-foreground">{n.what}</p></div>;
const from = (n: Counted) => `In the ${n.days === 1 ? "day" : `${n.days} days`} to ${shortDay(n.through)}, from ${n.from}.`;

interface PartProps {
  space: string;
  name: string;
  piece: Piece;
  data: PictureData;
  coders: readonly Coder[];
  move: Move;
  phone: boolean;
  onOpen: (key: string) => void;
  onBack: () => void;
  onSay: (words: string) => void;
  onConnect: (what: Connects) => void;
}
export function Part({ space, name, piece: p, data, coders, move, phone, onOpen, onBack, onSay, onConnect }: PartProps) {
  const f = data.facts[p.key];
  const w: Whole | null = data.whole;
  const s = stateOf(f);
  const at = (k: string) => data.pieces.find((x) => x.key === k);
  const down = p.on.flatMap((k) => at(k) ?? []);
  const up = data.pieces.filter((x) => x.on.includes(p.key));
  const its = coders.filter((c) => c.on?.key === p.key);
  const page = p.is === "page";
  const go = (x: Piece) => <button key={x.key} type="button" onClick={() => onOpen(x.key)} className={cn(LINK, "flex items-center gap-1.5")}>{x.is === "service" && <LogoTile brand={x.brand ?? brandOf(x.name)} name={x.name} size="sm" className="-ml-1" />}{x.name}</button>;
  const back = (
    <button type="button" onClick={onBack} className={cn("rounded-panel bg-background text-left shadow-float outline-none hover:ring-1 hover:ring-foreground focus-visible:ring-2 focus-visible:ring-selection", phone ? "flex w-full items-center gap-3 p-2" : "block w-48 space-y-1.5 p-2")}>
      <Mini pieces={data.pieces} facts={data.facts} shape={data.shape.is} on={p.key} className={phone ? "w-24 shrink-0" : ""} />
      <span className="flex flex-1 items-center justify-between gap-2 text-xs text-muted-foreground"><span>Back to all of {name}</span><kbd className="font-sans pointer-coarse:hidden">Esc</kbd></span>
    </button>
  );
  return (
    <div className="wp mx-auto w-full max-w-6xl px-4 pt-4 pb-6 md:px-8 md:pt-7" style={inked(space)}>
      {phone && <div className="pb-4">{back}</div>}
      <div className={cn("grid gap-6", !phone && (page ? "grid-cols-[minmax(13rem,19rem)_minmax(0,1fr)_12rem] gap-x-10" : "grid-cols-[minmax(0,1fr)_12rem] gap-x-10"))}>
        {page && (
          <figure className="space-y-2">
            <div className={cn("wp-hero flex overflow-hidden rounded-panel shadow-float", phone ? "mx-auto h-80 w-56" : "aspect-4/5")}><Page piece={p} product={name} /></div>
            <figcaption className="text-xs text-pretty text-muted-foreground">{p.page && (p.page.words.head || p.page.words.button || p.page.words.line) ? "Drawn from the words in its code. It isn’t a picture of the page." : "Its words are worked out as it runs, so they can’t be read from the code."}</figcaption>
          </figure>
        )}
        <div className={cn("min-w-0 pb-4", !page && "wp-hero")}>
          <p className="flex items-center gap-2 text-sm"><span aria-hidden="true" className={cn("size-2 rounded-full", s === "failing" ? "bg-destructive" : s === "changing" ? "bg-warning" : s === "live" ? "bg-success" : "border border-dotted border-muted-foreground")} />{p.is === "service" ? SORT_WORDS.service : STATE_WORDS[s].one}</p>
          <h1 tabIndex={-1} className="flex items-center gap-2.5 pt-1 text-2xl font-medium tracking-tight outline-none">{p.is === "service" && <LogoTile brand={p.brand ?? brandOf(p.name)} name={p.name} />}{p.name}</h1>
          <p className="pb-4 text-sm wrap-anywhere text-muted-foreground">{[page ? p.at.slice(0, 4).join("  ") : SORT_WORDS[p.is], p.when && whenWords(p.when), (p.page?.count ?? 0) > 1 && `${p.page?.count} pages`].filter(Boolean).join(" · ")}</p>

          {p.does && <Sec name="What it does"><p className="text-sm text-pretty">{p.does} <span className="text-muted-foreground">An agent read this in the code.</span></p></Sec>}
          {p.by !== "agent" && (p.ai || p.maybe) && (
            <Sec name={p.is === "review" || p.maybe ? "Who checks" : "What it does"}>
              {p.maybe ? <p className="text-sm">Not sure. Its name says a person checks work here, and nothing else in the code does.</p>
                : <p className="text-sm">{p.ai?.sure ? "In the code" : "Not sure. In the code"}, {p.ai?.because}.</p>}
              {p.ai && p.ai.steps.length > 0 && <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">{p.ai.steps.map((x, i) => <li key={x} className="flex items-center gap-1.5">{i > 0 && <span aria-hidden="true" className="text-muted-foreground">→</span>}<span className="rounded-item bg-background px-2 py-0.5 ring-1 ring-border">{x}</span></li>)}</ol>}
              {p.ai && p.ai.uses.length > 0 && <p className="text-sm"><span className="text-muted-foreground">It can use</span> {p.ai.uses.map(plain).join(", ")}</p>}
              {isStep(p) && <p className="text-sm">{p.on.some((k) => k.startsWith("ai:check:")) ? "The code stops it for a person’s yes." : "Nothing in the code shows a person checking it. That doesn’t mean nobody does."}</p>}
              {isStep(p) && <p className="text-sm text-muted-foreground">No jobs seen yet. Nothing tells Cofork what it has done, or what it’s trusted to do alone.</p>}
            </Sec>
          )}

          {page && (
            <Sec name="With people">
              {f?.visits || f?.errors ? (
                <><div className="flex flex-wrap gap-8">{f.visits && <Big n={f.visits} />}{f.errors && <Big n={f.errors} />}</div><p className="text-sm text-muted-foreground">{f.visits && f.errors && f.visits.through === f.errors.through && f.visits.days === f.errors.days ? `In the ${f.visits.days} days to ${shortDay(f.visits.through)}. ${f.visits.what.replace(/^./, (x) => x.toUpperCase())} from ${f.visits.from}; ${f.errors.what} from ${f.errors.from}.` : [f.visits && from(f.visits), f.errors && from(f.errors)].filter(Boolean).join(" ")}</p></>
              ) : <p className="text-sm">{w?.visits ? "No visits were counted here." : "Who comes isn’t known. Visits aren’t connected."}</p>}
              {f?.counts?.map((n) => <p key={n.what} className="text-sm">{num(n.value)} {n.what} <span className="text-muted-foreground">{from(n)}</span></p>)}
              <div className="flex flex-wrap gap-1.5">{!w?.visits && <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => onConnect("visits")}>Connect visits</Button>}{!w?.errors && <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => onConnect("errors")}>Connect errors</Button>}</div>
            </Sec>
          )}

          {/* What was counted of any other sort of part, each with whose number it is. */}
          {!page && (f?.errors || f?.counts?.length) ? (
            <Sec name="Counted">{[f.errors, ...(f.counts ?? [])].map((n) => n && <p key={n.what} className="text-sm">{num(n.value)} {n.what} <span className="text-muted-foreground">{from(n)}</span></p>)}</Sec>
          ) : null}

          {isOurs(p) && (
            <Sec name="Changes">
              {f?.here && <p className="text-sm">{f.here.files.length} {f.here.files.length === 1 ? "file is" : "files are"} changed here and not merged, on {f.here.on.slice(0, 3).map((o) => (o.main ? "the main copy" : o.branch)).join(", ")}.<span className="block text-xs wrap-anywhere text-muted-foreground">{f.here.files.slice(0, 4).join("  ")}{f.here.files.length > 4 ? `  and ${f.here.files.length - 4} more` : ""}</span></p>}
              {f?.merged ? <p className="text-sm">Last merged {agoWords(f.merged.at)}: “{f.merged.says}”. {f.live === false ? "It isn’t live yet." : f.live ? "It’s live." : "Whether it’s live isn’t known."}</p> : !f?.here && <p className="text-sm">{f?.live ? "Nothing merged here lately. What’s live has it." : "Nothing merged here lately."}</p>}
              {f?.live === null && w?.github !== "ok" && <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => onConnect("github")}>See what’s live</Button>}
            </Sec>
          )}

          <Sec name="How it’s built">
            {down.length > 0 && <div className="flex flex-wrap items-center gap-1.5"><span className="text-sm text-muted-foreground">Uses</span>{down.map(go)}</div>}
            {p.all ? <p className="text-sm">Every page uses it.</p> : up.length > 0 && <div className="flex flex-wrap items-center gap-1.5"><span className="text-sm text-muted-foreground">Used by</span>{up.map(go)}</div>}
            {!down.length && !up.length && !p.all && <p className="text-sm">Nothing else here is tied to it.</p>}
            {p.code.length > 0 && <p className="font-mono text-xs wrap-anywhere text-muted-foreground">{p.code.slice(0, 5).join("  ")}</p>}
          </Sec>

          {isOurs(p) && (
            <Sec name="Who’s on it">
              {its.length ? <ul className="space-y-4">{its.map((c) => <li key={c.at}><CoderCard coder={c} pieces={data.pieces} move={move} /></li>)}</ul> : <p className="text-sm">No agent has said it’s here.</p>}
              <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => onSay("")}>Say what should change here</Button>
            </Sec>
          )}
        </div>
        {!phone && <div>{back}</div>}
      </div>
    </div>
  );
}
