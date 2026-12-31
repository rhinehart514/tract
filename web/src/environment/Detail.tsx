// One row, opened: everything on it, where it's from, what can be done with it, and for a yes that was
// given, what happens without you and what already has.

import { useMemo, useState } from "react";
import type { Move } from "@core/moves.ts";
import { shortDay } from "@core/dates.ts";
import { partsOfAddress } from "@protocol/client.ts";
import type { Thing } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/patterns/ErrorState";
import { Skeleton } from "@/components/patterns/Skeleton";
import { useLook } from "@/lib/protocol";
import { Answer } from "@/now/Answer";
import { hashOf } from "@/now/where";
import { act, offered } from "@/lab/acts/open.ts";
import { pressAll } from "@/lab/shell/data";
import { note } from "@/lab/shell/ctx";
import { ApproachDeeds } from "./Approach.tsx";
import { run, useRows, type Row } from "./data.ts";
import { StateWord } from "./parts.tsx";

export function Detail({ row, rows, business, businesses, edit, done }: { row: Row; rows: Row[]; business: (s: string) => string; businesses: { space: string; name: string }[]; edit: (r: Row, field: string, value: string) => void; done: () => void }) {
  const node = Array.isArray(row.data.steps) ? { at: row.at, can: row.can } : undefined;
  const goal = row.at.includes("/goal/") && row.data.aim !== true;
  const move = row.data.press ? (row.data as unknown as Move) : null;
  const approach = Boolean(node);
  const authority = typeof row.data.authority === "number" && row.data.form !== undefined;
  // A next move is its own whole thing; everything else is read again, live.
  const { seen, error, retry } = useLook(useMemo(() => (move ? null : { at: row.at }), [row.at, move]));
  const t: Thing | null = seen?.thing ?? null;
  const [sure, setSure] = useState(false);
  // An approach's steps nothing has measured are said once, under what isn't proven.
  const values = approach ? row.values.filter((v) => v.value !== null) : (t?.values ?? row.values);
  const more = [...new Set([...(t?.more ?? row.more)])];
  return (
    <div className="space-y-4 overflow-y-auto p-4 text-sm">
      <div className="space-y-1">
        <p className="text-muted-foreground">{business(row.space)}</p>
        <h2 className="text-base font-medium">{row.name}</h2>
        <StateWord r={row} />
      </div>
      {/* A yes that waits is read whole where it's answered, not twice. */}
      {!t?.waits && !goal && <p>{row.says}</p>}
      {values.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {values.map((v) => (
            <div key={v.id} className="contents">
              <dt className="text-muted-foreground">{v.label}</dt>
              <dd className="tabular-nums">{v.value === null ? "Not measured" : typeof v.value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.value) ? shortDay(v.value) : `${v.unit === "$" ? "$" : ""}${v.value}${v.unit && v.unit !== "$" ? ` ${v.unit}` : ""}`}</dd>
            </div>
          ))}
        </dl>
      )}
      {!t?.waits && more.map((m, i) => <p key={i} className="text-muted-foreground">{m}</p>)}
      {goal && <GoalFields row={row} edit={edit} />}
      {node && <ApproachDeeds node={node} space={row.space} others={rows} businesses={businesses} done={done} />}
      {move && (
        <div className="flex gap-2">
          {move.press.length > 0 && !move.items?.length && <Button size="sm" onClick={() => void pressAll(move.press).then((r) => (note(r.says, r.bad), done()), (e: Error) => note(e.message, true))}>{move.label}</Button>}
          {move.items?.length ? <a href="#/waiting" className="underline underline-offset-4">Read them and answer</a> : null}
        </div>
      )}
      {!move && !t && !approach && (error ? <ErrorState message="It couldn't be read." detail={error.message} onRetry={retry} /> : <Skeleton className="h-16 w-full rounded-tile" />)}
      {t?.waits && <Answer thing={t} onSettled={(s) => (note(`${s.yes ? "You said yes." : "You said no."} ${s.says}`), done())} />}
      {authority && (
        <>
          {t && t.state?.id !== "ended" && t.state?.id !== "over" && (
            <div className="space-y-2 rounded-tile bg-surface p-3">
              <p className="text-muted-foreground">{t.state?.id === "held" ? "An agent ended this, so what it covered waits for you. Lifting that lets the rest of what you've allowed apply again." : "Ending it takes effect at once: anything waiting to run under it is called off. Anything wider you've allowed can then cover the same things."}</p>
              {sure ? (
                <div className="flex gap-2">
                  <Button size="sm" variant="destructive" onClick={() => void run({ space: partsOfAddress(row.at).space, act: "revoke", input: { authority: Number(row.data.authority) } }).then(() => (setSure(false), done()))}>{t.state?.id === "held" ? "Lift it" : "End it now"}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setSure(false)}>Keep it</Button>
                </div>
              ) : (
                <Button size="sm" variant="outline" onClick={() => setSure(true)}>{t.state?.id === "held" ? "Lift it" : "End this authority"}</Button>
              )}
            </div>
          )}
          <Receipts authority={Number(row.data.authority)} business={business} />
        </>
      )}
      {!authority && !node && t?.can && offered(t.can).length > 0 && (
        <div className="flex flex-wrap gap-1">
          {offered(t.can).map((c) => <Button key={c.act} size="sm" variant="outline" onClick={() => act(row.at, c)}>{c.label}</Button>)}
        </div>
      )}
      {(t?.links ?? []).length > 0 && (
        <ul>
          {(t?.links ?? []).map((l) => <li key={l.as + l.to} className="text-muted-foreground">{l.as}: <a className="underline underline-offset-4" href={hashOf(l.to)}>{l.name}</a></li>)}
        </ul>
      )}
      {!authority && <Tied row={row} />}
      {!move && !authority && <a className="inline-block underline underline-offset-4" href={hashOf(row.at)}>Open its own page</a>}
    </div>
  );
}

