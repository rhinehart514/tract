// This app as a client of the Tract protocol (src/protocol/README.md): the only way the home reads or
// does anything. It enrols once per browser, keeps what it has seen so going back is instant and opening
// it again starts from the last of each screen (kept.ts), and looks again at whatever is on screen when
// the server says something moved, and every few seconds for what moves without saying.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createClient, newId, partsOfAddress, Refused, type Client } from "@protocol/client.ts";
import { canonical, digestOf, makeKey, signWant } from "@protocol/sign.ts";
import { keep, type Kept } from "./kept";
import { inMacApp } from "./macport";
import type { Address, Can, Group, Look, Plan, Receipt, Seen, Statement, Thing, Want } from "@protocol/types.ts";

export const DOOR = "/tract/v0";

// ---- who this browser is

// The private half can't be read out of the browser, by this page or any other: it can only sign.
// The Mac app keeps it in memory alone. A web view keeps such a key under one in the Keychain, and an app
// that was made again is one the Keychain doesn't know: it holds the page still until someone types their
// password. So each opening makes a new private half for the same key, and only its token is kept.
interface Me {
  token: string;
  private: CryptoKey;
  public: string;
}
const open = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const r = indexedDB.open("tract-protocol", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("me");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error("This browser keeps nothing."));
  });
const kept = async <T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> => {
  try {
    const db = await open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const r = run(db.transaction("me", mode).objectStore("me"));
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error ?? new Error("Not kept."));
      });
    } finally {
      db.close();
    }
  } catch {
    // A private window keeps nothing: this tab enrols for itself, and again next time.
    return undefined;
  }
};
const TOKEN = "tract:mac:token";
const enrol = async (had?: Me): Promise<Me> => {
  const was = inMacApp ? localStorage.getItem(TOKEN) : null;
  const k: Pick<Me, "private" | "public"> = had ?? (await makeKey().then((m) => ({ private: m.key.privateKey, public: m.public })));
  const launch = document.querySelector<HTMLMetaElement>('meta[name="tract-key"]')?.content ?? "";
  const r = await fetch("/api/key", { method: "POST", headers: { "content-type": "application/json", "x-tract-key": launch }, body: JSON.stringify({ public: k.public, name: "You", ...(was ? { was } : {}) }) });
  if (!r.ok) throw new Refused(r.status === 403 ? "Tract has started again since this page was opened. Reload the page." : `Tract wouldn't let this page in (${r.status}).`, r.status);
  const me: Me = { token: ((await r.json()) as { token: string }).token, private: k.private, public: k.public };
  if (inMacApp) localStorage.setItem(TOKEN, me.token);
  else await kept("readwrite", (s) => s.put(me, "me"));
  return me;
};

let me: Promise<Me> | null = null;
const whoami = (): Promise<Me> => {
  me ??= inMacApp ? enrol() : kept("readonly", (s) => s.get("me") as IDBRequest<Me | undefined>).then((had) => had ?? enrol());
  // One that failed is tried again by whoever asks next.
  me.catch(() => (me = null));
  return me;
};
// An ended key is replaced quietly, once for however many requests found out together.
const again = (was: Me): Promise<Me> => {
  const now = whoami().then((m) => (m.token === was.token ? null : m));
  return now.then((m) => {
    if (m) return m;
    me = enrol(was);
    me.catch(() => (me = null));
    return me;
  });
};

// A request out longer than this isn't coming back.
const HUNG = 40_000;
const send: typeof fetch = async (url, init = {}) => {
  const go = (m: Me) => {
    const headers = new Headers(init.headers);
    headers.set("authorization", `Bearer ${m.token}`);
    const late = AbortSignal.timeout(HUNG);
    return fetch(url, { ...init, headers, signal: init.signal ? AbortSignal.any([init.signal, late]) : late });
  };
  const m = await whoami();
  const r = await go(m);
  return r.status === 401 ? go(await again(m)) : r;
};

