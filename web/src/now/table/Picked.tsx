// One idea, picked up: in front of you, with the others still behind it, every page about it laid out for
// and against, and its money in the inspector beside the table. Push a guess there and it moves here.

import { ExternalLink } from "lucide-react";
import { motion } from "motion/react";
import { useState, type Ref } from "react";
import { money, workOut, type Sums } from "@core/ideas.ts";
import type { Address, Can, Group, Thing } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { placeQuery, prefetch, useOnce } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { Go, Links } from "../Detail";
import { Shape } from "../Tone";
import { hashOf } from "../where";
import { Worth } from "../Worth";
import { Hand } from "./Hand";
import { pageOf, rank, readIdea, said } from "./read";
import { Guess, SETTLE, sheets, Tag } from "./Slab";
import { Which, type Way } from "./Slip";

export function Picked({ t, groups, tick, title, onAct, onLeave }: { t: Thing; groups: Group[]; tick: number; title: Ref<HTMLHeadingElement>; onAct: (c: Can) => void; onLeave: (at: Address) => void }) {
  const [trying, setTrying] = useState<Sums | null>(null);
  const i = readIdea(t);
  const goal = useOnce(i.goal ? placeQuery(i.goal) : null, tick).seen;
  const others = rank(goal?.groups.filter((g) => g.kind === "idea").flatMap((g) => g.things) ?? []).ideas.filter((x) => x.at !== t.at);
  const assume = t.can?.find((c) => c.act === "assume");
  const acts = (t.can ?? []).filter((c) => c !== assume && c.act !== "work");
  const left = trying ? workOut(trying).left : i.left;
  const pages = groups.filter((g) => g.kind === "evidence").flatMap((g) => g.things);
  const grew = groups.filter((g) => g.kind === "idea").flatMap((g) => g.things);
  const facts = (t.values ?? []).filter((v) => ["who", "pays", "price", "wrong"].includes(v.id) && v.value !== null);
  const links = (t.links ?? []).filter((l) => l.as !== "for");
  return (
    <div className="grid items-start gap-x-8 gap-y-8 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0">
        {others.length > 0 && (
          // Behind it: the rest of the table, close enough to pick up instead.
          <nav aria-label="The other ideas" className="-mx-4 overflow-x-auto px-4 pt-1 sm:-mx-1 sm:px-1">
            <ul className="flex gap-3">
              {others.map((o) => (
                <li key={o.at} className="w-52 shrink-0 sm:min-w-44 sm:flex-1">
                  <motion.a layout="position" layoutId={o.at} transition={SETTLE} href={hashOf(o.at)} onPointerEnter={() => prefetch(o.at)} onFocus={() => prefetch(o.at)} className={cn("flex h-29 items-start gap-3 rounded-tile p-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-selection focus-visible:ring-inset slab", "hover:-translate-y-1")} data-lift="flat" data-back={o.back ? "" : undefined}>
                    <span className="line-clamp-2 min-w-0 flex-1 text-foreground">{o.thing.name}</span>
                    {o.left !== null && <Guess n={o.left} className="font-medium" />}
                  </motion.a>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <motion.article layout="position" layoutId={t.at} transition={SETTLE} data-at={t.at} className={cn("relative z-raised", others.length > 0 && "-mt-9")}>
          <div className="slab rounded-panel" data-lift="near" style={sheets(i.for)}>
            {i.price && <Tag className="absolute -top-3.5 right-6">{i.price}</Tag>}
            <div className="space-y-6 p-6 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
                <div className="min-w-0 flex-1 basis-80 space-y-2">
                  <h1 ref={title} tabIndex={-1} className="space-y-1.5 outline-none">
                    <span className="block text-name font-medium tracking-tight text-balance wrap-anywhere text-foreground">{t.name}</span>
                    {t.state && (
                      <span className={cn("flex items-center gap-1 text-sm", t.state.tone === "bad" ? "text-destructive" : t.state.tone === "good" ? "text-success" : "text-muted-foreground")}>
                        <span className="sr-only">: </span><Shape tone={t.state.tone} />{t.state.label}
                      </span>
                    )}
                  </h1>
                  <p className="max-w-[56ch] text-sm leading-relaxed wrap-anywhere text-foreground">{t.says}</p>
                </div>
                {left !== null && (
                  <p aria-hidden="true" className="shrink-0 pt-3 sm:text-right">
                    <span className="text-figure font-medium tracking-tighter max-sm:text-6xl"><Guess n={left} /></span>
                    <span className="block pt-2 text-xs text-muted-foreground">{trying ? "with the numbers you're trying" : "in the first month, if the guesses hold"}</span>
                  </p>
                )}
              </div>
              {(t.more ?? []).map((m) => <p key={m} className="text-sm wrap-anywhere text-muted-foreground">{m}</p>)}
              <dl aria-label="What's known about it" className="grid gap-x-10 gap-y-5 border-t border-border pt-5 text-sm sm:grid-cols-2">
                {facts.map((v) => <div key={v.id} className="space-y-0.5"><dt className="text-xs text-muted-foreground">{v.label}</dt><dd className="leading-relaxed wrap-anywhere text-foreground">{v.value}</dd></div>)}
              </dl>
              {links.length > 0 && <Links links={links} />}
              {acts.length > 0 && (
                <div role="group" aria-label="What you can do" className="-mx-2 flex flex-wrap items-center gap-1">
                  {acts.map((c, n) => <Tooltip key={c.act} label={c.then}><Button size="sm" variant={n ? "ghost" : "default"} className="pointer-coarse:min-h-11" onClick={() => onAct(c)}>{c.label}</Button></Tooltip>)}
                </div>
              )}
            </div>
          </div>
          {i.work && <Hand work={i.work} />}
        </motion.article>
      </div>
      {assume && <aside aria-label="Its money" className="xl:sticky xl:top-2 xl:row-span-2"><Worth key={t.at} at={t.at} can={assume} values={t.values ?? []} onTry={setTrying} /></aside>}
      <Pages things={pages} onLeave={onLeave} />
      {grew.length > 0 && (
        <section aria-label="Grew from it" className="space-y-2">
          <h2 className="text-sm font-medium text-foreground">Grew from it</h2>
          <ul className="flex flex-wrap gap-3">{grew.map((g) => <li key={g.at} className="slab rounded-tile px-4 py-3 text-sm" data-lift="flat"><Go to={g.at}>{g.name}</Go>{((l) => l !== null && <span className="pl-3">{money(l)}</span>)(readIdea(g).left)}</li>)}</ul>
        </section>
      )}
    </div>
  );
}

// Every page about it: what counts lies on the table, for and against; what doesn't is only an outline.
function Pages({ things, onLeave }: { things: Thing[]; onLeave: (at: Address) => void }) {
  if (!things.length) return <p className="text-sm text-muted-foreground">No page backs it or speaks against it yet, so it's only a guess.</p>;
  // One slip for each page, however many of its words were quoted: that's how they're counted.
  const side = (way: Way) => [...Map.groupBy(things.filter((t) => t.state?.id === way), pageOf).values()];
  const not = things.filter((t) => !["for", "against"].includes(t.state?.id ?? ""));
  return (
    <section aria-label="What pages say" className="min-w-0 space-y-8">
      <div className="grid items-start gap-x-6 gap-y-8 md:grid-cols-2">
        {(["for", "against"] as const).map((way) => (
          <div key={way} className="space-y-3">
            <h2><Which way={way}>{`${way === "for" ? "For it" : "Against it"} ${side(way).length || ""}`.trim()}</Which></h2>
            {!side(way).length && <p className="text-sm text-muted-foreground">{way === "for" ? "Nothing yet." : "Nothing found yet."}</p>}
            <ul className="space-y-4">
              {side(way).map((ts) => (
                <li key={ts[0]?.at} className="rounded-slip bg-slab p-5 shadow-slip">
                  <ul className="space-y-4">{ts.map((t) => (
                    <li key={t.at} data-at={t.at}>
                      <blockquote className="text-base leading-snug font-medium wrap-anywhere text-foreground">{t.says}</blockquote>
                      <Shows t={t} onLeave={onLeave} />
                    </li>
                  ))}</ul>
                  {ts[0] && <Site t={ts[0]} />}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {not.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm text-muted-foreground">Doesn't count</h2>
          <ul className="grid items-start gap-4 md:grid-cols-2">
            {not.map((t) => (
              <li key={t.at} data-at={t.at} className="rounded-slip border border-dashed border-foreground/25 p-5">
                <p className="pb-2 text-xs font-medium text-foreground">{t.state?.label}</p>
                <blockquote className={cn("text-sm wrap-anywhere text-muted-foreground", t.state?.id === "missing" && "line-through decoration-foreground/40")}>{t.says}</blockquote>
                <Shows t={t} onLeave={onLeave} />
                <Site t={t} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
const Shows = ({ t, onLeave }: { t: Thing; onLeave: (at: Address) => void }) => (
  <p className="pt-1.5 text-sm text-muted-foreground"><a href={hashOf(t.at)} data-row="name" onClick={() => onLeave(t.at)} onFocus={() => prefetch(t.at)} className="underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/60">{t.name}</a></p>
);
const Site = ({ t }: { t: Thing }) =>
  t.open && (
    <a href={t.open.url} target="_blank" rel="noreferrer" aria-label={`${t.open.label}, in a new tab`} className="relative mt-3 inline-flex max-w-full items-center gap-1.5 text-xs font-medium text-foreground underline decoration-border underline-offset-4 outline-none after:absolute after:-inset-3 hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/60">
      <span className="truncate">{said(t, "site")}</span><ExternalLink aria-hidden="true" className="size-3 shrink-0" />
    </a>
  );
