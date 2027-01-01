// The one screen anything is worked on (docs/specs/operating-environment.md, docs/adr/0055): several
// panes over what's on record. Picking something in one narrows the others and says so. Panes are added,
// moved, sized, reshaped and taken away by hand, keyboard or a sentence, and every change can be undone.

import { ChevronDown, Plus, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import type { Thing } from "@protocol/types.ts";
import type { Composed } from "@core/intentenv.ts";
import { ownPane, PANE_KINDS, paneKind } from "@core/panes.ts";
import { readPanes, surfacesOf } from "@core/panesaid.ts";
import { newIdIn, type Op, type Surface, type Workspace } from "@core/workspace.ts";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Sheet } from "@/components/ui/sheet";
import { useKeys } from "@/hooks/useKeys";
import { modalOpen } from "@/lib/focus";
import { askId, sayMine, useLook } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { hashOf } from "@/now/where";
import { doIn, type Do } from "@/work/here";
import { changed, STAYS, touched } from "@/work/presence";
import { ask as say } from "@/work/ask";
import { dataOf } from "@/work/useWorkspace";
import { WORK } from "@/lab/activity/useActivity";
import { note, pick as pickHere, setHere, useHere } from "@/lab/shell/ctx";
import { receiptWords, useBusinesses, useOnceAt } from "@/lab/shell/data";
import { sentence } from "@/lab/shell/words";
import { Portfolio } from "@/lab/portfolio/Portfolio";
import { BusinessScreen } from "@/lab/shell/theirs";
import { useSystem } from "@/lab/system/useSystem.ts";
import { headline, ordered, stackedOf } from "@/lab/portfolio/stack.ts";
import type { SystemData } from "@core/systemread.ts";
import { Bulk } from "./Bulk.tsx";
import { leftScreen, remember, undoLast } from "@/lab/shell/undo";
import { Detail } from "./Detail.tsx";
import { Give } from "./Give.tsx";
import { KindBody, type Focus, type Ticked } from "./KindBody.tsx";
import { Pane, type Drop } from "./Pane.tsx";
import { editGoal, run, type Row } from "./data.ts";
import { Drawing } from "./drawings/Drawing";
import { shortDay } from "./drawings/draw";
import { answerOver } from "./drawings/answer";
import { combines, dropOps, thingOps } from "./drawings/moves";
import { useWidth } from "./drawings/useWidth";
import { ACCEPT, useBring } from "./drawings/useBring";
import { useOwnKinds } from "./records.tsx";
import { paneOf, STARTS } from "./starts.ts";
import { useSavedEnv, useStartEnv, type Env } from "./useEnv.ts";

const EMPTY: never[] = [];
const BAR = "flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[0.8125rem] outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:h-10";
const FORMS: Record<string, string> = { rows: "Drawn", table: "Table", side: "Side by side", steps: "On steps", timeline: "Over time", document: "Document" };

export type EnvProps = { kind: "start"; start: string; space: string | null; onSettings: () => void } | { kind: "saved"; space: string; id: string; onSettings: () => void };

export function Environment(p: EnvProps) {
  return p.kind === "start" ? <Starting {...p} /> : <Saved {...p} />;
}
function Starting({ start, space, onSettings }: { start: string; space: string | null; onSettings: () => void }) {
  const env = useStartEnv(start, space);
  return <Bench env={env} onSettings={onSettings} />;
}
function Saved({ space, id, onSettings }: { space: string; id: string; onSettings: () => void }) {
  const env = useSavedEnv(space, id);
  return <Bench env={env} onSettings={onSettings} />;
}

// Enough of a workspace to find an id nothing has.
const held = (surfaces: Surface[]): Workspace => ({ id: "", name: "", goal: "", surfaces, away: false, from: null, n: 0 });
const isKind = (s: Surface): boolean => s.shows === "list" && !s.at && Boolean(s.look && (paneKind(s.look.kind) || s.look.kind.includes("/")));
const isSystem = (s: Surface): boolean => s.shows === "system" && !s.at;
// The forms a kind of pane can take: only the ones that would show something.
const formsOf = (s: Surface) => (isKind(s) ? Object.entries(FORMS).filter(([v]) => (v === "steps" ? !["money", "receipt"].includes(s.look?.kind ?? "") : true)).map(([value, label]) => ({ value, label })) : []);

// Rows of twelve: what's left over at the end of a row goes to the last one in it, so nothing has a hole.
const spansOf = (surfaces: Surface[], across: number): number[] => {
  const spans = surfaces.map((s) => (across === 12 ? Math.min(12, Math.max(3, s.w ?? 6)) : across === 6 ? ((s.w ?? 6) >= 7 || isSystem(s) ? 6 : 3) : 1));
  let used = 0;
  for (let i = 0; i < spans.length; i++) {
    used += spans[i] as number;
    const next = spans[i + 1];
    if (next === undefined || used + next > across) {
      spans[i] = (spans[i] as number) + Math.max(0, across - used);
      used = 0;
    }
  }
  return spans;
};