let made: Promise<Client> | null = null;
export const client = (): Promise<Client> => {
  made ??= whoami().then((m) => createClient({ url: DOOR, token: m.token, key: m.private, fetch: send }));
  made.catch(() => (made = null));
  return made;
};

// ---- what has been seen

export interface Looked {
  seen: Seen | null;
  // Why there's nothing to show, or why what's shown can't be brought up to date.
  error: Error | null;
  // When it last was right (ms), once it may no longer be; null while it's current.
  old: number | null;
  // Goes up each time the server confirms it, changed or not.
  tick: number;
}
interface Cell {
  key: string;
  at: Looked;
  right: number;
  subs: Set<() => void>;
  stop: AbortController | null;
  late: number | undefined;
  asked: Promise<void> | null;
  // The server has confirmed it since this page opened. What's only kept from last time never counts as fresh.
  live: boolean;
  // When it was last written down (kept.ts).
  saved: number;
  // One more look, for something that changed while one was on its way.
  next: Promise<void> | null;
}
const cells = new Map<string, Cell>();
const EMPTY: Looked = { seen: null, error: null, old: null, tick: 0 };
const keyOf = (q: Look) => JSON.stringify(q);
const cellOf = (q: Look): Cell => {
  const k = keyOf(q);
  let c = cells.get(k);
  if (!c) cells.set(k, (c = { key: k, at: EMPTY, right: 0, subs: new Set(), stop: null, late: undefined, asked: null, next: null, live: false, saved: 0 }));
  return c;
};
// Names by address, so a link that carries only an address can still be read.
const names = new Map<Address, string>();
export const nameOf = (at: Address): string => names.get(at) ?? (partsOfAddress(at).id || partsOfAddress(at).space || "Everything");
const learn = (s: Seen) => {
  for (const t of [...(s.thing ? [s.thing] : []), ...s.groups.flatMap((g) => g.things)]) names.set(t.at, t.name);
  for (const p of s.path) names.set(p.to, p.name);
};
const put = (c: Cell, next: Partial<Looked>) => {
  c.at = { ...c.at, ...next };
  for (const f of c.subs) f();
  for (const f of anyone) f();
};
const anyone = new Set<() => void>();
// It's looked at again every few seconds: nothing heard for longer than this means nobody is answering.
const QUIET = 20_000;
// One dropped connection that's back at once isn't worth a word.
const GRACE = 1500;
// What's kept from last time is shown at once, and says so unless the answer is right behind it.
const CATCH_UP = 700;
const lateIn = (c: Cell, ms: number) => {
  window.clearTimeout(c.late);
  c.late = window.setTimeout(() => c.at.seen && put(c, { old: c.right }), ms);
};
const good = (c: Cell, s: Seen | null) => {
  c.right = Date.now();
  c.live = true;
  if (s?.thing) learn(s);
  put(c, { ...(s?.thing ? { seen: s } : {}), error: null, old: null, tick: c.at.tick + 1 });
  if (c.subs.size) lateIn(c, QUIET);
  else window.clearTimeout(c.late);
  const now = c.at.seen;
  if (now && (s?.thing || c.right - c.saved > 60_000)) {
    c.saved = c.right;
    keep(`look ${c.key}`, now);
  }
};
// What was on each screen when this browser last had it, before anything is drawn.
export const begin = (kept: ReadonlyMap<string, Kept>): void => {
  for (const [k, x] of kept) {
    if (!k.startsWith("look ")) continue;
    const c = cellOf(JSON.parse(k.slice(5)) as Look);
    if (c.at.seen) continue;
    c.at = { ...EMPTY, seen: x.v as Seen };
    c.right = x.at;
    learn(x.v as Seen);
  }
};
// Resolves once what the screen opens on has been answered (early, below).
let gate: Promise<void> = Promise.resolve();
const AGAIN = 4000;
// The Mac app with its window closed still counts, in less of a hurry.
const AWAY = 15_000;
// Who is waiting to look again. The server says when anything it holds moves (hooks/useLiveEvents.ts),
// and everyone looks then; what moves without it saying (git, a file) is found by looking anyway. No
// request is ever held open for it: a browser gives one address six connections however many tabs are
// open, and two tabs holding four each left the second one blank for half a minute.
const waiting = new Set<() => void>();
const APART = 400;
let last = 0;
let soon: number | undefined;
export const moved = (): void => {
  if (soon !== undefined) return;
  soon = window.setTimeout(() => {
    soon = undefined;
    last = Date.now();
    for (const f of [...waiting]) f();
  }, Math.max(0, last + APART - Date.now()));
};
const until = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((r) => {
    const done = () => {
      window.clearTimeout(t);
      waiting.delete(done);
      signal.removeEventListener("abort", done);
      r();
    };
    const t = window.setTimeout(done, ms);
    waiting.add(done);
    signal.addEventListener("abort", done);
  });
