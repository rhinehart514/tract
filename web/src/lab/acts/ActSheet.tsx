// The one form for asking (open.ts). It says what the act does and how to take it back before there's a
// button, and draws its fields from the act's own schema. If what it does changes while the form is open,
// nothing is sent and the new words are shown; if a yes would cover more than was on screen, the whole of
// it is read first.

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import type { Address, Can, Thing } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { askFor, askId, nameOf, placeQuery, useOnce, type Ask } from "@/lib/protocol";
import { Answer } from "@/now/Answer";
import { hashOf } from "@/now/where";
import { note } from "../shell/ctx";
import { Field } from "./Fields.tsx";
import { ACT, type ActAsk } from "./open.ts";
import { carry, drawn, fields, readForm, start, type Raw } from "./schema.ts";

const undoWords = (undo: string | null) => (undo ? `To undo: ${undo}` : "It can't be undone.");

// Where to go once something is made: the business that was started, on the goal it was started for, or
// the goal or idea itself. Each is numbered like the statement that made it.
const madeBy = (a: Omit<Ask, "id">, at: Address, says: string): Address | null => {
  const { id } = partsOfAddress(at);
  if (a.can.act === "goal" || a.can.act === "idea") return addressOf(a.space, a.can.act, id);
  if (a.can.act === "use-here") return addressOf(a.space, "flow", String(a.input.id));
  const started = a.can.act === "start" ? / is started: (\S+)\.$/.exec(says)?.[1] : undefined;
  return started ? (a.input.goal ? addressOf(started, "goal", id) : addressOf(started)) : null;
};

export function ActSheet() {
  const [open, setOpen] = useState<ActAsk & { n: number } | null>(null);
  const [asked, setAsked] = useState<Thing | null>(null);
  const n = useRef(0);
  useEffect(() => {
    const on = (e: Event) => {
      setAsked(null);
      setOpen({ ...(e as CustomEvent<ActAsk>).detail, n: ++n.current });
    };
    window.addEventListener(ACT, on);
    return () => window.removeEventListener(ACT, on);
  }, []);
  // Gone somewhere else: the form was about where you were.
  useEffect(() => {
    const away = () => setOpen(null);
    window.addEventListener("hashchange", away);
    return () => window.removeEventListener("hashchange", away);
  }, []);
  const close = () => {
    if (asked) note("It waits with the rest of what waits on you.");
    setOpen(null);
  };
  return (
    <Sheet open={open !== null} onOpenChange={(o) => !o && close()} title={asked ? "Read this before you say yes" : (open?.can.label ?? "")} className="max-w-lg">
      <div data-act-sheet className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-5">
        {asked ? (
          <Answer
            key={asked.at}
            thing={asked}
            onSettled={(s) => {
              note(`${s.yes ? "You said yes." : "You said no."} ${s.says}`);
              setOpen(null);
            }}
          />
        ) : (
          open && <ActForm key={open.n} request={open} onAsked={setAsked} onDone={() => setOpen(null)} onCancel={close} />
        )}
      </div>
    </Sheet>
  );
}

