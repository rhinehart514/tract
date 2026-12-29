// What the map reads, all of it by `look`. One watch on every flow at once says when anything moved; the
// rest is read again after it, so the whole map holds one request open.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Address, Thing } from "@protocol/types.ts";
import { client, useLook, useOnce } from "@/lib/protocol";
import { feedsOf, readBusiness, readLoop, readPerson, readWaits, type Business, type Feeding, type Loop, type Person, type Waits } from "./model";

const PAGES = 30;
const read = async (at: Address, kind: string): Promise<Thing[]> => {
  const c = await client();
  const out: Thing[] = [];
  let after: string | null = null;
  for (let n = 0; n < PAGES && (n === 0 || after); n++) {
    const s = await c.look({ ...(at ? { at } : {}), kind, limit: 200, ...(after ? { after } : {}) });
    const g = s.groups.find((x) => x.kind === kind);
    out.push(...(g?.things ?? []));
    after = g?.more ?? null;
  }
  return out;
};
let kept: Person[] = [];
// Everyone on the way, a dot each, read again after anything moves.
const usePeople = (tick: number, space: string): Person[] | null => {
  const [people, setPeople] = useState<Person[] | null>(!space && kept.length ? kept : null);
  useEffect(() => {
    if (!tick) return;
    let on = true;
    // Changes tend to come together.
    const late = window.setTimeout(() => {
      void (async () => {
        const next = (await read(space, "step")).flatMap((t) => readPerson(t) ?? []);
        if (!space) kept = next;
        if (on) setPeople(next);
      })().catch(() => undefined);
    }, people ? 500 : 0);
    return () => {
      on = false;
      window.clearTimeout(late);
    };
  }, [tick, space]); // eslint-disable-line react-hooks/exhaustive-deps
  return people;
};

export interface MapData {
  businesses: Business[];
  loops: Loop[];
  feeding: Feeding[];
  people: Person[];
  waits: Waits[];
  next: Thing | null;
  ready: boolean;
  error: Error | null;
  stale: boolean;
  tick: number;
  again: () => void;
  retry: () => void;
}
// `space`: the map of one business, as its own page shows it. It's read once per change, not watched.
export const useMapData = (space = ""): MapData => {
  const all = useLook(space ? null : { kind: "flow", limit: 200 });
  const moved = useOnce(space ? { at: space, limit: 24 } : null);
  const only = useOnce(space ? { at: space, kind: "flow", limit: 200 } : null);
  const seen = space ? only.seen : all.seen;
  // A yes changes what waits without changing any loop, so whoever gives one here says so.
  const [answered, setAnswered] = useState(0);
  const again = useCallback(() => setAnswered((n) => n + 1), []);
  const tick = (space ? (only.seen ? 1 : 0) : all.tick) + answered;
  // Only the businesses: the whole home is far more work, and the first picture waits on this.
  const root = useOnce(tick ? { kind: "product", limit: 200 } : null, tick).seen;
  // What waits, who's on the way and what to fix come after the cards are up: asked together with
  // them, they're all answered by one store and the first picture is the slowest of them.
  const drawn = Boolean(seen && root);
  const waiting = useOnce(drawn ? (space ? { at: space, kind: "waiting", limit: 200 } : { kind: "waiting", limit: 200 }) : null, space ? (moved.seen ? 1 : 0) : tick).seen;
  const things = useMemo(() => seen?.groups.find((g) => g.kind === "flow")?.things ?? [], [seen]);
  const loops = useMemo(() => things.map(readLoop), [things]);
  const businesses = useMemo(
    () => (root?.groups.find((g) => g.kind === "product")?.things ?? []).map(readBusiness).filter((b) => !space || b.space === space),
    [root, space],
  );
  const feeding = useMemo(() => feedsOf(loops), [loops]);
  const people = usePeople(drawn ? tick : 0, space);
  // Asked for by kind: it's worked out only when something wants it.
  const next = useOnce(space || !drawn ? null : { kind: "next" }, tick).seen?.groups.find((g) => g.kind === "next")?.things[0] ?? null;
  const waits = useMemo(() => readWaits(waiting?.groups.find((g) => g.kind === "waiting")?.things ?? []), [waiting]);
  return {
    businesses,
    loops,
    feeding,
    people: people ?? [],
    waits,
    next,
    ready: drawn,
    error: (space ? only.error : all.error) ?? null,
    stale: !space && all.old !== null,
    tick,
    again,
    retry: all.retry,
  };
};
