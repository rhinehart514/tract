// What goes on without the person: the work under way, with Stop and Pause, what came back, who they're
// waiting to hear from, and what they've allowed to run by itself with everything done under it. What needs
// their yes leads each product's own picture. On a picture the same lists are about that one product, in a
// sheet: the people, or what runs by itself. Everything here is a look, and everything done is an act.

import { useMemo, useState, type ReactNode } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import type { Group, Thing } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Detail } from "@/environment/Detail";
import { Give } from "@/environment/Give";
import { useRows, type Row } from "@/environment/data";
import { ActButtons } from "@/lab/acts/ActButtons";
import { useActivity } from "@/lab/activity/useActivity";
import { note } from "@/lab/shell/ctx";
import { receiptWords, useBusinesses } from "@/lab/shell/data";
import { placeQuery, sayMine, useLook } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { Heard } from "@/now/Heard";
import { hashOf } from "@/now/where";

const FEW = 5;
const LINKED = "rounded-item underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-3";
const QUIET = "text-sm text-muted-foreground";
const OVER = new Set(["ended", "over"]);

// `only`: the people they're waiting on and what they said, or the work and what runs by itself.
export function Agents({ space = null, only }: { space?: string | null; only?: "people" | "without" }) {
  const activity = useActivity();
  const businesses = useBusinesses();
  const { seen, error } = useLook(useMemo(() => placeQuery(""), []));
  const allowed = useRows(useMemo(() => ({ kind: "authority", space: space ?? "*" }), [space]));
  const [opened, setOpened] = useState<Row | null>(null);
  const [giving, setGiving] = useState(false);
  const business = (s: string) => (s === "~" || s === "*" || !s ? "Every business" : (businesses.find((b) => b.space === s)?.name ?? s));
  const ours = (t: Thing) => !space || partsOfAddress(t.at).space === space;
  const whose = (t: Thing) => (space ? "" : business(partsOfAddress(t.at).space));
  const of = (kind: string): Group | undefined => ((g) => g && { ...g, things: g.things.filter(ours) })(seen?.groups.find((g) => g.kind === kind));
  const [people, rest] = [only !== "without", only !== "people"];
  const [running, came] = [activity.running.filter(ours), activity.back.filter(ours)];
  const stop = (w: Thing) =>
    void sayMine({ space: partsOfAddress(w.at).space, act: "stop", on: w.at }).then(
      (r) => ((out) => note(out.says, out.bad))(receiptWords(r)),
      (e: Error) => note(e.message, true),
    );
  // What holds now comes before what has ended.
  const rows = useMemo(() => [...(allowed.rows ?? [])].sort((a, b) => Number(OVER.has(a.state?.id ?? "")) - Number(OVER.has(b.state?.id ?? ""))), [allowed.rows]);
  const named = space ? business(space) : "";
  const own = (seen?.thing?.more ?? []).filter((l) => !named || l.includes(named));
  const starts = (seen?.thing?.links ?? []).filter((l) => !space || partsOfAddress(l.to).space === space);
  const open = (t: Thing) => <a href={hashOf(t.at)} className={cn(LINKED, "shrink-0 text-muted-foreground")}>Open<span className="sr-only">: {t.name}</span></a>;
  return (
    <div className={cn("max-w-3xl space-y-8 px-4 pt-3 pb-8", only && "min-h-0 flex-1 overflow-y-auto pt-4")}>
      {!only && <h1 className="text-lg font-medium tracking-tight">Agents</h1>}
      {(error ?? allowed.error) && <p role="alert" className="text-sm text-destructive">Some of this couldn't be read. {(error ?? allowed.error)?.message}</p>}

      {rest && <List name={only ? "Work Cofork handed out" : "Under way"} of={running} none={!activity.ready ? "Reading…" : only ? "None of it is being worked on." : "Nothing is being worked on."} all>
        {(w) => (
          <li key={w.at} className="space-y-2 py-2.5 text-sm">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full bg-claude", w.state?.id === "running" && "lab-live")} />
              <div className="min-w-0 flex-1">
                <p className="wrap-anywhere">{w.name}</p>
                <p className="text-muted-foreground">{[whose(w), w.state?.id === "open" ? "Waits for an agent" : w.state?.label].filter(Boolean).join(" · ")}</p>
              </div>
              {w.can?.some((c) => c.act === "stop") && <Button size="sm" variant="outline" className="pointer-coarse:min-h-11" aria-label={`Stop ${w.name}`} onClick={() => stop(w)}>Stop</Button>}
            </div>
            <ActButtons on={w.at} can={w.can?.filter((c) => c.act !== "stop")} name={w.name} small className="pl-3.5" />
          </li>
        )}
      </List>}

      {rest && came.length > 0 && (
        <List name="Came back" of={came}>
          {(w) => <Back key={w.at} work={w} whose={whose(w)} />}
        </List>
      )}

      {people && (["sent", "unpaid"] as const).map((kind) => {
        const g = of(kind);
        if (!g || (kind === "unpaid" && !g.things.length)) return null;
        return (
          <List key={kind} name={g.label} of={g.things} none="Nobody you've written to still owes you an answer.">
            {(t) => (
              <li key={t.at} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 text-sm">
                <p className="min-w-48 flex-1 wrap-anywhere">{t.name} <span className="text-muted-foreground">{whose(t)}</span></p>
                <Heard step={t.at} />
              </li>
            )}
          </List>
        );
      })}

      {rest && <section aria-labelledby="without-you" className="space-y-1">
        <div className="flex items-center justify-between gap-3">
          <h2 id="without-you" className="text-base font-medium">{only ? "Runs by itself" : "What runs without you"}</h2>
          <Button size="sm" variant="outline" className="pointer-coarse:min-h-11" onClick={() => setGiving(true)}>Give authority</Button>
        </div>
        {own.length > 0 && <ul>{own.map((line) => <li key={line} className="py-1 text-sm wrap-anywhere">{line}</li>)}</ul>}
        {starts.map((l) => <a key={l.to} href={hashOf(`${l.to}/flow/new`)} className={cn(LINKED, "text-sm")}>Say what should happen</a>)}
        {!allowed.rows ? <p className={QUIET}>Reading…</p> : !rows.length ? <p className={QUIET}>{own.length ? "Nothing else is allowed to run without asking." : "You haven't allowed anything to run without asking."}</p> : (
          <Few of={rows}>
            {(r) => (
              <li key={r.at}>
                <button type="button" onClick={() => setOpened(r)} className="w-full rounded-item py-2.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection">
                  <span className="block wrap-anywhere">{r.name}</span>
                  <span className="block text-muted-foreground">{[business(r.space), r.state?.label].filter(Boolean).join(" · ")}</span>
                </button>
              </li>
            )}
          </Few>
        )}
      </section>}

      {rest && (of("done")?.things.length ?? 0) > 0 && (
        <List name={of("done")?.label ?? ""} of={of("done")?.things ?? []}>
          {(t) => (
            <li key={t.at + String(t.values?.[0]?.value ?? "")} className="flex items-baseline gap-3 py-2.5 text-sm">
              <p className={cn("min-w-0 flex-1 wrap-anywhere", t.state?.tone === "bad" && "text-destructive")}>{t.name} <span className="text-muted-foreground">{whose(t)}</span></p>
              {open(t)}
            </li>
          )}
        </List>
      )}

      {people && (of("happened")?.things.length ?? 0) > 0 && (
        <List name={of("happened")?.label ?? ""} of={of("happened")?.things ?? []}>
          {(t) => (
            <li key={t.at} className="space-y-1.5 py-2.5 text-sm">
              <p className="flex items-baseline gap-3 text-muted-foreground"><span className="min-w-0 flex-1 wrap-anywhere">{[whose(t), t.name].filter(Boolean).join(" · ")}</span>{open(t)}</p>
              <p className="wrap-anywhere">{t.says}</p>
              <ActButtons on={t.at} can={t.can} name={t.name} small />
            </li>
          )}
        </List>
      )}

      <Sheet open={opened !== null} onOpenChange={(o) => !o && setOpened(null)} title="What you've allowed" className="max-w-lg">
        {opened && <Detail key={opened.at} row={opened} rows={rows} business={business} businesses={businesses} edit={() => undefined} done={() => undefined} />}
      </Sheet>
      <Sheet open={giving} onOpenChange={setGiving} title="Give authority" className="max-w-xl">
        {giving && <Give space={space} businesses={businesses} about="" done={() => setGiving(false)} />}
      </Sheet>
    </div>
  );
}

// What an agent came back with, read whole where it is.
function Back({ work: w, whose }: { work: Thing; whose: string }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="py-2.5 text-sm">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full rounded-item text-left outline-none focus-visible:ring-2 focus-visible:ring-selection">
        <span className={cn("block wrap-anywhere", open ? "whitespace-pre-wrap" : "line-clamp-2")}>{w.says || w.name}</span>
        <span className={cn("block text-muted-foreground", !open && "truncate")}>{[whose, w.name, w.state?.label].filter(Boolean).join(" · ")}</span>
      </button>
      {open && <a href={hashOf(w.at)} className={cn(LINKED, "mt-1 inline-block text-muted-foreground")}>Open</a>}
    </li>
  );
}

interface Listed<T> {
  of: T[];
  // Every one of them, never folded.
  all?: boolean;
  children: (t: T) => ReactNode;
}
function List<T>({ name, none, ...rest }: Listed<T> & { name: string; none?: string }) {
  return (
    <section aria-label={name} className="space-y-1">
      <h2 className="text-base font-medium">{name}</h2>
      {rest.of.length ? <Few {...rest} /> : <p className={QUIET}>{none}</p>}
    </section>
  );
}
function Few<T>({ of, all = false, children }: Listed<T>) {
  const [more, setMore] = useState(all);
  return (
    <>
      <ul className="divide-y divide-border">{(more ? of : of.slice(0, FEW)).map(children)}</ul>
      {!all && of.length > FEW && <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className={cn(LINKED, QUIET)}>{more ? "Fewer" : `${of.length - FEW} more`}</button>}
    </>
  );
}