export function Bench({ env, onSettings }: { env: Env; onSettings: () => void }) {
  const { surfaces, groups, space, undo, saved } = env;
  // Each change to the screen takes its place among the other things that can be taken back.
  const dragged = useRef("");
  const change = env.arrange;
  const arrange = useCallback(
    (ops: Op[], same?: string) => {
      if (!ops.length) return;
      change(ops, same);
      if (!same || dragged.current !== same) remember({ env: true });
      dragged.current = same ?? "";
    },
    [change],
  );
  useEffect(() => leftScreen, [env.key]);
  const businesses = useBusinesses();
  const here = useHere();
  const [ref, width] = useWidth();
  const across = width >= 1000 ? 12 : width >= 620 ? 6 : 1;
  const phone = width > 0 && across === 1;
  const bench = useRef<HTMLDivElement | null>(null);
  const all = space === "*";
  // Where an act with no row of its own is kept.
  const own = useOwnKinds(space);
  const home = all ? (saved?.space ?? businesses[0]?.space ?? "") : space;
  const business = useCallback((s: string) => (s === "~" || s === "*" ? "Every business" : (businesses.find((b) => b.space === s)?.name ?? s)), [businesses]);

  // ---- what's focused: whatever is picked, when it's one record
  const chosen = here.selection.length === 1 ? here.selection[0] : undefined;
  const chosenKind = chosen ? partsOfAddress(chosen.at).kind : "";
  const [from, setFrom] = useState("");
  const focus: Focus | null = useMemo(() => (chosen && !["surface", "system", "system-step", "workspace"].includes(chosenKind) ? { pane: from, at: chosen.at, name: chosen.name, space: partsOfAddress(chosen.at).space } : null), [chosen, chosenKind, from]);
  const setFocus = useCallback((f: Focus | null) => {
    setFrom(f?.pane ?? "");
    pickHere(null);
    if (f) pickHere({ at: f.at, name: f.name });
  }, []);

  const [ticked, setTicked] = useState<Ticked | null>(null);
  const [opened, setOpened] = useState<{ row: Row; rows: Row[] } | null>(null);
  const [full, setFull] = useState<string | null>(null);
  const [active, setActive] = useState("");
  const [giving, setGiving] = useState(false);
  const [counts, setCounts] = useState<Record<string, { total: number; shown: number; narrowed: boolean }>>({});
  const report = useCallback((id: string, n: { total: number; shown: number; narrowed: boolean }) => setCounts((c) => (c[id] && c[id].total === n.total && c[id].shown === n.shown && c[id].narrowed === n.narrowed ? c : { ...c, [id]: n })), []);
  const open = useCallback((row: Row, rows: Row[]) => setOpened({ row, rows }), []);

  const shownPanes = full ? surfaces.filter((s) => s.id === full) : surfaces;
  const spans = spansOf(shownPanes, across);
  // The picture of how it works reads every business's numbers, which takes a while with fifty. The
  // records go first, so they aren't kept waiting behind it.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setWaited(true), 5000);
    return () => window.clearTimeout(t);
  }, []);
  const records = waited || shownPanes.every((s) => !isKind(s) || counts[s.id]);
  const onPhone = surfaces.some((s) => s.id === active) ? active : (surfaces[0]?.id ?? "");

  const surfaceAt = useCallback((s: string) => (saved ? addressOf(saved.space, "surface", `${saved.id}.${s}`) : addressOf(home || "~", "surface", `${env.key}.${s}`)), [saved, home, env.key]);
  const picked = useMemo(() => new Set(here.selection.map((x) => `${x.at}#${x.part ?? ""}`)), [here.selection]);

  const reveal = useCallback((id: string) => {
    setActive(id);
    setFull(null);
    requestAnimationFrame(() => requestAnimationFrame(() => bench.current?.querySelector(`[data-surface="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" })));
  }, []);
  const add = useCallback(
    (panes: Surface[]) => {
      const taken = [...surfaces];
      const ops: Op[] = panes.map((s) => {
        const id = newIdIn(held(taken), s.look?.kind ?? s.name);
        const next = { ...s, id };
        taken.push(next);
        return { put: next };
      });
      arrange(ops);
      const first = (ops[0] as { put: Surface } | undefined)?.put.id;
      if (first) reveal(first);
    },
    [surfaces, arrange, reveal],
  );
  const remove = useCallback(
    (s: Surface) => {
      arrange([{ drop: s.id }]);
      if (focus?.pane === s.id) setFocus(null);
      note(`Took away ${s.name}. ⌘Z puts it back.`);
      setFull((f) => (f === s.id ? null : f));
    },
    [arrange, focus, setFocus],
  );
  const nudge = (s: Surface, by: -1 | 1) => {
    const list = surfaces.map((x) => x.id);
    const rest = list.filter((x) => x !== s.id);
    const to = Math.max(0, Math.min(rest.length, list.indexOf(s.id) + by));
    arrange([{ move: s.id, after: rest[to - 1] ?? null }]);
  };

  // ---- who else is changing it
  const data = useMemo(() => dataOf(saved?.seen?.thing), [saved?.seen]);
  const [tags, setTags] = useState<ReadonlyMap<string, string>>(new Map());
  const before = useRef<{ n: number; surfaces: Surface[] } | null>(null);
  useEffect(() => {
    if (!data || data.n === before.current?.n) return;
    const was = before.current;
    before.current = data;
    const by = touched(was, data, data.history ?? [], Date.now());
    if (!by.size) return;
    const show = window.setTimeout(() => {
      setTags(by);
      const added = was ? changed(was.surfaces, data.surfaces).find((x) => by.has(x) && !was.surfaces.some((y) => y.id === x)) : undefined;
      if (added && !document.activeElement?.matches("input,textarea")) reveal(added);
    }, 0);
    const gone = window.setTimeout(() => setTags(new Map()), STAYS);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(gone);
    };
  }, [data, reveal]);

  const work = useLook(useMemo(() => WORK, [])).seen;
  const wsAt = saved?.at ?? "";
  const working = useMemo(() => (work?.groups.flatMap((g) => g.things) ?? []).filter((w: Thing) => ["running", "open", "queued", "paused"].includes(w.state?.id ?? "") && (w.data as { into?: string } | undefined)?.into === wsAt), [work, wsAt]);

  // ---- words that change what's here
  const sayUndo = useCallback(() => void undoLast(undo).then((says) => says && note(says), (e: Error) => note(e.message, true)), [undo]);
  const activeSurface = here.selection.map((x) => partsOfAddress(x.at)).find((x) => x.kind === "surface")?.id.split(".").slice(1).join(".") ?? null;
  const local = useCallback(
    (text: string): Do[] => {
      const t = text.trim().replace(/[.!?]+$/, "");
      // "add the money", "also who paid here": panes on what's open, not a new environment.
      const more = /^(?:please\s+)?(?:add|also(?:\s+(?:add|show))?|and\s+(?:add|show)|plus|bring in|put up)\s+(.+?)(?:\s+(?:here|too|as well|beside (?:this|these|it)|next to (?:this|these|it)))?$/i.exec(t);
      if (more?.[1]) {
        const got = readPanes(`show ${more[1]}`, businesses, own.map(ownPane));
        if (got) {
          const panes = surfacesOf(got).map((s) => (all && s.look && !s.look.space ? { ...s, look: { ...s.look, space: "*" } } : s));
          return [{ is: "do", says: `Added ${panes.map((s) => s.name).join(", ")}`, ops: panes.map((s) => ({ put: s })) }];
        }
      }
      // "hide the paused ones": the panes already here leave them out.
      if (/^(?:please\s+)?(?:hide|exclude|leave out|without|except|filter out|don'?t show)\b/i.test(t)) {
        const ops: Op[] = [];
        for (const s of surfaces.filter(isKind)) {
          const got = readPanes(`${paneKind(s.look?.kind ?? "")?.label ?? ""} ${t}`, businesses);
          const where = got && !got.refuses ? surfacesOf(got).find((x) => x.look?.kind === s.look?.kind)?.look?.where?.filter((w) => w.not !== undefined && !s.look?.where?.some((h) => JSON.stringify(h) === JSON.stringify(w))) : undefined;
          if (where?.length && s.look) ops.push({ set: { id: s.id, look: { ...s.look, where: [...(s.look.where ?? []), ...where] } } });
        }
        if (ops.length) return [{ is: "do", says: "Left those out. ⌘Z puts them back.", ops }];
      }
      const as = /^(?:show\s+|see\s+|put\s+)?(?:the\s+)?(.+?)\s+(?:as|in)\s+(?:a\s+)?(table|side by side|steps|timeline|a timeline|document|drawn|rows)$/i.exec(t);
      if (as) {
        const said = (as[1] ?? "").toLowerCase();
        const s = surfaces.find((x) => isKind(x) && ([x.name.toLowerCase(), x.look?.kind ?? ""].includes(said) || paneKind(x.look?.kind ?? "")?.words.some((w) => said.match(new RegExp(w.re.source, "i"))?.[0] === said)));
        const form = { table: "table", "side by side": "side", steps: "steps", timeline: "timeline", "a timeline": "timeline", document: "document", drawn: "rows", rows: "rows" }[(as[2] ?? "").toLowerCase()];
        if (s && form) return [{ is: "do", says: `${s.name} as ${(as[2] ?? "").toLowerCase()}`, ops: [{ set: { id: s.id, as: form } }] }];
      }
      return doIn(text, { surfaces, active: activeSurface, businesses: businesses.map((b) => ({ at: b.space, name: b.name })), working: working.map((w: Thing) => ({ at: w.at, name: w.name, by: w.by?.name ?? "An agent", can: (w.can ?? []).map((c) => c.act) })) });
    },
    [surfaces, activeSurface, businesses, working, all, own],
  );
  const runLocal = useCallback(
    (d: Do) => {
      const puts = d.ops?.flatMap((o) => ("put" in o ? [o.put] : [])) ?? [];
      // Added panes get ids that aren't taken here.
      if (d.ops && puts.length === d.ops.length) add(puts);
      else if (d.ops) arrange(d.ops);
      if (d.take) arrange([{ drop: d.take }]);
      if (d.fill !== undefined) setFull(d.fill);
      if (d.undo) sayUndo();
      else note(d.says);
      if (d.hash) window.location.hash = d.hash;
      if (d.to) window.location.hash = hashOf(d.to);
      for (const a of d.acts ?? []) void say({ space: home, act: a.act, on: a.on }, askId());
      if (d.show) reveal(d.show);
    },
    [add, arrange, sayUndo, home, reveal],
  );
  // This screen for another business: the same panes, none of this one's records.
  const openOn = useCallback(
    (to: string) => {
      const go = (at: string | undefined) => {
        if (at) window.location.hash = hashOf(at);
      };
      if (saved) return void run({ space: to, act: "reuse", input: { from: saved.at } }).then((r) => go(r?.was === "done" ? /[^\s:/]+\/workspace\/[^\s.]+/.exec(r.says)?.[0] : undefined));
      if (!env.changed) return void (window.location.hash = `#/in/${encodeURIComponent(to)}?at=env%2F${env.startId}`);
      const panes = surfaces.map((s) => ({ ...s, at: undefined, ...(s.look?.space && s.look.space !== "*" ? { look: { ...s.look, space: undefined } } : {}) }));
      void run({ space: to, act: "workspace", input: { name: `${env.name}, from ${business(space)}`, surfaces: panes } }).then((r) => go(r?.was === "done" ? / is ready: (\S+?)\.$/.exec(r.says)?.[1] : undefined));
    },
    [saved, env.changed, env.startId, env.name, surfaces, space, business],
  );
  // The input calls the latest of each; registering them once keeps a render from setting off another.
  const latest = useRef({ local, runLocal, openOn });
  useEffect(() => {
    latest.current = { local, runLocal, openOn };
  });
  const loaded = env.loaded;
  useEffect(() => {
    if (loaded && !env.preview) setHere({ composing: null });
  }, [loaded, env.preview]);
  const name = env.name;
  const savedId = saved?.id;
  const savedSpace = saved?.space;
  useEffect(() => {
    if (!loaded || env.preview) return;
    setHere({ workspace: savedId && savedSpace ? { space: savedSpace, id: savedId, name } : null, all, local: (text) => latest.current.local(text), run: (d) => latest.current.runLocal(d), openOn: (to) => latest.current.openOn(to) });
    return () => setHere({ workspace: null, all: false, local: null, run: null, openOn: null });
  }, [loaded, env.preview, savedSpace, savedId, name, all]);

  useKeys((e) => {
    if (e.defaultPrevented || modalOpen()) return;
    const typing = e.target instanceof HTMLElement && Boolean(e.target.closest("input:not([type=range]):not([type=checkbox]),textarea,select,[contenteditable]"));
    if (typing) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
      e.preventDefault();
      sayUndo();
    } else if (e.key === "Escape" && (ticked || opened || full)) {
      e.preventDefault();
      if (ticked) setTicked(null);
      else if (opened) setOpened(null);
      else setFull(null);
    }
  });

  // ---- dragging: a pane by its grip, a thing out of one
  const spot = (x: number, y: number, dragged: string | null): Drop | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-surface]");
    const to = el?.getAttribute("data-surface");
    if (!el || !to || to === dragged) return null;
    const r = el.getBoundingClientRect();
    const fy = (y - r.top) / r.height;
    const fx = (x - r.left) / r.width;
    const where = fy > 0.25 && fy < 0.75 && fx > 0.25 && fx < 0.75 ? "onto" : fx < 0.5 ? "before" : "after";
    const a = surfaces.find((s) => s.id === dragged);
    const b = surfaces.find((s) => s.id === to);
    return { id: to, where, says: a && b ? (combines(a, b) ? "Combine them" : "Put side by side") : "Add it here" };
  };
  const [over, setOver] = useState<Drop | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [ghost, setGhost] = useState<{ name: string; x: number; y: number } | null>(null);
  const follow = (onMove: (x: number, y: number) => void, onDone: (x: number, y: number) => void) => {
    const move = (e: PointerEvent) => onMove(e.clientX, e.clientY);
    const up = (e: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      onDone(e.clientX, e.clientY);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  const grip = (s: Surface) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setDragging(s.id);
    follow(
      (x, y) => {
        setOver(spot(x, y, s.id));
        setGhost({ name: s.name, x, y });
        const scroller = document.getElementById("main");
        if (scroller && y < 90) scroller.scrollBy(0, -18);
        if (scroller && y > window.innerHeight - 120) scroller.scrollBy(0, 18);
      },
      (x, y) => {
        const d = spot(x, y, s.id);
        if (d) arrange(dropOps(surfaces, s.id, d.id, d.where));
        setDragging(null);
        setOver(null);
        setGhost(null);
      },
    );
  };
  // A thing dragged by the mouse. A finger scrolls, so on a touch screen it's picked instead.
  const dragThing = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.pointerType === "touch") return;
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-thing]");
    const at = el?.getAttribute("data-thing");
    if (!el || !at || (e.target as HTMLElement).closest("a,input,textarea")) return;
    const label = [...groups.values()].flatMap((g) => g.things).find((t) => t.at === at)?.name ?? partsOfAddress(at).id;
    const source = el.closest("[data-surface]")?.getAttribute("data-surface") ?? null;
    const start = { x: e.clientX, y: e.clientY };
    let moving = false;
    follow(
      (x, y) => {
        if (!moving && Math.hypot(x - start.x, y - start.y) < 8) return;
        moving = true;
        window.getSelection()?.removeAllRanges();
        setGhost({ name: label, x, y });
        const d = spot(x, y, source);
        setOver(d && { ...d, where: "onto", says: "Add it here" });
      },
      (x, y) => {
        setGhost(null);
        setOver(null);
        if (!moving) return;
        const d = spot(x, y, source);
        const outside = !d && !document.elementFromPoint(x, y)?.closest("[data-surface]");
        if (d || outside) arrange(thingOps(surfaces, { at, name: label }, d?.id ?? null, newIdIn(held(surfaces), label)));
        // The press that ended the drag isn't a pick.
        const eat = (ev: Event) => ev.stopPropagation();
        window.addEventListener("click", eat, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener("click", eat, { capture: true }), 0);
      },
    );
  };
  const pickThing = useCallback((pane: string, at: string, label: string, more?: boolean, part?: string) => {
    setFrom(pane);
    pickHere({ at, name: label, ...(part ? { part } : {}) }, more);
  }, []);

  const bring = useBring(saved?.space ?? home, wsAt || addressOf(home || "~"));
  const wide = across === 12;

  // ---- the line over it
  const goal = saved?.view?.goal;
  const intent = useOnceAt(goal && saved ? addressOf(saved.space, "intent", goal) : null).seen?.thing?.data as unknown as Composed | undefined;
  const system = useSystem(addressOf(saved?.space ?? (home || "~"), "system", "main")).data;
  const unmeasured = system?.steps.some((x) => x.id === intent?.step?.id && !x.number) ?? false;
  const lead = surfaces[0];
  const answer = saved && lead && !isKind(lead) && !isSystem(lead) ? (intent?.answer ?? answerOver(lead, intent?.questions, system?.constraint, unmeasured)).replace(/\d{4}-\d{2}-\d{2}/g, shortDay) : (intent?.answer ?? "");
  const title = env.preview ? name : saved ? sentence(goal || name) : all ? "Every business" : business(space);
  useEffect(() => {
    document.title = `${title} · Cofork`;
  }, [title]);
  const openCount = intent?.questions.filter((q) => q.from !== "here").length ?? 0;

  const body = (s: Surface) => {
    const g = groups.get(s.id);
    const height = Math.max(240, (s.h ?? 5) * 80);
    if (isKind(s))
      return <KindBody surface={s} space={space} focus={focus} setFocus={setFocus} ticked={ticked} setTicked={setTicked} open={open} business={business} change={(patch) => arrange([{ set: { id: s.id, ...patch } }], `${s.id}:form`)} report={report} alone={shownPanes.length < 2} wide={wide && (s.w ?? 6) >= 7} adds={s.look?.kind === "goal" && (s.look.space ?? space) !== "*" ? (s.look.space ?? space) : s.look?.kind === "goal" && home ? home : null} />;
    if (isSystem(s)) {
      if (!records) return <p role="status" className="px-3 py-4 text-sm text-muted-foreground">Drawing how it works…</p>;
      const of = focus && focus.space !== "~" && focus.pane !== s.id ? focus.space : (s.look?.space ?? space);
      return of === "*" ? <Portfolio onSettings={onSettings} inset /> : <BusinessScreen key={of} space={of} inset />;
    }
    const address = surfaceAt(s.id);
    return (
      <div className="px-3 py-2">
        <Drawing
          role={s === lead ? "lead" : "support"}
          surface={s}
          things={g?.things ?? EMPTY}
          total={g?.total ?? 0}
          space={saved?.space ?? home}
          at={address}
          picked={picked}
          onPick={(at, label, more, part) => pickThing(s.id, at, label, more, part)}
          change={(patch, key) => arrange([{ set: { id: s.id, ...patch } }], key)}
          height={height}
          old={{
            onPick: (x, more) => (x ? (setFrom(s.id), pickHere(x, more)) : pickHere(null)),
            onOpen: (x) => pickHere(x),
            arrange: (ops) => arrange(ops),
            ask: (act, on, input = {}) => say({ space: saved?.space ?? home, act, on, input }),
            full: full === s.id,
            active: false,
            width: Math.max(280, (wide ? (width * (s.w ?? 6)) / 12 : width) - 40),
            height,
          }}
        />
      </div>
    );
  };
  const countOf = (s: Surface): string => {
    if (isKind(s)) {
      const c = counts[s.id];
      return c ? (c.narrowed ? `narrowed to ${c.shown}` : c.shown < c.total ? `${c.shown} of ${c.total}` : String(c.total)) : "";
    }
    if (isSystem(s)) return focus && focus.space !== "~" && focus.pane !== s.id && all ? business(focus.space) : "";
    const g = groups.get(s.id);
    return g && s.shows === "list" ? String(g.total) : "";
  };

  const rows = ticked ? [...ticked.rows.values()] : [];
  const detail = opened && <Detail key={opened.row.at} row={opened.row} rows={opened.rows} business={business} businesses={businesses} done={() => undefined} edit={(r, field, value) => void editGoal(r, field, value)} />;
  const beside = width >= 1100;

  return (
    <div ref={ref} {...(saved ? bring.zone : {})} className={cn("flex w-full flex-col", saved && bring.over && "ring-2 ring-selection ring-inset")}>
      <div className="px-3 pb-2 sm:px-4">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h1 className={cn("min-w-0 text-lg font-medium tracking-tight", (saved || env.preview) && "max-w-2xl text-balance")}>{title}</h1>
          <Environments env={env} />
          {focus && (
            <button type="button" onClick={() => setFocus(null)} aria-label={`Stop narrowing to ${focus.name}`} className="flex h-7 max-w-72 items-center gap-1 rounded-full bg-selection/10 px-2.5 text-[0.8125rem] text-selection-ink outline-none hover:bg-selection/20 focus-visible:ring-2 focus-visible:ring-ring/60">
              <span className="truncate">Narrowed to {focus.name}</span>
              <X aria-hidden className="size-3.5 shrink-0" />
            </button>
          )}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-0.5">
            {!env.preview && (
              <Menu>
                <MenuTrigger className={BAR}><Plus aria-hidden className="size-3.5" /> Add pane</MenuTrigger>
                <MenuContent align="end" className="max-h-[60vh] overflow-y-auto">
                  <MenuItem onClick={() => add([paneOf("system", { w: 12, ...(all ? { look: { kind: "system", space: "*" } } : {}) })])}>How it works</MenuItem>
                  {PANE_KINDS.filter((k) => !["system", "system-step"].includes(k.kind)).map((k) => (
                    <MenuItem key={k.kind} onClick={() => add([paneOf(k.kind, all ? { look: { kind: k.kind, space: "*", limit: 200 } } : {})])}>{k.label}</MenuItem>
                  ))}
                  {own.map((k) => <MenuItem key={k.id} onClick={() => add([paneOf(k.id, { name: k.many, as: "table", ...(all ? { look: { kind: k.id, space: "*", limit: 200 } } : {}) })])}>{k.many}</MenuItem>)}
                </MenuContent>
              </Menu>
            )}
            {surfaces.some((s) => s.look?.kind === "authority") && <button type="button" className={cn(BAR, "font-medium")} onClick={() => setGiving(true)}>Give authority</button>}
            {env.changed && <button type="button" className={BAR} onClick={sayUndo} aria-label="Undo your last change"><Undo2 aria-hidden className="size-3.5" /> Undo</button>}
            {env.keep && env.changed && home && <Button size="sm" variant="outline" onClick={() => env.keep?.(home)}>Keep this</Button>}
            {env.reset && env.changed && <button type="button" className={BAR} onClick={env.reset}>Start over</button>}
            {saved && (
              <>
                {saved.id !== "main" && (
                  <button type="button" className={BAR} onClick={() => void sayMine({ space: saved.space, act: "arrange", on: saved.at, input: { ops: [{ call: { away: true } }] } }).then((r) => {
                    const out = receiptWords(r);
                    note(out.bad ? out.says : "Put away. It's off the menu; nothing in it was deleted.", out.bad);
                    if (!out.bad) window.location.hash = hashOf(saved.space);
                  })}>Put away</button>
                )}
                {businesses.length > 1 && (
                  <Menu>
                    <MenuTrigger className={BAR}>Open on another business</MenuTrigger>
                    <MenuContent align="end" className="max-h-[60vh] overflow-y-auto">
                      {businesses.filter((b) => all || b.space !== space).map((b) => <MenuItem key={b.space} onClick={() => openOn(b.space)}>{b.name}</MenuItem>)}
                    </MenuContent>
                  </Menu>
                )}
                <button type="button" className={BAR} onClick={() => void sayMine({ space: saved.space, act: "fork", on: saved.at, input: {} }).then((r) => {
                  const to = r.was === "done" ? /[^\s:/]+\/workspace\/[^\s.]+/.exec(r.says)?.[0] : undefined;
                  if (to) window.location.hash = hashOf(to);
                  else note(receiptWords(r).says, true);
                })}>Fork this</button>
                <label className={cn(BAR, "cursor-pointer focus-within:ring-2 focus-within:ring-ring/60", bring.over && "text-selection-ink")}>
                  {bring.over ? "Drop it here" : "Bring a file"}
                  <input type="file" multiple accept={ACCEPT} className="sr-only" onChange={(e) => (bring.files([...(e.target.files ?? [])]), (e.target.value = ""))} />
                </label>
              </>
            )}
          </div>
        </div>
        {(saved || env.says) && (
          <p className="flex flex-wrap items-baseline gap-x-3 text-[0.8125rem] text-muted-foreground">
            {saved ? (
              <>
                <span>{all || (intent && intent.spaces.length > 1) ? "Every business" : business(saved.space)}</span>
                {intent?.step && intent.spaces.length < 2 && <span>at {intent.step.label}</span>}
                {intent?.aim && <span>toward {intent.aim}</span>}
                {openCount > 0 && <button type="button" className="rounded-item text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60" onClick={() => reveal("open")}>{openCount} {openCount === 1 ? "question" : "questions"} this can't answer yet</button>}
              </>
            ) : (
              env.startId === "stand" ? <Headline space={space} /> : <span className="max-sm:hidden">{env.says}</span>
            )}
          </p>
        )}
        {answer && <p className="mt-1 max-w-3xl text-base leading-snug text-balance">{answer}</p>}
        {!answer && lead?.shows !== "offer" && intent?.unread?.length ? <p className="text-[0.8125rem] text-muted-foreground">Didn't read “{intent.unread.join(", ")}”.</p> : null}
        {working.map((w: Thing) => (
          <p key={w.at} role="status" className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <span aria-hidden className={cn("size-1.5 rounded-full bg-claude", w.state?.id === "running" && "lab-live")} />
            <span className="text-claude">{w.state?.id === "open" ? "Waiting for an agent" : (w.by?.name ?? "An agent")}</span>
            <span className="min-w-0 truncate">{w.name}</span>
            {w.can?.some((c) => c.act === "stop") && <button type="button" className={BAR} onClick={() => void say({ space: home, act: "stop", on: w.at })}>Stop</button>}
          </p>
        ))}
        {env.refused && <p role="alert" className="text-sm text-destructive">{env.refused}</p>}
        {env.late && <p role="status" className="text-sm text-muted-foreground">{env.late}</p>}
      </div>

      {phone && surfaces.length > 1 && (
        <div role="tablist" aria-label="Panes" className="sticky top-0 z-bar flex gap-1 overflow-x-auto border-y border-border bg-(--canvas) px-2 py-1.5">
          {surfaces.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={s.id === onPhone} onClick={() => setActive(s.id)} className={cn("flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/60", s.id === onPhone ? "bg-background font-medium ring-1 ring-border" : "text-muted-foreground")}>
              {s.name.replace(/\d{4}-\d{2}-\d{2}/g, shortDay)}
              <span className={cn("text-xs tabular-nums", counts[s.id]?.narrowed ? "text-selection-ink" : "text-muted-foreground")}>{counts[s.id]?.shown ?? ""}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex items-start">
        <div ref={bench} data-bench onPointerDown={dragThing} className="grid min-w-0 flex-1 items-stretch gap-px border-y border-border bg-border" style={{ gridTemplateColumns: `repeat(${across}, minmax(0, 1fr))` }}>
          {env.failed ? (
            <p className="col-span-full bg-background px-4 py-6 text-sm text-destructive">{env.failed.message} <button type="button" className="underline" onClick={env.retry}>Try again</button></p>
          ) : !env.loaded ? (
            <p role="status" className="col-span-full bg-background px-4 py-6 text-sm text-muted-foreground">Reading what's in it…</p>
          ) : !surfaces.length ? (
            <p className="col-span-full bg-background px-4 py-10 text-center text-sm text-muted-foreground">Nothing is open here. Add a pane, or say what you want to see in the box below.</p>
          ) : (
            shownPanes.map((s, i) => (
              <Pane
                key={s.id}
                id={s.id}
                name={s.name.replace(/\d{4}-\d{2}-\d{2}/g, shortDay)}
                count={countOf(s)}
                narrowed={Boolean(counts[s.id]?.narrowed) && isKind(s)}
                picked={picked.has(`${surfaceAt(s.id)}#`)}
                touched={tags.get(s.id) ?? null}
                over={over?.id === s.id ? over : null}
                dragging={dragging === s.id}
                full={full === s.id}
                forms={formsOf(s)}
                form={s.as ?? "rows"}
                style={{ gridColumn: phone ? "1 / -1" : `span ${spans[i]} / span ${spans[i]}` }}
                className={cn(phone && s.id !== onPhone && "hidden")}
                bodyStyle={s.shows === "offer" ? { overflow: "visible" } : phone || full === s.id || !isKind(s) ? undefined : { maxHeight: `max(16rem, min(${(s.h ?? 6) * 80}px, calc(100dvh - 17rem)))` }}
                onPick={(more) => pickHere({ at: surfaceAt(s.id), name: s.name }, more)}
                onGrip={env.preview ? null : grip(s)}
                onSpan={(w) => arrange([{ set: { id: s.id, w } }], `span:${s.id}`)}
                onTall={(by) => arrange([{ set: { id: s.id, h: Math.min(24, Math.max(3, (s.h ?? 6) + by)) } }], `tall:${s.id}`)}
                onRemove={() => remove(s)}
                onNudge={(by) => nudge(s, by)}
                onFull={() => setFull(full === s.id ? null : s.id)}
                onForm={(as) => arrange([{ set: { id: s.id, as } }])}
                tools={s.look?.kind === "authority" ? <Button size="sm" variant="ghost" onClick={() => setGiving(true)} aria-label="Give authority here">Give</Button> : undefined}
              >
                {body(s)}
              </Pane>
            ))
          )}
        </div>
        {beside && opened && (
          <aside aria-label="Open record" className="sticky top-0 ml-px max-h-[calc(100dvh-9rem)] w-96 shrink-0 overflow-y-auto border-y border-l border-border bg-background">
            <div className="flex justify-end p-1">
              <button type="button" aria-label="Close" onClick={() => setOpened(null)} className="flex size-7 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60"><X className="size-4" /></button>
            </div>
            <div className="-mt-4">{detail}</div>
          </aside>
        )}
      </div>

      {rows.length > 0 && ticked && (
        <div className="sticky bottom-2 z-bar mx-auto w-full max-w-3xl px-3">
          <Bulk kind={ticked.kind} rows={rows} business={business} clear={() => setTicked(null)} done={() => undefined} />
        </div>
      )}
      {!beside && (
        <Sheet open={opened !== null} onOpenChange={(o) => !o && setOpened(null)} title={opened ? (paneKind(partsOfAddress(opened.row.at).kind)?.label ?? own.find((k) => k.id === partsOfAddress(opened.row.at).kind)?.one ?? "Record") : ""} className="max-w-lg">
          {detail}
        </Sheet>
      )}
      <Sheet open={giving} onOpenChange={setGiving} title="Give authority" className="max-w-xl">
        {giving && <Give space={all ? null : space} businesses={businesses} about={focus?.name ?? ""} done={() => setGiving(false)} />}
      </Sheet>
      {ghost && <div aria-hidden className="pointer-events-none fixed z-popover max-w-60 truncate rounded-full bg-primary px-3 py-1.5 text-sm text-primary-foreground shadow-float" style={{ left: ghost.x + 12, top: ghost.y + 12 }}>{ghost.name}</div>}
    </div>
  );
}

// Where things stand says the one thing holding it back at the top on a phone, where the pane that
// says it is behind a tab.
const SYSTEMS = { kind: "system", limit: 200 } as const;
function Headline({ space }: { space: string }) {
  const all = useLook(useMemo(() => (space === "*" ? SYSTEMS : null), [space])).seen;
  const one = useSystem(space === "*" ? "" : addressOf(space, "system", "main")).data;
  const says = space === "*" ? (all?.groups[0]?.things.length ? headline(ordered(all.groups[0].things.map((t) => stackedOf(t.data as unknown as SystemData)))) : "") : (one?.constraint.says ?? "");
  return <span className="text-sm text-foreground sm:hidden">{says}</span>;
}

// The environments to start from, and the ones a person kept, in one short list.
function Environments({ env }: { env: Env }) {
  const businesses = useBusinesses();
  const { seen } = useLook(useMemo(() => ({ kind: "workspace", limit: 100 }), []));
  const mine = (seen?.groups.flatMap((g) => g.things) ?? []).filter((t) => partsOfAddress(t.at).id !== "main");
  const space = env.space === "*" ? null : env.space;
  const go = (hash: string) => (window.location.hash = hash);
  const current = env.saved ? "Yours" : (STARTS.find((s) => s.id === env.startId)?.name ?? "Environments");
  return (
    <Menu>
      <MenuTrigger aria-label={`Environments, now ${current}`} className={cn(BAR, "ring-1 ring-border")}>
        {current} <ChevronDown aria-hidden className="size-3.5" />
      </MenuTrigger>
      <MenuContent className="max-h-[70vh] w-72 overflow-y-auto">
        <p className="px-2.5 pt-1 pb-0.5 text-xs text-muted-foreground">Start from</p>
        {STARTS.map((s) => (
          <MenuItem key={s.id} onClick={() => go(`${space ? `#/in/${encodeURIComponent(space)}` : "#/"}?at=env%2F${s.id}`)}>
            <span className={cn(env.startId === s.id && !env.saved && "font-medium")}>{s.name}</span>
          </MenuItem>
        ))}
        {space && <MenuItem onClick={() => go("#/?at=env%2Fstand")}>Every business</MenuItem>}
        {mine.length > 0 && <p className="border-t border-border px-2.5 pt-2 pb-0.5 text-xs text-muted-foreground">Yours</p>}
        {mine.map((t) => (
          <MenuItem key={t.at} onClick={() => go(hashOf(t.at))}>
            <span className={cn("min-w-0 flex-1 truncate", env.saved?.at === t.at && "font-medium")}>{sentence(t.name)}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{businesses.find((b) => b.space === partsOfAddress(t.at).space)?.name ?? ""}</span>
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}
