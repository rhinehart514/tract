// The last of each screen, kept in this browser, so Cofork opens on what was there and brings it up to
// date behind it. Nothing here is the truth of anything: it's only ever shown until the answer is in, and
// it says how old it is when that takes a moment (protocol.ts). It stays on this computer, it's let go of
// when the page is another build's (what's in an answer may have changed), and Cofork online keeps none of
// it: there, a business is only where its owner can take it out whole (docs/hosted.md).

import { HOSTED } from "./hosted";

export interface Kept<T = unknown> {
  // When it was last right (ms).
  at: number;
  v: T;
}
const BUILD = typeof __TRACT_COMMIT__ === "string" ? __TRACT_COMMIT__ : "";
const LONGEST = 30 * 86_400_000;
// Enough for every business and what was last open in each.
const MOST = 120;
const SETTLE = 400;
const on = !HOSTED && typeof indexedDB !== "undefined";

let db: Promise<IDBDatabase> | null = null;
const open = (): Promise<IDBDatabase> =>
  (db ??= new Promise((ok, no) => {
    const r = indexedDB.open("cofork-screens", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("seen");
    r.onsuccess = () => {
      // Somebody clearing this browser isn't held up by an open page.
      r.result.onversionchange = () => (r.result.close(), (db = null));
      ok(r.result);
    };
    r.onerror = () => no(r.error ?? new Error("Nothing is kept here."));
  }));

// All of it, once, as the page starts. A browser that keeps nothing, or is slow to say, holds nobody up.
export const restore = async (within = 400): Promise<Map<string, Kept>> => {
  const none = new Map<string, Kept>();
  if (!on) return none;
  const read = async (): Promise<Map<string, Kept>> => {
    const t = (await open()).transaction("seen", "readwrite");
    const s = t.objectStore("seen");
    const [ks, vs] = [s.getAllKeys(), s.getAll() as IDBRequest<Kept[]>];
    await new Promise<void>((ok, no) => {
      vs.onsuccess = () => ok();
      vs.onerror = () => no(vs.error ?? new Error("Not read."));
    });
    const all = ks.result.map((k, i) => [k as string, vs.result[i] as Kept] as const);
    if (all.find(([k]) => k === "build")?.[1]?.v !== BUILD) {
      s.clear();
      s.put({ at: Date.now(), v: BUILD }, "build");
      return none;
    }
    const good = all.filter(([k, x]) => k !== "build" && Date.now() - x.at < LONGEST).sort((a, b) => b[1].at - a[1].at).slice(0, MOST);
    const stay = new Set(["build", ...good.map(([k]) => k)]);
    for (const [k] of all) if (!stay.has(k)) s.delete(k);
    return new Map(good);
  };
  return Promise.race([read().catch(() => none), new Promise<typeof none>((r) => setTimeout(() => r(none), within))]);
};

const unsaved = new Map<string, Kept>();
let timer: number | undefined;
const save = () => {
  window.clearTimeout(timer);
  timer = undefined;
  const all = [...unsaved];
  unsaved.clear();
  if (!all.length) return;
  open()
    .then((d) => {
      const s = d.transaction("seen", "readwrite").objectStore("seen");
      for (const [k, x] of all) s.put(x, k);
    })
    .catch(() => undefined);
};
export const keep = (key: string, v: unknown): void => {
  if (!on) return;
  unsaved.set(key, { at: Date.now(), v });
  timer ??= window.setTimeout(save, SETTLE);
};
if (on && typeof window !== "undefined") window.addEventListener("pagehide", save);
