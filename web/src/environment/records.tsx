// The kinds of record a business was taught to keep (docs/adr/0056), by hand: which there are, adding to
// one, and what's read on one that's open. A person says what they read the same way an agent does.

import { useMemo, useState } from "react";
import { addressOf, newId, partsOfAddress } from "@protocol/client.ts";
import type { FieldValue, Group, Link, PackField, PackKind, Thing } from "@protocol/types.ts";
import { shortDay } from "@core/dates.ts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { client, seeAgain, useLook } from "@/lib/protocol";
import { hashOf } from "@/now/where";
import { note } from "@/lab/shell/ctx";
import type { Row } from "./data.ts";
import { FOCUS_RING } from "./parts.tsx";

export interface OwnKind extends PackKind {
  space: string;
}
// A business's own, or every business's: one a pack gave them all is listed once.
export const useOwnKinds = (space: string): OwnKind[] => {
  const seen = useLook(useMemo(() => (space ? { kind: "kind", limit: 100, ...(space === "*" ? {} : { at: addressOf(space) }) } : null), [space])).seen;
  return useMemo(() => {
    const all = (seen?.groups.find((g) => g.kind === "kind")?.things ?? []).flatMap((t) => (t.data?.kind ? [{ ...(t.data.kind as PackKind), space: partsOfAddress(t.at).space }] : []));
    return [...new Map(all.map((k) => [k.id, k])).values()];
  }, [seen]);
};

const INPUT = "min-h-8 w-full min-w-0 rounded-item bg-surface px-2 py-1.5 text-sm ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-10";
const words = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

function Field({ f, space, value, set }: { f: PackField; space: string; value: string; set: (v: string) => void }) {
  const of = useLook(useMemo(() => (f.is === "link" && f.of ? { at: addressOf(space), kind: f.of, limit: 200, brief: true } : null), [f.is, f.of, space])).seen;
  const options = f.is === "yes" ? [["yes", "Yes"], ["no", "No"]] : f.is === "choice" ? (f.options ?? []).map((o) => [o, words(o)]) : f.is === "link" ? (of?.groups[0]?.things ?? []).map((t) => [t.at, `${t.name}${t.state ? `, ${t.state.label.toLowerCase()}` : ""}`]) : null;
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{f.label}{f.unit ? ` (${f.unit})` : ""}</span>
      {options ? (
        <select aria-label={f.label} value={value} onChange={(e) => set(e.target.value)} className={INPUT}>
          <option value="">Not read</option>
          {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ) : (
        <input type={f.is === "number" ? "number" : f.is === "day" ? "date" : "text"} step="any" aria-label={f.label} value={value} onChange={(e) => set(e.target.value)} className={INPUT} />
      )}
    </label>
  );
}

