// Every yes, with where it was said (docs/canvas.md "Trust", docs/adr/0001). On this machine Tract can't
// tell a person from a program, so the boundary is honest instead: a person's yes is said in the app
// ("app") or typed at a terminal ("terminal"), and recorded here with what it said yes to. What Tract locks
// by itself (a fact the code proves) is "tract". The first time a product is seen, what its file already
// held is kept as "before".
//
// The .tract file carries approvals and fact locks, so anything that can edit the file can write one.
// `unexplained` names each approval or lock in the file that no record here explains: a hand edit, an
// agent's forgery, or a yes said on another computer. `tract check` fails on them.

import type { Sql } from "../shared/sql.ts";
import { num, str } from "../shared/sql.ts";
import type { Tract } from "./files.ts";

export const YES_BY = ["app", "terminal", "tract", "before"] as const;
export type YesBy = (typeof YES_BY)[number];
// A person's yes comes from one of these two.
export type PersonBy = Extract<YesBy, "app" | "terminal">;

export const YES_KINDS = ["approve", "lock", "keep_run", "keep_race", "keep_change", "accept", "ship", "outcome", "budget", "adopt", "baseline", "offer", "cut", "double_down"] as const;
export type YesKind = (typeof YES_KINDS)[number];

export interface Yes {
  id: number;
  product: string;
  kind: YesKind;
  subject: string;
  print: string;
  by: YesBy;
  at: string;
}

export interface Yeses {
  record(product: string, kind: YesKind, subject: string, print: string, by: YesBy): Promise<void>;
  list(product: string, kind?: YesKind): Promise<Yes[]>;
  // Whether this product has been seen since yeses were recorded (its baseline is taken).
  seen(product: string): Promise<boolean>;
}

export const createYeses = (db: Sql): Yeses => ({
  async record(product, kind, subject, print, by) {
    await db.run("insert into yeses (product, kind, subject, print, by, at) values (?, ?, ?, ?, ?, ?)", product, kind, subject, print, by, new Date().toISOString());
  },
  async list(product, kind) {
    const rows = kind ? await db.all("select * from yeses where product = ? and kind = ? order by id", product, kind) : await db.all("select * from yeses where product = ? order by id", product);
    return rows.map((r) => ({ id: num(r.id), product: str(r.product), kind: str(r.kind) as YesKind, subject: str(r.subject), print: str(r.print), by: str(r.by) as YesBy, at: str(r.at) }));
  },
  async seen(product) {
    return Boolean(await db.one("select 1 from yeses where product = ? and kind = 'baseline' limit 1", product));
  },
});

// What the file says yes to: each piece of copy's approval (by its hash) and each fact's lock (by its print).
export type FileYes = { kind: "approve" | "lock"; subject: string; print: string; label: string };

export const fileYeses = (d: Tract): FileYes[] => [
  ...Object.entries(d.assets).flatMap(([id, a]) => (a.approved ? [{ kind: "approve" as const, subject: id, print: a.approved.hash, label: a.title?.trim() || id }] : [])),
  ...d.facts.flatMap((f) => (f.confirmed ? [{ kind: "lock" as const, subject: f.id.toLowerCase(), print: f.confirmed.print, label: f.says }] : [])),
];

const key = (kind: string, subject: string, print: string) => `${kind}\u0000${subject}\u0000${print}`;

// Each approval or lock in the file that no recorded yes explains, in a plain sentence.
export const unexplained = (d: Tract, records: Yes[]): { yes: FileYes; says: string }[] => {
  const known = new Set(records.map((r) => key(r.kind, r.subject, r.print)));
  return fileYeses(d)
    .filter((y) => !known.has(key(y.kind, y.subject, y.print)))
    .map((y) => ({
      yes: y,
      says: `${y.kind === "approve" ? `The copy “${y.label}” is marked approved` : `The fact “${y.label}” is marked confirmed`} in the .tract file, but nobody said yes to it in Tract on this computer: an edit by hand or by an agent, or a yes on another computer. If it was you, run tract check --adopt at your keyboard; if not, take it out of the file.`,
    }));
};
