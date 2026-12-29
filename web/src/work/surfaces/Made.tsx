// A surface an agent wrote. Its page runs in the locked frame (./Made.Locked.tsx) and can do three
// things: read what the surface says it reads, keep its own state, and ask for an act. Asking runs
// nothing: Cofork says what's wanted in its own words, outside the frame, and only a press there does it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { Button } from "@/components/ui/button";
import { tagOf } from "@/flow/Card";
import { client, useLook, useOnce } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { pickKey, type SurfaceProps } from "../types";
import { covering, keeping, narrowed, readQuery, readSay, told, type Say } from "./Made.bridge";
import { Locked } from "./Made.Locked";

interface Wanted extends Say {
  label: string;
  name: string;
  done: (was: string) => void;
}
// How long a fresh button ignores presses, so one aimed at the page can't land on it.
const ARM = 700;

export function useHtml(at: string, html: string | undefined, long: boolean | undefined): string | undefined {
  const full = useLook(long && html === undefined ? { at } : null).seen?.thing?.data?.html;
  return html ?? (typeof full === "string" ? full : undefined);
}

// Who added it, from the workspace's history: Cofork's word for it, not the page's.
function useMaker(at: string, space: string, name: string): string {
  const id = partsOfAddress(at).id.split(".")[0] ?? "";
  const history = useOnce(id ? { at: addressOf(space, "workspace", id) } : null).seen?.thing?.data?.history;
  if (!Array.isArray(history)) return "an agent";
  const added = (history as { by?: { name?: string; is?: string }; says?: string }[]).find((h) => h.says?.includes(`Added “${name}”`));
  return added?.by?.is === "agent" && added.by.name ? added.by.name : "an agent";
}

export function Made(p: SurfaceProps) {
  const { surface, space, at, things, total, picked, width, height } = p;
  const html = useHtml(at, surface.html, surface.long);
  const maker = useMaker(at, space, surface.name);
  const [off, setOff] = useState(false);
  const [wanted, setWanted] = useState<Wanted | null>(null);
  const [armed, setArmed] = useState(false);
  const [note, setNote] = useState("");

  const latest = useRef(p);
  useEffect(() => {
    latest.current = p;
  });
  // Kept here too, so two keeps in a row build on each other before the surface comes back.
  const kept = useRef<Record<string, unknown>>(surface.keeps ?? {});
  useEffect(() => {
    kept.current = surface.keeps ?? {};
  }, [surface.keeps]);
  const asking = useRef(false);

  useEffect(() => {
    if (!wanted) return;
    const t = window.setTimeout(() => setArmed(true), ARM);
    return () => window.clearTimeout(t);
  }, [wanted]);

  const tool = useCallback(async (name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const now = latest.current;
    if (name === "look") {
      const asked = readQuery(args);
      const read = asked && covering(now.surface.reads, asked, now.space);
      if (!asked || !read) throw new Error("This page didn't say it reads that.");
      const seen = await (await client()).look({
        at: addressOf(read.space ?? now.space),
        kind: read.kind,
        limit: 200,
        ...(read.text ? { text: read.text } : {}),
        ...(read.where ? { where: read.where } : {}),
        ...(read.order ? { order: read.order } : {}),
      });
      const found = narrowed(seen.groups.find((g) => g.kind === read.kind)?.things ?? [], asked).slice(0, read.limit ?? 200);
      return { things: found.map(told), total: found.length };
    }
    if (name === "keep") {
      const next = keeping(kept.current, args.values);
      if (!next) throw new Error("That's more than a page may keep, or it isn't a set of names and values.");
      kept.current = next.kept;
      // A change merges lists and records into what was there. A value kept again replaces what was,
      // so those are cleared first, in the same change.
      const deep = Object.entries(next.changed).filter(([, v]) => v !== null && typeof v === "object");
      if (deep.length) now.arrange([{ set: { id: now.surface.id, keeps: Object.fromEntries(deep.map(([k]) => [k, null])) } }, { set: { id: now.surface.id, keeps: next.changed } }]);
      else now.change({ keeps: next.changed }, { key: `keeps:${now.surface.id}` });
      return { kept: next.kept };
    }
    if (name === "say") {
      const say = readSay(args);
      if (!say) throw new Error("Say which act, on what, with what.");
      if (asking.current) throw new Error("One thing is already waiting for them.");
      asking.current = true;
      try {
        const thing = (await (await client()).look({ at: say.on })).thing;
        const can = thing?.can?.find((c) => c.act === say.act);
        if (!thing || !can) throw new Error("That can't be done there.");
        setNote("");
        setArmed(false);
        const was = await new Promise<string>((done) => setWanted({ ...say, label: can.label, name: thing.name, done }));
        return { was };
      } finally {
        asking.current = false;
        setWanted(null);
      }
    }
    throw new Error("Cofork has look, keep and say.");
  }, []);

  const data = useMemo(() => ({ kept: surface.keeps ?? {}, things: things.map(told), total, picked: things.filter((t) => picked.has(pickKey(t))).map((t) => t.at) }), [surface.keeps, things, total, picked]);

  const answer = (yes: boolean) => {
    const w = wanted;
    if (!w) return;
    if (!yes) return w.done("no");
    setArmed(false);
    void p.ask(w.act, w.on, w.input).then((r) => {
      if (r.was === "refused") setNote(r.says);
      w.done(r.was);
    });
  };

  return (
    <div className="flex flex-col" style={{ width, height }}>
      <div className="flex items-center gap-2 px-4 py-1 text-xs text-muted-foreground">
        <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", tagOf(maker))} />
        <span className="min-w-0 flex-1 truncate">Made by {maker}</span>
        <Button size="sm" variant="ghost" className="-mr-3 text-xs font-normal pointer-coarse:min-h-11" onClick={() => setOff(!off)}>
          {off ? "Run" : "Stop"}
        </Button>
      </div>
      <div className="min-h-0 flex-1">
        {off ? null : html === undefined ? <Skeleton className="m-4 h-24 rounded-tile" /> : <Locked html={html} title={`${surface.name}, made by ${maker}`} tool={tool} data={data} width={width} height={Math.max(0, height - 40)} className="!h-full !w-full" />}
      </div>
      {wanted && (
        <div role="alertdialog" aria-label={`${surface.name} wants to ${wanted.label}`} className="border-t border-border px-4 py-2.5 text-sm">
          <p className="wrap-anywhere">
            This page wants to <span className="font-medium">{wanted.label.toLowerCase()}</span> · {wanted.name}
          </p>
          {Object.keys(wanted.input).length > 0 && (
            <dl className="mt-1 max-h-28 overflow-y-auto text-xs text-muted-foreground">
              {Object.entries(wanted.input).map(([k, v]) => (
                <div key={k} className="flex gap-2">
                  <dt className="shrink-0">{k}</dt>
                  <dd className="min-w-0 whitespace-pre-wrap wrap-anywhere text-foreground">{typeof v === "string" ? v : JSON.stringify(v)}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="mt-2 flex justify-end gap-2">
            <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => answer(false)}>
              Don’t
            </Button>
            <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" disabled={!armed} onClick={() => answer(true)}>
              {wanted.label}
            </Button>
          </div>
        </div>
      )}
      {note && <p role="status" className="px-4 py-2 text-sm text-destructive">{note}</p>}
    </div>
  );
}