// Looks, and looks again, for as long as it's wanted. `see` hears what's there when it changes.
export const watch = async (q: Look, see: (s: Seen) => void, signal: AbortSignal, down: (e: Error | null) => void = () => undefined, had?: string): Promise<void> => {
  let version = had;
  for (let slow = 500; !signal.aborted; ) {
    try {
      // Enrolling can fail too, and is tried again the same way.
      const s = await (await client()).look({ ...q, ...(version ? { unless: version } : {}) }, signal);
      if (signal.aborted) return;
      if (s.thing) see(s);
      else down(null);
      version = s.version;
      slow = 500;
      await until(inMacApp && document.hidden ? AWAY : AGAIN, signal);
    } catch (e) {
      if (signal.aborted) return;
      down(e as Error);
      await new Promise((r) => setTimeout(r, slow));
      slow = Math.min(slow * 2, 15_000);
    }
  }
};
const follow = (q: Look, c: Cell) => {
  if (c.stop) return;
  const stop = new AbortController();
  c.stop = stop;
  // A failure from a look ahead isn't this one's: it's being asked again now.
  if (!c.at.seen && c.at.error) c.at = { ...c.at, error: null };
  // Seen a while ago and not heard about since: said to be old unless an answer comes right away.
  if (c.at.seen) lateIn(c, !c.live ? CATCH_UP : Date.now() - c.right > QUIET ? GRACE : QUIET);
  let failed = false;
  const down = (e: Error | null) => {
    if (stop.signal.aborted) return;
    if (!e) {
      failed = false;
      return good(c, null);
    }
    // Gone, or never there: what was shown isn't old, it's wrong.
    const gone = e instanceof Refused && e.status === 404;
    put(c, { error: e, ...(gone ? { seen: null } : {}) });
    if (!failed && c.at.seen) lateIn(c, GRACE);
    failed = true;
  };
  void gate.then(() => watch(q, (s) => ((failed = false), good(c, s)), stop.signal, down, c.at.seen?.version));
};
const unfollow = (c: Cell) => {
  c.stop?.abort();
  c.stop = null;
  window.clearTimeout(c.late);
};
// A tab nobody can see stops asking. The Mac app goes on for what its Dock count and notifications say.
const HIDDEN = 30_000;
const rests = (q: Look): boolean => !(inMacApp && !q.at && (q.kind === "waiting" || q.kind === "work"));
const following = new Map<Cell, Look>();
if (typeof document !== "undefined") {
  let timer: number | undefined;
  document.addEventListener("visibilitychange", () => {
    window.clearTimeout(timer);
    if (document.hidden) timer = window.setTimeout(() => following.forEach((q, c) => rests(q) && unfollow(c)), HIDDEN);
    else following.forEach((q, c) => follow(q, c));
  });
}

