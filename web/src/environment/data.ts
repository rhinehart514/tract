// A pane's rows, read as anyone reads them: one kind, its conditions, what's picked elsewhere, followed
// as it changes. And what's done to them: one ask, or the same ask to every ticked row (`each`).

import { useEffect, useMemo, useState } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import type { Can, Look, Receipt, Thing } from "@protocol/types.ts";
import type { Surface } from "@core/workspace.ts";
import { client, sayMine, useLook } from "@/lib/protocol";
import { note } from "@/lab/shell/ctx";
import { receiptWords } from "@/lab/shell/data";
import { remember } from "@/lab/shell/undo";

export interface Row {
  at: string;
  space: string;
  name: string;
  says: string;
  more: string[];
  state: { id: string; label: string; tone: string } | null;
  day: string;
  // `guess`: what somebody thinks it is, while nobody has read it.
  values: { id: string; label: string; value: string | number | null; unit?: string; guess?: { value: string | number; by: { name: string } } }[];
  data: Record<string, unknown>;
  links: { as: string; to: string; name: string }[];
  can: string[];
  // The same, with what each takes, to ask for one where the row is.
  acts?: Can[];
}

// Authority is kept in one business's records and may hold in others: it's listed under where it holds.
const holdsIn = (t: Thing): string => {
  const where = t.kind === "authority" ? (t.data?.where as string[] | null | undefined) : undefined;
  return where === undefined ? partsOfAddress(t.at).space : where?.length === 1 ? (where[0] ?? "~") : "~";
};
export const rowOf = (t: Thing): Row => ({ at: t.at, space: holdsIn(t), name: t.name, says: t.says, more: t.more ?? [], state: t.state ?? null, day: t.day ?? "", values: t.values ?? [], data: t.data ?? {}, links: t.links ?? [], can: (t.can ?? []).map((c) => c.act), acts: t.can ?? [] });
export const valueOf = (r: Row, id: string) => r.values.find((v) => v.id === id)?.value ?? null;

// ---- looking

const PAGE = 200;
const MOST_PAGES = 10;

export interface Asked {
  kind: string;
  // The business, or "*" for every one.
  space: string;
  where?: NonNullable<Surface["look"]>["where"];
  text?: string;
  order?: { by: string; up?: boolean };
  // What's picked elsewhere: only what the record ties to it.
  of?: string | null;
}
export const queryOf = (a: Asked): Look => {
  const where = [...(a.where ?? []), ...(a.of ? [{ field: "of", is: a.of }] : [])];
  return { kind: a.kind, limit: PAGE, ...(a.space === "*" ? {} : { at: addressOf(a.space) }), ...(where.length ? { where } : {}), ...(a.text ? { text: a.text } : {}), ...(a.order ? { order: a.order } : {}) };
};

export interface Rows {
  // Null only before anything at all has been read.
  rows: Row[] | null;
  total: number;
  // What's drawn is from before the last change in what was asked.
  stale: boolean;
  error: Error | null;
  retry: () => void;
}

export function useRows(asked: Asked | null): Rows {
  const q = asked ? queryOf(asked) : null;
  const key = q ? JSON.stringify(q) : "";
  const first = useLook(q);
  const group = first.seen?.groups.find((g) => g.kind === asked?.kind);
  const more = group?.more ?? null;
  const [rest, setRest] = useState<{ key: string; things: Thing[] }>({ key: "", things: [] });
  const version = first.seen?.version;
  useEffect(() => {
    let on = true;
    if (!more) return;
    void (async () => {
      const c = await client();
      const things: Thing[] = [];
      const base = JSON.parse(key) as Look;
      let after: string | null = more;
      for (let n = 1; after && n < MOST_PAGES; n++) {
        const s = await c.look({ ...base, after });
        const g = s.groups.find((x) => x.kind === base.kind);
        things.push(...(g?.things ?? []));
        after = g?.more ?? null;
      }
      if (on) setRest({ key, things });
    })().catch((e: Error) => note(e.message, true));
    return () => {
      on = false;
    };
  }, [key, version, more]);
  const now = useMemo(() => {
    if (!first.seen) return null;
    const things = [...(group?.things ?? []), ...(more && rest.key === key ? rest.things : [])];
    return [...new Map(things.map((t) => [t.at, rowOf(t)])).values()];
  }, [first.seen, group, more, rest, key]);
  // Narrowing never blanks a pane: what was there stays until the new answer is in.
  const total = group?.total ?? 0;
  const [had, setHad] = useState<{ rows: Row[] | null; total: number }>({ rows: null, total: 0 });
  if (now && (had.rows !== now || had.total !== total)) setHad({ rows: now, total });
  return { rows: now ?? had.rows, total: now ? total : had.total, stale: !now, error: now || !key ? null : first.error, retry: first.retry };
}

// ---- saying

// The server says how an agent would undo a bulk ask; a person has the rows in front of them.
const plain = (says: string): string => says.replace(/ Undo all of it with .*$/, "");

// The person's own ask, and what came of it said where they are. `back`: what takes it back, once done.
export const run = async (w: { space: string; act: string; on?: string; input: Record<string, unknown> }, back?: { says: string; run: () => Promise<string> }): Promise<Receipt | null> => {
  try {
    const r = await sayMine(w);
    if (back && r.was === "done") remember(back);
    const out = receiptWords(r);
    note(plain(out.says), out.bad);
    return r;
  } catch (e) {
    note(`${(e as Error).message} It may not have been sent.`, true);
    return null;
  }
};

export interface Came {
  says: string;
  rows: { on: string; was: string; says: string }[];
  // What undoing all of it is asked with, when it can be.
  of: { space: string; at: string } | null;
}
const UNDOABLE = new Set(["set-goal", "pick-up", "hand-off", "put-away", "bring-back"]);

// One ask over every ticked row. One business's stays in it; more than one is asked of all of them.
export const each = async (act: string, on: string[], input: Record<string, unknown>): Promise<Came | null> => {
  const spaces = new Set(on.map((a) => partsOfAddress(a).space));
  const space = spaces.size === 1 ? ([...spaces][0] ?? "~") : "~";
  try {
    const r = await sayMine({ space, act: "each", input: { do: act, input, on } });
    if (r.was !== "done") return { says: receiptWords(r).says, rows: [], of: null };
    return { says: plain(r.says), rows: (r.rows ?? []).map((x, i) => ({ on: x.on ?? on[i] ?? "", was: x.was, says: x.says ?? "" })), of: UNDOABLE.has(act) ? { space, at: r.at } : null };
  } catch (e) {
    note(`${(e as Error).message} It may not have been sent.`, true);
    return null;
  }
};

// One field of an objective changed by hand, with what puts it back.
export const goalInput = (field: string, value: string): Record<string, unknown> => (field === "name" ? { goal: value } : { [field]: value === "" ? null : field === "money" || field === "order" ? Number(value) : value });
export const editGoal = (r: Row, field: string, value: string): Promise<Receipt | null> => {
  const was: unknown = valueOf(r, field) ?? r.data[field];
  const before = field === "name" ? r.name : typeof was === "string" || typeof was === "number" ? String(was) : "";
  const back = { says: `${r.name}: put back`, run: async () => ((await run({ space: r.space, act: "set-goal", on: r.at, input: goalInput(field, before) })) ? "" : "It couldn't be put back.") };
  return run({ space: r.space, act: "set-goal", on: r.at, input: goalInput(field, value) }, back);
};