// An objective's own fields, saved as each is left.
function GoalFields({ row, edit }: { row: Row; edit: (r: Row, field: string, value: string) => void }) {
  const of = (id: string) => String(row.values.find((v) => v.id === id)?.value ?? "");
  const field = (id: string, label: string, type: string) => (
    <label key={`${id}:${of(id)}`} className="flex items-center gap-3">
      <span className="w-24 shrink-0 text-muted-foreground">{label}</span>
      <input type={type} defaultValue={of(id)} onBlur={(e) => e.target.value !== of(id) && edit(row, id, e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className="min-w-0 flex-1 rounded-item bg-surface px-2 py-1.5 ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60" />
    </label>
  );
  return <div className="space-y-2">{[field("money", "Money", "number"), field("due", "Due", "date"), field("measure", "Measured by", "text")]}</div>;
}

// Across every business: the yes may hold in more than the one it's kept in, and its number is one of a kind.
function Receipts({ authority, business }: { authority: number; business: (s: string) => string }) {
  const { seen } = useLook(useMemo(() => ({ kind: "receipt", where: [{ field: "authority", is: authority }], limit: 100 }), [authority]));
  const g = seen?.groups.find((x) => x.kind === "receipt");
  return (
    <section aria-label="Done under it" className="space-y-1">
      <h3 className="text-muted-foreground">Done under it {g ? `(${g.total})` : ""}</h3>
      {!g ? <Skeleton className="h-10 w-full rounded-tile" /> : g.things.length === 0 ? <p>Nothing yet.</p> : (
        <ul>
          {g.things.map((r) => (
            <li key={r.at} className="border-b border-border/60 py-1.5">
              <p>{r.name}</p>
              <p className="text-muted-foreground">{[r.state?.label, r.day, r.values?.find((v) => v.id === "cost") ? `$${r.values.find((v) => v.id === "cost")?.value}` : "", business(partsOfAddress(r.at).space)].filter(Boolean).join(" · ")}</p>
              {(r.more ?? []).slice(1).map((m, i) => <p key={i} className="text-muted-foreground">{m}</p>)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// What on record ties to this one: its evidence, its money and the people, one press from the number.
function Tied({ row }: { row: Row }) {
  const space = partsOfAddress(row.at).space || "*";
  const at = { space: space === "~" ? "*" : space, of: row.at };
  return (
    <section aria-label="Tied to it" className="space-y-2 border-t border-border pt-3">
      <h3 className="font-medium">Tied to it on record</h3>
      <Kin label="Evidence" kind="evidence" {...at} self={row.at} />
      <Kin label="Money" kind="money" {...at} self={row.at} />
      <Kin label="People" kind="person" {...at} self={row.at} />
    </section>
  );
}
function Kin({ label, kind, space, of, self }: { label: string; kind: string; space: string; of: string; self: string }) {
  const { rows, total } = useRows({ kind, space, of });
  const [all, setAll] = useState(false);
  const list = (rows ?? []).filter((r) => r.at !== self);
  return (
    <div>
      <p className="text-muted-foreground">
        {label} <span className="tabular-nums">{rows ? total : ""}</span>
        {!rows && " reading…"}
        {rows && !list.length && ": none on record"}
      </p>
      <ul>
        {list.slice(0, all ? 100 : 4).map((r) => (
          <li key={r.at} className="border-b border-border/60 py-1">
            <a className="flex items-baseline gap-2 hover:underline" href={hashOf(r.at)}>
              <span className="min-w-0 flex-1">{r.name}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums">{r.day ? shortDay(r.day.slice(0, 10)) : ""}</span>
            </a>
          </li>
        ))}
      </ul>
      {list.length > 4 && !all && <button type="button" className="text-muted-foreground underline underline-offset-4" onClick={() => setAll(true)}>{list.length - 4} more</button>}
    </div>
  );
}