// What's at a place, now and whenever it changes. Null looks at nothing.
export const useLook = (q: Look | null): Looked & { retry: () => void } => {
  const key = q ? keyOf(q) : "";
  const subscribe = useCallback(
    (f: () => void) => {
      if (!key) return () => undefined;
      const look = JSON.parse(key) as Look;
      const c = cellOf(look);
      c.subs.add(f);
      following.set(c, look);
      follow(look, c);
      return () => {
        c.subs.delete(f);
        if (c.subs.size) return;
        following.delete(c);
        unfollow(c);
      };
    },
    [key],
  );
  const at = useSyncExternalStore(subscribe, () => (key ? (cells.get(key)?.at ?? EMPTY) : EMPTY));
  const retry = useCallback(() => {
    if (!key) return;
    const look = JSON.parse(key) as Look;
    const c = cellOf(look);
    unfollow(c);
    follow(look, c);
  }, [key]);
  return useMemo(() => ({ ...at, retry }), [at, retry]);
};

// Whether anything on screen is old, whichever look it came from, and asking for all of it again.
const watchAll = (f: () => void) => (anyone.add(f), () => void anyone.delete(f));
// Looked at once, and on screen now.
const shown = new Map<Cell, number>();
const onScreen = () => [...following.keys(), ...shown.keys()].filter((c) => c.at.old !== null);
// The oldest of it (ms), or null while all of it is current.
const oldest = (): number | null => onScreen().reduce<number | null>((n, c) => Math.min(n ?? Infinity, c.at.old ?? Infinity), null);
// Whether it was asked for and couldn't be had, rather than only being on its way.
const failing = () => onScreen().some((c) => c.at.error !== null);
const retryAll = () => {
  following.forEach((q, c) => {
    unfollow(c);
    follow(q, c);
  });
  for (const c of shown.keys()) if (!following.has(c)) void once(JSON.parse(c.key) as Look, true);
};
export const useStale = () => ({ since: useSyncExternalStore(watchAll, oldest), failing: useSyncExternalStore(watchAll, failing), retry: retryAll });

// Looks once and keeps the answer; a fresh one isn't asked for twice.
const FRESH = 8000;
const once = (q: Look, anew = false): Promise<void> => {
  const c = cellOf(q);
  if (!anew && c.live && c.at.seen && Date.now() - c.right < FRESH) return Promise.resolve();
  // One already on its way was asked before whatever just changed: its answer may not have it.
  if (anew && c.asked) return (c.next ??= c.asked.then(() => ((c.next = null), once(q, true))));
  c.asked ??= gate
    .then(client)
    .then((k) => k.look({ ...q, ...(c.at.seen ? { unless: c.at.seen.version } : {}) }))
    .then(
      (s) => good(c, s),
      (e: Error) => put(c, { error: e }),
    )
    .finally(() => (c.asked = null));
  return c.asked;
};

// ---- a place, and one kind of thing in it

// Every product comes with Everything; deeper, enough of each kind to fill the screen. With a kind, the
// place is all there is of that kind, wherever it is.
export const placeQuery = (at: Address, kind = ""): Look => (kind ? { kind, limit: 200 } : at ? { at, limit: 24 } : { limit: 200 });
const PAGE = 50;
const kindQuery = (at: Address, kind: string): Look => ({ ...(at ? { at } : {}), kind, limit: PAGE });