function ActForm({ request: { on, can: first, words = "", why = "" }, onAsked, onDone, onCancel }: { request: ActAsk; onAsked: (t: Thing) => void; onDone: () => void; onCancel: () => void }) {
  // As it was on screen. It's swapped only for a newer one that's shown as newer.
  const [can, setCan] = useState<Can>(first);
  const schema = useMemo(() => can.input ?? {}, [can]);
  const [raw, setRaw] = useState<Raw>(() => {
    const s = start(schema, schema);
    const open = fields(schema).filter((f) => typeof s === "object" && s[f.name] === "" && ["text", "long"].includes(drawn(f.schema, schema)));
    const need = open.find((f) => f.required);
    // More than a name's worth goes where there's room for a sentence, not into the name.
    const room = need && drawn(need.schema, schema) === "text" && words.split(/\s+/).length > 4 ? open.find((f) => drawn(f.schema, schema) === "long") : undefined;
    const into = (room ?? need)?.name;
    return words && into && typeof s === "object" ? { ...s, [into]: words } : s;
  });
  const [wrong, setWrong] = useState(new Map<string, string>());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [drew, setDrew] = useState(schema);
  if (drew !== schema) {
    setDrew(schema);
    setRaw(carry(raw, start(schema, schema)));
  }
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  // Sent again because nobody heard back, it's the same ask. Anything answered, a failure too, is over.
  const sent = useRef<{ key: string; ask: Ask } | null>(null);
  const none = !fields(schema).length && (!can.input || schema.additionalProperties === false);
  const space = partsOfAddress(on).space || "~";
  // The version that was read when this opened goes with it, so an ask about something that has moved on
  // is caught.
  const version = useOnce(space !== "~" ? placeQuery(on) : null).seen?.thing?.version;
  const [read, setRead] = useState(version);
  if (!read && version) setRead(version);
  useEffect(() => {
    const t = window.setTimeout(() => {
      // Somebody already in a field stays there: taken back to the first, their words would land in it.
      if (form.current?.contains(document.activeElement)) return;
      form.current?.querySelector<HTMLElement>("input,textarea,select,button[type=submit]")?.focus();
    }, 50);
    return () => window.clearTimeout(t);
  }, []);
  const submit = async () => {
    if (busy) return;
    const r0 = none ? { value: {}, wrong: new Map<string, string>() } : readForm(schema, schema, raw, true);
    setWrong(r0.wrong);
    if (r0.wrong.size) return void requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
    const a: Omit<Ask, "id"> = { space, can, input: (r0.value ?? {}) as Record<string, unknown>, ...(on !== "~" ? { on } : {}), ...(read && on !== "~" ? { read } : {}), ...(why ? { why } : {}) };
    const key = JSON.stringify([a.space, a.can.act, a.on, a.input, a.why]);
    if (sent.current?.key !== key) sent.current = { key, ask: { ...a, id: askId() } };
    setBusy(true);
    setError("");
    try {
      const r = await askFor({ ...sent.current.ask, can });
      sent.current = null;
      if (r.was === "waiting") return onAsked({ at: r.at, kind: "want", name: can.label, says: can.then, version: r.waits.digest, waits: r.waits });
      if (r.was === "done") {
        const to = madeBy(a, r.at, r.says);
        if (to) window.location.hash = hashOf(to);
        else note(`${r.says}${r.undo ? ` To undo: ${r.undo}` : ""}`);
        return onDone();
      }
      if (r.was === "changed") {
        setCan(r.can);
        setRead(r.version);
        setError("This has changed since you read it, so nothing was sent. Read what it does now.");
      } else {
        if (r.was === "stale") setRead(r.now.version);
        setError(r.was === "stale" ? `${r.says} ${r.now.says}` : r.says);
      }
      // The button is described by what it does, so coming back to it reads the new words.
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("button[type=submit]")?.focus());
    } catch (e) {
      // What was typed stays: a failure never costs the words.
      setError(`${(e as Error).message} It may not have been sent. Your words are still here.`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      ref={form}
      aria-label={can.label}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="space-y-4"
    >
      <p className="text-xs text-muted-foreground">{on !== "~" ? `About ${nameOf(on)}` : "For everything here"}</p>
      {!none && <Field name="" given={{ ...schema, title: "" }} root={schema} required raw={raw} onRaw={setRaw} wrong={wrong} at="" />}
      <p id={`${id}t`} className="text-sm text-muted-foreground">{can.then} {undoWords(can.undo)}</p>
      <div role="alert" className="text-sm text-destructive empty:hidden">{error}</div>
      <div className="flex gap-2">
        {/* Not `disabled` while it sends: that would drop the focus of whoever pressed it. */}
        <Button type="submit" size="sm" aria-disabled={busy} aria-describedby={`${id}t`} className="aria-disabled:opacity-50 pointer-coarse:min-h-11">{busy ? "Sending…" : can.label}</Button>
        <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
