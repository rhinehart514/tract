// What the picture reads, all through the protocol like any other client: what the product's made of with
// what's known of each part, the agents on it, and what a person can say about where one is.

import { useMemo, useState } from "react";
import type { Piece, Picture } from "@core/picture.ts";
import type { Facts, Whole } from "@core/picturefacts.ts";
import { shapeOf, type Shape, type ShapeId } from "@core/shape.ts";
import type { Can, Thing } from "@protocol/types.ts";
import { note } from "@/lab/shell/ctx";
import { receiptWords } from "@/lab/shell/data";
import { sayMine, useLook } from "@/lib/protocol";

export interface PictureData extends Picture {
  facts: Record<string, Facts>;
  whole: Whole | null;
  shape: Shape;
}
export const pictureQuery = (space: string) => ({ at: space, kind: "picture" });
const firstIn = (things: Thing[] | undefined) => things?.[0];
export const usePicture = (space: string) => {
  const { seen, error, tick, retry } = useLook(useMemo(() => pictureQuery(space), [space]));
  const thing = firstIn(seen?.groups.find((g) => g.kind === "picture")?.things);
  // It's drawn the new way as it's pressed, and goes back if that couldn't be written down.
  const [chose, setChose] = useState<{ to: ShapeId | "auto"; was: string } | null>(null);
  const data = useMemo((): PictureData | null => {
    const d = thing?.data as unknown as (Omit<PictureData, "shape" | "whole"> & { shape?: Shape; whole: (Omit<Whole, "jobs"> & { jobs?: Whole["jobs"] }) | null }) | undefined;
    if (!d) return null;
    // A screen kept from before these were read still opens.
    const own = shapeOf(d.pieces);
    const shape = d.shape ?? { is: own.is, pick: own.is, why: own.why, yours: false };
    const now = chose && chose.was === `${shape.is}${shape.yours}` ? { ...shape, is: chose.to === "auto" ? shape.pick : chose.to, yours: chose.to !== "auto" } : shape;
    return { ...d, whole: d.whole && { ...d.whole, jobs: d.whole.jobs ?? [] }, shape: now };
  }, [thing, chose]);
  const draw = (to: ShapeId | "auto") => {
    const had = (thing?.data as unknown as { shape?: Shape } | undefined)?.shape;
    setChose({ to, was: `${had?.is}${had?.yours}` });
    const back = (says: string) => (setChose(null), note(says, true));
    void sayMine({ space, act: "show-as", on: space, input: { as: to } }).then(
      (r) => ((o) => (o.bad ? back(o.says) : undefined))(receiptWords(r)),
      (e: Error) => back(`${e.message} Nothing was changed.`),
    );
  };
  return { data, draw, says: thing?.says ?? "", name: thing?.name ?? "", read: seen !== null, error, tick, retry };
};

export interface CoderData {
  // Every name its tool gave it, apart by spaces.
  session: string;
  agent: string;
  app: string;
  title: string;
  doing: "running" | "idle" | "waiting" | "unseen";
  branch: string;
  folder: string;
  since: string;
  open: string;
  work: string | null;
  on: { key: string | null; name: string; isNew: boolean; at: string; yours: boolean; said: string | null } | null;
  guesses: { key: string; name: string }[];
  files: number;
}
export interface Coder extends CoderData {
  at: string;
  says: string;
  can: Can[];
}
export const DOING: Record<CoderData["doing"], string> = { running: "Running", waiting: "Waiting for you", idle: "Idle", unseen: "Can’t see if it’s running" };
export const useCoders = (space: string): { all: Coder[]; ready: boolean } => {
  const { seen } = useLook(useMemo(() => ({ at: space, kind: "coder" }), [space]));
  const all = useMemo(() => (seen?.groups.find((g) => g.kind === "coder")?.things ?? []).map((t): Coder => ({ ...(t.data as unknown as CoderData), at: t.at, says: t.says, can: t.can ?? [] })), [seen]);
  return { all, ready: seen !== null };
};
// The part an agent is shown on: the person's answer when they gave one, else its own word. It moves as
// it's pressed, and goes back if that couldn't be written down.
export const useMoving = (space: string, all: Coder[], pieces: readonly Piece[]) => {
  const [moved, setMoved] = useState<ReadonlyMap<string, { key: string | null; name: string; was: string }>>(new Map());
  const coders = useMemo(() => all.map((c): Coder => {
    const m = moved.get(c.at);
    return m && m.was === `${c.on?.key}${c.on?.at}` ? { ...c, says: m.key ? `You said ${c.agent} is on ${m.name}.` : `You said ${c.agent} is on no one part.`, on: { key: m.key, name: m.name, isNew: false, at: c.on?.at ?? "", yours: true, said: c.on?.yours ? c.on.said : (c.on?.name ?? null) } } : c;
  }), [all, moved]);
  const move = (c: Coder, key: string | null) => {
    const from = all.find((x) => x.at === c.at) ?? c;
    setMoved((was) => new Map(was).set(c.at, { key, name: pieces.find((p) => p.key === key)?.name ?? "", was: `${from.on?.key}${from.on?.at}` }));
    const back = (says: string) => {
      setMoved((was) => new Map([...was].filter(([k]) => k !== c.at)));
      note(says, true);
    };
    void sayMine({ space, act: "move-agent", on: space, input: { session: c.session, part: key ?? "none" } }).then(
      (r) => ((o) => (o.bad ? back(o.says) : undefined))(receiptWords(r)),
      (e: Error) => back(`${e.message} Nothing was moved.`),
    );
  };
  return { coders, move };
};

// "3 hours ago", short enough for a line.
export const agoWords = (at: string | number): string => {
  const ms = Date.now() - (typeof at === "number" ? at : Date.parse(at));
  if (!Number.isFinite(ms)) return "";
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  const d = Math.round(h / 24);
  return d < 45 ? `${d} ${d === 1 ? "day" : "days"} ago` : new Date(at).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
};
export const num = (n: number): string => n.toLocaleString("en-US");
const SIGN: Record<string, string> = { USD: "$", EUR: "€", GBP: "£" };
export const sumsOf = (totals: readonly [string, number][]): string => totals.map(([c, n]) => (SIGN[c] ? `${SIGN[c]}${num(Math.round(n))}` : `${num(Math.round(n))} ${c}`)).join(" + ");