export interface Listed {
  things: Thing[];
  label: string;
  total: number;
  more: string | null;
}
const lists = new Map<string, Listed>();
const listKey = (at: Address, kind: string) => `${kind} ${at}`;
const read = async (at: Address, kind: string, pages: number): Promise<Listed> => {
  const c = await client();
  const out: Listed = { things: [], label: "", total: 0, more: null };
  const had = new Set<Address>();
  for (let n = 0; n < pages && (n === 0 || out.more); n++) {
    const s = await c.look({ ...kindQuery(at, kind), ...(out.more ? { after: out.more } : {}) });
    learn(s);
    const g: Group | undefined = s.groups.find((x) => x.kind === kind);
    out.label = g?.label ?? out.label;
    out.total = g?.total ?? 0;
    out.more = g?.more ?? null;
    // Something added while paging moves the rest along by one.
    for (const t of g?.things ?? []) {
      if (!had.has(t.at)) out.things.push(t);
      had.add(t.at);
    }
  }
  lists.set(listKey(at, kind), out);
  return out;
};
// All of one kind, whole, as far as it has been paged. Read again whenever `tick` moves, which is
// each time the watch on the place it's in hears from the server.
export const useList = (at: Address, kind: string, pages: number, tick: number): { list: Listed | null; error: Error | null; retry: () => void } => {
  const [, seen] = useState(0);
  const [error, setError] = useState<Error | null>(null);
  const [tries, setTries] = useState(0);
  const latest = useRef(0);
  useEffect(() => {
    if (!pages) return;
    const n = ++latest.current;
    read(at, kind, pages).then(
      () => {
        if (n !== latest.current) return;
        setError(null);
        seen((x) => x + 1);
      },
      (e: Error) => n === latest.current && setError(e),
    );
  }, [at, kind, pages, tick, tries]);
  return { list: pages ? (lists.get(listKey(at, kind)) ?? null) : null, error, retry: () => setTries((x) => x + 1) };
};

// How many kinds are read whole when a place opens; the rest wait to be asked for.
export const OPEN_KINDS = 4;
// What's behind a link, read while the pointer is still on its way.
export const prefetch = (at: Address, kind = ""): void => {
  if (kind) return void once(placeQuery(at, kind));
  void once(placeQuery(at)).then(() =>
    Promise.all((at ? (cellOf(placeQuery(at)).at.seen?.groups ?? []).slice(0, OPEN_KINDS) : []).filter((g) => !lists.has(listKey(at, g.kind))).map((g) => read(at, g.kind, 1))),
  ).catch(() => undefined);
};

// One look, kept: for what doesn't need following. Looked at again after `tick` moves,
// once for however many moves come together.
const SETTLE = 800;
export const useOnce = (q: Look | null, tick = 0): Pick<Looked, "seen" | "error"> => {
  const key = q ? keyOf(q) : "";
  const [, seen] = useState(0);
  useEffect(() => {
    let on = true;
    const c = key ? cellOf(JSON.parse(key) as Look) : null;
    if (c) {
      shown.set(c, (shown.get(c) ?? 0) + 1);
      if (c.at.seen && !c.live) lateIn(c, CATCH_UP);
    }
    const look = () => void once(JSON.parse(key) as Look, tick > 0).then(() => on && seen((x) => x + 1));
    const late = key && tick > 0 && cells.get(key)?.at.seen ? window.setTimeout(look, SETTLE) : undefined;
    if (key && late === undefined) look();
    return () => {
      on = false;
      window.clearTimeout(late);
      const n = c ? (shown.get(c) ?? 1) - 1 : 0;
      if (c && n) shown.set(c, n);
      else if (c) shown.delete(c);
    };
  }, [key, tick]);
  return (key && cells.get(key)?.at) || EMPTY;
};

// ---- finding

export interface Hit {
  thing: Thing;
  label: string;
}
// Things of every kind whose words match: where you are first, then everywhere. Told what it has as it
// comes, and once more when that's all.
export const find = async (text: string, space: string, signal: AbortSignal, found: (hits: Hit[], done: boolean) => void): Promise<void> => {
  const c = await client();
  const hits = new Map<Address, Hit>();
  const add = (s: Seen) => {
    learn(s);
    for (const g of s.groups) for (const thing of g.things) if (!hits.has(thing.at)) hits.set(thing.at, { thing, label: g.label });
  };
  const ask = async (q: Look) => {
    add(await c.look({ ...q, text, limit: 6 }, signal));
    if (!signal.aborted) found([...hits.values()], false);
  };
  // Everything answers with products and what waits; each other kind has to be asked for by name.
  const kinds = space ? [] : (await c.look({ at: "~", kind: "kind" }, signal)).groups.flatMap((g) => g.things.map((t) => partsOfAddress(t.at).id)).filter((k) => k !== "waiting" && k !== "said");
  await Promise.all([ask({}), ...(space ? [ask({ at: space })] : []), ...kinds.map((kind) => ask({ kind }))]);
  if (!signal.aborted) found([...hits.values()], true);
};