const valued = (f: PackField, v: string): FieldValue => (f.is === "number" ? Number(v) : f.is === "yes" ? v === "yes" : v.trim());
// What was read, and where. What's left empty stays not known: it's never sent as nothing.
function ReadForm({ def, space, of, done }: { def: PackKind; space: string; of?: { key: string }; done: () => void }) {
  const [name, setName] = useState("");
  const [from, setFrom] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const said = Object.entries(values).filter(([, v]) => v.trim());
  const ready = of ? said.length > 0 : name.trim() !== "";
  const save = async () => {
    setBusy(true);
    setWhy("");
    const fields = Object.fromEntries(said.map(([id, v]) => [id, valued(def.fields.find((f) => f.id === id) as PackField, v)]));
    const key = of?.key ?? `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "one"}-${newId().slice(0, 4)}`;
    try {
      const [r] = await (await client()).say({ id: newId(), space, is: "saw", from: from.trim() || "seen by me", record: { kind: def.id, key, ...(of ? {} : { name: name.trim() }), ...(said.length ? { fields } : {}) } });
      if (r?.was !== "kept") return setWhy(r && "says" in r && r.says ? r.says.replace(/ \[[^\]]+\]/g, "") : "It wasn't kept.");
      note(`Kept. ${(r.says ?? "").replace(/ \[[^\]]+\]/g, "")}`);
      // A record and what it names are both drawn from it: every taught kind on screen, before the rest.
      seeAgain((q) => !q.brief && `${q.kind ?? ""}${partsOfAddress(q.at ?? "").kind}`.includes("/"));
      done();
    } catch (e) {
      setWhy(`${(e as Error).message} It may not have been kept.`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="space-y-3" onSubmit={(e) => (e.preventDefault(), void save())}>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-3 gap-y-2">
        {!of && (
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Name</span>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
          </label>
        )}
        {def.fields.map((f) => <Field key={f.id} f={f} space={space} value={values[f.id] ?? ""} set={(v) => setValues((x) => ({ ...x, [f.id]: v }))} />)}
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Where you read it</span>
          <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Seen by me" className={INPUT} />
        </label>
      </div>
      {why && <p role="alert" className="text-sm text-destructive">{why}</p>}
      <div className="flex gap-2">
        {ready && <Button size="sm" type="submit" disabled={busy}>{busy ? "Keeping…" : "Keep it"}</Button>}
        <Button size="sm" type="button" variant="ghost" onClick={done}>Cancel</Button>
      </div>
    </form>
  );
}

export function AddRecord({ def, space }: { def: OwnKind; space: string }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="border-t border-border/70 px-3 py-2">
      {adding ? <ReadForm def={def} space={space} done={() => setAdding(false)} /> : <button type="button" onClick={() => setAdding(true)} className={cn("min-h-6 rounded-item text-sm text-muted-foreground hover:text-foreground pointer-coarse:min-h-10", FOCUS_RING)}>Add a {def.one.toLowerCase()}</button>}
    </div>
  );
}

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
// A link that's one of the fields is opened from the field, and not listed again.
const fieldOf = (l: Link, values: Row["values"]) => values.find((v) => v.label.toLowerCase() === l.as && v.value !== null);
export const linksBeside = (links: Link[], values: Row["values"]) => links.filter((l) => !fieldOf(l, values));
// What's known of something, a line each. What somebody only thinks is said as theirs, and what nobody has
// read is named once, together: on a new record that's most of it.
export function Fields({ values, links = [], own }: { values: Row["values"]; links?: Link[]; own: boolean }) {
  const unread = own ? values.filter((v) => v.value === null && !v.guess) : [];
  const said = (v: Row["values"][number]) => {
    const to = links.find((l) => fieldOf(l, values) === v);
    if (to) return <a className="underline underline-offset-4" href={hashOf(to.to)}>{v.value}</a>;
    if (v.value === null) return v.guess ? `Not read. ${v.guess.by.name} thinks ${v.guess.value}` : "Not measured";
    return isDay(v.value) ? shortDay(v.value) : `${v.unit === "$" ? "$" : ""}${v.value}${v.unit && v.unit !== "$" ? ` ${v.unit}` : ""}`;
  };
  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {values.filter((v) => !unread.includes(v)).map((v) => (
          <div key={v.id} className="contents">
            <dt className="text-muted-foreground">{v.label}</dt>
            <dd className="tabular-nums">{said(v)}</dd>
          </div>
        ))}
      </dl>
      {unread.length > 0 && <p className="text-muted-foreground">Not known yet: {unread.map((v) => v.label.toLowerCase()).join(", ")}.</p>}
    </div>
  );
}

// An open record: adding what was read since, and what names it.
export function RecordParts({ t, groups }: { t: Thing; groups: Group[] }) {
  const p = partsOfAddress(t.at);
  const def = useOwnKinds(p.space).find((k) => k.id === p.kind);
  const [reading, setReading] = useState(false);
  const named = groups.filter((g) => g.kind.includes("/") && g.things.length);
  return (
    <>
      {def && (reading ? <ReadForm def={def} space={p.space} of={{ key: p.id }} done={() => setReading(false)} /> : <Button size="sm" variant="outline" onClick={() => setReading(true)}>Add what you read</Button>)}
      {named.map((g) => (
        <section key={g.kind} aria-label={g.label} className="space-y-1 border-t border-border pt-3">
          <h3 className="font-medium">{g.label} <span className="font-normal text-muted-foreground tabular-nums">{g.total}</span></h3>
          <ul>
            {g.things.map((x) => (
              <li key={x.at} className="border-b border-border/60 py-1">
                <a className="flex items-baseline gap-2 hover:underline" href={hashOf(x.at)}>
                  <span className="min-w-0 flex-1">{x.name}</span>
                  <span className="shrink-0 text-muted-foreground">{[x.state?.label, x.day ? shortDay(x.day) : ""].filter(Boolean).join(", ")}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