// ---- saying

export type Outcome =
  | { was: "done"; says: string; at: Address; undo: string | null }
  // It was asked for, and a yes to it covers more than was on screen: this is the whole of it.
  | { was: "waiting"; at: Address; waits: NonNullable<Thing["waits"]> }
  // What asking for it does isn't what was on screen any more. Nothing was asked for.
  // `version`: of what it's about, as it is now.
  | { was: "changed"; can: Can; version: string | undefined }
  | { was: "stale"; now: Thing; says: string }
  | { was: "refused"; says: string };

export interface Ask {
  // Kept by whoever is asking, so sending the same words again after a dropped line is one ask, not two.
  id: string;
  space: string;
  // As it was on screen when the button was pressed.
  can: Can;
  on?: Address;
  input: Record<string, unknown>;
  why?: string;
  read?: string;
  // The plan's own words that were on screen in full beside the button, when more than the act's are needed.
  shown?: string[];
}
export const askId = newId;

// What an act does now, where it was offered: on the thing itself, or on what it's in. Read from the
// server, and what's on screen of either follows.
const offerOf = async (c: Client, a: Ask): Promise<{ can: Can | undefined; version: string | undefined }> => {
  const seen = await Promise.all(
    [...new Set([a.on ?? a.space, a.space])].map(async (at) => {
      const q = placeQuery(at);
      try {
        const s = await c.look(q);
        good(cellOf(q), s);
        return s;
      } catch (e) {
        // A thing that has gone can't offer anything; what it was in still can.
        if (e instanceof Refused && e.status === 404) return null;
        throw e;
      }
    }),
  );
  return { can: seen.flatMap((s) => s?.thing?.can ?? []).find((x) => x.act === a.can.act), version: seen[0]?.thing?.version };
};
const plainly = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ");
// Whether a plan is what the person had in front of them: every part of it is the sentence they read,
// the button's own words, or what they typed. One part they haven't read, and it isn't agreed to yet.
const wasRead = (p: Plan, a: Ask): boolean => {
  const screen = [a.can.label, a.can.then].map((x) => ` ${plainly(x)} `);
  const theirs = [...Object.values(a.input), a.why].filter((v) => typeof v === "string");
  const typed = `With: ${JSON.stringify(a.input, null, 2)}`;
  return p.shows.split("\n\n").every((part) => {
    const words = plainly(part.replace(/, outside Tract\.$/, "."));
    return words === "" || part === typed || a.shown?.includes(part) || screen.some((x) => x.includes(` ${words} `)) || theirs.some((t) => t.includes(part.replace(/^Why: /, "").trim()));
  });
};

// The ask and the person's yes in one gesture: they've read what will happen and pressed the button
// that does it. The yes is signed only over a plan that is what they read: the offer is looked at again
// before anything is said, and the plan that comes back is held against it.
export const askFor = async (a: Ask): Promise<Outcome> => {
  const c = await client();
  const now = await offerOf(c, a);
  const other = (x: Can | undefined): x is Can => x !== undefined && canonical(x) !== canonical(a.can);
  if (!now.can) return { was: "refused", says: "This can't be asked for here any more." };
  if (other(now.can)) return { was: "changed", can: now.can, version: now.version };
  const want: Statement = { id: a.id, space: a.space, is: "want", act: a.can.act, input: a.input, ...(a.on ? { on: a.on } : {}), ...(a.why ? { why: a.why } : {}), ...(a.read ? { read: a.read } : {}) };
  const [first] = await c.say(want);
  if (!first) throw new Refused("Tract gave no receipt.", 502);
  let r = first;
  if (r.was === "had") {
    // Asked before, and the receipt never reached here. It may still be waiting for the yes.
    const t = (await c.look({ at: r.at })).thing;
    if (t?.waits) r = { id: r.id, was: "waiting", at: r.at, ...t.waits };
    else {
      const says = [t?.state ? `${t.state.label}.` : "", t?.says ?? ""].filter(Boolean).join(" ");
      return t?.state?.tone === "bad" ? { was: "refused", says } : { was: "done", says: `That was already asked for. ${says}`.trim(), at: r.at, undo: t?.state?.tone === "quiet" ? null : a.can.undo };
    }
  }
  if (r.was === "refused") return { was: "refused", says: r.says };
  if (r.was === "stale") {
    // It may be what this act does that changed: then that's what has to be read.
    const can = r.now.can?.find((x) => x.act === a.can.act);
    return other(can) ? { was: "changed", can, version: r.now.version } : { was: "stale", now: r.now, says: r.says };
  }
  if (r.was === "done") return { was: "done", says: r.says, at: r.at, undo: a.can.undo };
  if (r.was !== "waiting") return { was: "done", says: "Said.", at: r.at, undo: a.can.undo };
  const p: Plan = r.plan;
  const waiting: Outcome = { was: "waiting", at: r.at, waits: { plan: p, digest: r.digest } };
  const same = p.want === r.at && p.act === a.can.act && p.on === (a.on ?? null) && p.undo === a.can.undo && Object.entries(a.input).every(([k, v]) => JSON.stringify(p.input[k]) === JSON.stringify(v));
  if (!same || !wasRead(p, a) || r.digest !== (await digestOf(p))) return waiting;
  const y = await c.answer({ space: a.space, at: r.at, digest: r.digest }, true);
  if (y.was === "done") return { was: "done", says: y.says, at: r.at, undo: p.undo };
  if (y.was === "stale") return y.now.waits ? { was: "waiting", at: r.at, waits: y.now.waits } : { was: "stale", now: y.now, says: y.says };
  return { was: "refused", says: y.was === "refused" ? y.says : "It wasn't taken." };
};

// Yes or no to what was on screen, and nothing else: the digest is the one that was read.
export const answer = async (at: Address, digest: string, yes: boolean): Promise<Receipt> => (await client()).answer({ space: partsOfAddress(at).space, at, digest }, yes);

// What a person just did shows at once: everything on screen is looked at again, not left to the next turn.
// The server answers in turn, so what they changed (`first`) is asked for before the rest.
export const seeAgain = (first?: (q: Look) => boolean) => {
  const all = [...following.values()];
  const now = first ? all.filter(first) : [];
  void Promise.all(now.map((q) => once(q, true))).then(() => all.forEach((q) => now.includes(q) || void once(q, true)));
};

// A person's own ask, signed by their key: it's their yes, so what they asked for starts at once
// (src/protocol/sign.ts). Only for something they pressed or typed themselves.
export const sayMine = async (w: Omit<Want, "signed" | "id" | "is">): Promise<Receipt> => {
  const c = await client();
  const want = { id: newId(), is: "want" as const, ...w };
  const [r] = await c.say({ ...want, signed: await signWant((await whoami()).private, want) });
  if (!r) throw new Refused("Tract gave no receipt.", 502);
  seeAgain();
  return r;
};

// What the screen is about to draw, asked for before anything else: the server answers in turn, so
// asked late it waits behind everything around it.
// Everything else holds until it's in, and never longer than a moment.
export const early = (q: Look): void => {
  const first = once(q).catch(() => undefined);
  gate = Promise.race([first, new Promise<void>((r) => setTimeout(r, 600))]);
};
