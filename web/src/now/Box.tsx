// The one place to type. It knows where you are, what's open and which days you picked. Words that
// name a thing go to it; anything else is asked of an agent about that. Its button always says which,
// and what will happen is written under the words before anything can be sent. ⌘K from anywhere.
//
// It's a text box and, above it, ordinary lists of buttons: arrows go into them and back, Escape shuts
// them before it lets go. An act that needs more than words is asked for in a form drawn from its own
// schema.

import { X } from "lucide-react";
import { useCallback, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import type { Address, Can, Thing } from "@protocol/types.ts";
import { dayWords } from "@protocol/words.ts";
import { Say } from "@/components/patterns/Say";
import { Button } from "@/components/ui/button";
import { askFor, askId, find, nameOf, placeQuery, prefetch, useOnce, type Ask, type Hit, type Outcome } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { Answer, type Settled } from "./Answer";
import { Field } from "./Fields";
import type { Span } from "./Line";
import { madeBy } from "@/views/StartWords";
import { carry, drawn, fields, readForm, start, wordsField, type Raw } from "./schema";
import { Receipt } from "./Things";
import { spaceOf } from "./where";

export type Command = { id: string; label: string; run: () => void };
export type BoxHandle = { focus: () => void; ask: (on: Address, can: Can) => void };

// Words short enough to be a name are looked for as one.
const NAME = 60;
const useFind = (text: string, space: string): { hits: Hit[]; done: boolean; failed: boolean; retry: () => void } => {
  const words = text.trim().toLowerCase();
  const key = words && words.length < NAME ? `${space} ${words}` : "";
  const [got, setGot] = useState<{ key: string; hits: Hit[]; done: boolean; failed?: boolean }>({ key: "", hits: [], done: true });
  const [tries, setTries] = useState(0);
  const retry = useCallback(() => setTries((n) => n + 1), []);
  useEffect(() => {
    if (!key) return;
    const stop = new AbortController();
    const t = window.setTimeout(() => {
      find(words, space, stop.signal, (hits, done) => setGot({ key, hits, done })).catch(() => !stop.signal.aborted && setGot({ key, hits: [], done: true, failed: true }));
    }, 120);
    return () => {
      window.clearTimeout(t);
      stop.abort();
    };
  }, [key, words, space, tries]);
  return useMemo(() => {
    if (!key) return { hits: [], done: true, failed: false, retry };
    // The ones named for it first: what starts with the words, then what has them, then what mentions them.
    const near = ({ thing: { name } }: Hit) => ((n) => (n === words || n === `/${words}` ? 0 : n.replace(/^\W+/, "").startsWith(words) ? 1 : words.split(/\s+/).every((w) => n.includes(w)) ? 2 : 3))(name.toLowerCase());
    // What was found for the words before these stays until these are answered, less what no longer fits.
    const fits = got.key === key ? got.hits : got.hits.filter((h) => near(h) < 3);
    return { hits: [...fits].sort((a, b) => near(a) - near(b)), done: got.key === key && got.done, failed: got.key === key && got.failed === true, retry };
  }, [key, got, words, retry]);
};
// A few words that are in a thing's name are taken as its name.
const names = (text: string, t: Thing): boolean => {
  const words = text.trim().toLowerCase().split(/\s+/);
  return words.length <= 4 && !text.includes("?") && words.every((w) => t.name.toLowerCase().includes(w));
};
// What words can be made into besides an ask: something you want, or a business of its own.
const MAKES = ["goal", "start"];
const undoWords = (undo: string | null) => (undo ? `To undo: ${undo}` : "It can't be undone.");

export function Box({ at, name, version, offered, chosen, span, products, commands, onGo, onUnchoose, onUnspan, ref }: { at: Address; name: string; version: string | undefined; offered: Can[]; chosen: Thing | null; span: Span | null; products: Thing[]; commands: Command[]; onGo: (to: Address) => void; onUnchoose: () => void; onUnspan: () => void; ref: Ref<BoxHandle> }) {
  const [text, setText] = useState("");
  const [on, setOn] = useState(false);
  const [shut, setShut] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [picked, setPicked] = useState<Thing | null>(null);
  const [form, setForm] = useState<{ on: Address; can: Can } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ says: string; bad?: boolean; space?: string; undo?: string | null; then?: string } | null>(null);
  // An act whose words changed after it was read here, as it is now.
  const [moved, setMoved] = useState<{ space: string; can: Can } | null>(null);
  // Asked for, and there's more to read before a yes.
  const [asked, setAsked] = useState<Thing | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  useImperativeHandle(ref, () => ({
    focus: () => input.current?.focus(),
    ask: (target, can) => {
      setNote(null);
      setAsked(null);
      setForm({ on: target, can });
    },
  }));

  // What it would be about, and nobody guesses that: at Everything, a product has to be picked.
  // What describes Cofork itself (~) is nobody's product.
  const [about = ""] = [chosen?.at, at, picked?.at].filter((x) => x && spaceOf(x) !== "~");
  const space = spaceOf(about);
  // The product's own offers cover the things in it that offer nothing themselves.
  const product = useOnce(space ? placeQuery(space) : null).seen?.thing;
  const cans = [...(chosen?.can ?? []), ...(at && spaceOf(at) === space ? offered : []), ...(product?.can ?? [])].filter((c, i, all) => all.findIndex((x) => x.act === c.act) === i).map((c) => (moved?.space === space && moved.can.act === c.act ? moved.can : c));
  // Words are for an agent, wherever you are: what the product offers for them, never something the open
  // thing happens to take words for, like why it's being put away.
  const talk = product?.can?.find((c) => wordsField(c.input))?.act;
  const plain = cans.find((c) => c.act === talk);
  const makes = (about ? cans : offered).filter((c) => c !== plain && MAKES.includes(c.act));

  const words = text.trim();
  const { hits, done, failed, retry } = useFind(text, spaceOf(at));
  const top = words && hits[0] && names(words, hits[0].thing) ? hits[0].thing : null;
  const settled = words.length >= NAME || done;
  // Not found because nobody could look isn't the same as not there: it's never taken for an ask.
  const does: "nothing" | "again" | "wait" | "go" | "choose" | "ask" = !words ? "nothing" : top ? "go" : !settled ? "wait" : failed ? "again" : !about ? "choose" : plain ? "ask" : "wait";

  // Sent again because nobody heard back, it's the same ask, word for word. Anything that was answered,
  // a failure too, is over: sending the same words after that is a new one.
  const sent = useRef<{ key: string; ask: Ask } | null>(null);
  const send = async (a: Omit<Ask, "id">): Promise<Outcome | null> => {
    const key = JSON.stringify([a.space, a.can.act, a.on, a.input, a.why]);
    if (sent.current?.key !== key) sent.current = { key, ask: { ...a, id: askId() } };
    setBusy(true);
    setNote(null);
    try {
      const r = await askFor({ ...sent.current.ask, can: a.can });
      sent.current = null;
      if (r.was === "changed") setMoved({ space: a.space, can: r.can });
      if (r.was === "done") setNote({ says: r.says, space: a.space, undo: r.undo });
      // What it was offered on goes once it's used, so what was just drawn is what opens.
      if (r.was === "done" && a.can.act === "use-here") onGo(`${a.space}/flow/${String(a.input?.id)}`);
      else if (r.was === "waiting") setAsked({ at: r.at, kind: "want", name: a.can.label, says: a.can.then, version: r.waits.digest, waits: r.waits });
      else if (r.was === "changed") setNote({ says: "This has changed since you read it, so nothing was sent. Read what it does now.", then: `${r.can.then} ${undoWords(r.can.undo)}`, bad: true });
      else setNote({ says: r.was === "stale" ? `${r.says} ${r.now.says}` : r.says, bad: true });
      return r;
    } catch (e) {
      // What was typed stays: a failure never costs the words.
      setNote({ says: `${(e as Error).message} It may not have been sent. Your words are still here.`, bad: true });
      return null;
    } finally {
      setBusy(false);
    }
  };
  const landed = (r: Outcome | null) => r?.was === "done" || r?.was === "waiting";
  const days = span ? `${dayWords(span.from)} to ${dayWords(span.to)}` : "";
  const ask = async () => {
    const field = plain && wordsField(plain.input);
    if (!plain || !field || busy) return;
    const r = await send({ space, can: plain, on: about, input: { [field]: days ? `${words}\n\nAbout these days: ${days}.` : words }, ...(about === at && version ? { read: version } : {}) });
    if (landed(r)) {
      setText("");
      setPicked(null);
    }
  };
  const go = (to: Address) => {
    setText("");
    setShut(true);
    onGo(to);
  };
  // Enter pressed before the name was found still goes there. It never sends: nobody had read what would happen.
  const eager = useRef("");
  useEffect(() => {
    if (does === "wait" || does === "nothing") return;
    const was = eager.current;
    eager.current = "";
    if (does !== "go" || !top || was !== words) return;
    const t = window.setTimeout(() => {
      setText("");
      setShut(true);
      onGo(top.at);
    }, 0);
    return () => window.clearTimeout(t);
  }, [does, top, words, onGo]);
  const act = () => {
    if (does === "wait") eager.current = words;
    else if (does === "again") retry();
    else if (does === "go" && top) go(top.at);
    else if (does === "choose") {
      setChoosing(true);
      setShut(false);
      requestAnimationFrame(() => root.current?.querySelector<HTMLElement>("[data-choice]")?.focus());
    } else if (does === "ask") void ask();
  };
  const openForm = (can: Can) => {
    setForm({ on: about || "~", can });
    setNote(null);
  };

  // ---- what's above the box

  const local = words && words.length < NAME ? commands.filter((c) => words.toLowerCase().split(/\s+/).every((w) => c.label.toLowerCase().includes(w))) : [];
  const forms = cans.filter((c) => c !== plain);
  const short = words.length > 0 && words.length < NAME;
  const listed = choosing || hits.length > 0 || local.length > 0 || (short && about !== "" && (does === "go" || does === "again" || forms.length > 0));
  const open = on && !shut && !form && !asked && !busy && listed && (short || choosing);
  // The product they've already named leads.
  const byName = [...products].sort((a, b) => Number(words.toLowerCase().includes(b.name.toLowerCase())) - Number(words.toLowerCase().includes(a.name.toLowerCase())));
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if (e.nativeEvent.isComposing) return;
    const typing = e.target === input.current;
    const all = [...(root.current?.querySelectorAll<HTMLElement>("[data-choice]") ?? [])];
    const i = all.indexOf(e.target as HTMLElement);
    const el = input.current;
    if (e.key === "Escape") {
      if (open) {
        setShut(true);
        setChoosing(false);
        el?.focus();
      } else if (form || asked) {
        setForm(null);
        setAsked(null);
        requestAnimationFrame(() => input.current?.focus());
      } else if (typing) el?.blur();
      else return;
    } else if (typing && e.key === "Enter" && !e.shiftKey) act();
    // Down leaves the words only from their end, where it has nowhere else to go.
    else if (typing && e.key === "ArrowDown" && all.length && el?.selectionStart === text.length) all[0]?.focus();
    else if (i >= 0 && e.key === "ArrowDown") all[Math.min(i + 1, all.length - 1)]?.focus();
    else if (i >= 0 && e.key === "ArrowUp") (i ? all[i - 1] : el)?.focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const chips = [
    ...(span ? [{ id: "days", says: days, off: onUnspan }] : []),
    ...(chosen ? [{ id: "row", says: chosen.name, off: onUnchoose }] : []),
    ...(picked && about === picked.at ? [{ id: "product", says: picked.name, off: () => setPicked(null) }] : []),
  ];
  const aboutName = about && about === chosen?.at ? chosen.name : about && about === at ? name : about ? (picked?.name ?? "") : "";
  const button = does === "go" ? "Go there" : does === "again" ? "Look again" : does === "choose" ? "Choose a product" : (plain?.label ?? "Ask an agent");
  const hint = does === "go" && top ? `Goes to ${top.name}.` : does === "again" ? "Cofork couldn't look that up just now." : does === "choose" ? "An agent works on one product. Say which." : does === "ask" && plain ? `${plain.then} ${undoWords(plain.undo)}` : words && !settled ? "Looking for it…" : "";
  const heard = note ? `${note.says}${note.then ? ` ${note.then}` : ""}${note.undo ? ` To undo: ${note.undo}` : ""}` : words && settled ? `${hits.length ? `${hits.length} found. ` : short && !failed ? "Nothing by that name. " : ""}${hint}` : "";

  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={keys}
      onFocus={() => setOn(true)}
      onBlur={(e) => {
        if (root.current?.contains(e.relatedTarget)) return;
        setOn(false);
        setChoosing(false);
      }}
    >
      {open && (
        <div className="absolute inset-x-0 bottom-full z-popover mb-2 max-h-[min(24rem,50dvh)] overflow-y-auto overscroll-contain rounded-tile bg-background p-1 shadow-float ring-1 ring-border">
          {choosing ? (
            <Choices label="Which product is this about?">
              {byName.map((p) => (
                <Choice key={p.at} says={p.name} onPick={() => { setPicked(p); setChoosing(false); prefetch(p.at); input.current?.focus(); }} />
              ))}
            </Choices>
          ) : (
            <>
              {hits.length > 0 && (
                <Choices label="Go to">
                  {hits.slice(0, 7).map((h) => (
                    <Choice key={h.thing.at} says={h.thing.name} meta={[h.label, at ? "" : nameOf(spaceOf(h.thing.at))].filter((m) => m && m !== h.thing.name).join(" · ")} near={() => prefetch(h.thing.at)} onPick={() => go(h.thing.at)} />
                  ))}
                </Choices>
              )}
              {local.length > 0 && <Choices label="Do">{local.map((c) => <Choice key={c.id} says={c.label} onPick={() => { setText(""); c.run(); }} />)}</Choices>}
              {about !== "" && (does === "go" || does === "again" || forms.length > 0) && (
                <Choices label={`Or ask, about ${chosen ? "this" : aboutName}`}>
                  {(does === "go" || does === "again") && plain && <Choice says={`${plain.label}: “${words}”`} meta={`${plain.then} ${undoWords(plain.undo)}`} below onPick={() => void ask()} />}
                  {forms.map((c) => <Choice key={c.act} says={`${c.label}…`} onPick={() => openForm(c)} />)}
                </Choices>
              )}
            </>
          )}
        </div>
      )}
      {form ? (
        <ActForm key={`${form.can.act} ${form.on}`} can={form.can} on={form.on} words={words} days={days} busy={busy} error={note?.bad ? note.says : ""} onClose={() => { setForm(null); setNote(null); requestAnimationFrame(() => input.current?.focus()); }} onSend={async (a) => {
          const r = await send(a);
          if (r?.was === "changed") setForm({ ...form, can: r.can });
          if (!landed(r)) return r;
          setForm(null);
          setText("");
          const to = r ? madeBy(a.can.act, a.space, a.input, r) : null;
          if (to) {
            onGo(to);
            return null;
          }
          if (r?.was === "done") requestAnimationFrame(() => input.current?.focus());
          return null;
        }} />
      ) : asked ? (
        <Asked key={`${asked.at} ${asked.version}`} thing={asked} onClose={() => { setAsked(null); setNote({ says: "It waits with the rest of what waits on you." }); requestAnimationFrame(() => input.current?.focus()); }} onSettled={(s) => { setAsked(null); setNote({ says: `${s.yes ? "You said yes." : "You said no."} ${s.says}`, space: spaceOf(s.at), undo: s.undo }); requestAnimationFrame(() => input.current?.focus()); }} />
      ) : (
        <form
          aria-label="Find or ask"
          onSubmit={(e) => {
            e.preventDefault();
            act();
          }}
          className="rounded-panel bg-background p-2 pl-4 shadow-float ring-1 ring-border focus-within:ring-ring/50"
        >
          {chips.length > 0 && (
            <ul aria-label="What you're asking about" className="flex flex-wrap gap-1.5 pt-0.5 pb-1">
              {chips.map((c) => (
                <li key={c.id} className="flex max-w-full items-center gap-0.5 rounded-full bg-muted pl-2.5 text-xs text-foreground">
                  <span className="truncate">{c.says}</span>
                  <button type="button" aria-label={`Leave out ${c.says}`} onClick={() => { c.off(); input.current?.focus(); }} className="grid size-6 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:size-11">
                    <X className="size-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-end gap-2">
            <textarea
              ref={input}
              rows={1}
              value={text}
              aria-label={aboutName ? `Find anything, or ask about ${aboutName}` : "Find anything, or ask an agent"}
              aria-describedby={hint ? `${id}h` : undefined}
              placeholder={`Find or ask about ${chosen || aboutName.length > 24 ? "this" : aboutName || "anything"}`}
              onChange={(e) => {
                setText(e.target.value);
                setShut(false);
                setChoosing(false);
                setNote(null);
              }}
              className="field-sizing-content max-h-40 min-h-8 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground pointer-coarse:min-h-11 pointer-coarse:py-3 pointer-coarse:text-base"
            />
            {/* Nothing typed, nothing to press. */}
            {does !== "nothing" && (
              <Button type="submit" size="sm" disabled={busy || does === "wait"} className="pointer-coarse:min-h-11">
                {busy ? "Sending…" : button}
              </Button>
            )}
          </div>
          {hint && <p id={`${id}h`} className="pt-0.5 pr-2 pb-1 text-xs text-muted-foreground">{hint}</p>}
          {(does === "ask" || does === "choose") && makes.length > 0 && (
            <div className="-ml-3.5 flex flex-wrap items-center">
              {makes.map((c) => <Button key={c.act} size="sm" variant="ghost" disabled={busy} className="pointer-coarse:min-h-11" onClick={() => openForm(c)}>{c.label}…</Button>)}
            </div>
          )}
          {note && (
            <p className={cn("pt-0.5 pr-2 pb-1 text-xs wrap-anywhere", note.bad ? "text-destructive" : "text-foreground")}>
              <Receipt says={note.says} space={note.space ?? ""} />
              {note.undo && ` To undo: ${note.undo}`}
            </p>
          )}
        </form>
      )}
      <Say wait={note ? 100 : 700}>{heard}</Say>
    </div>
  );
}

const Choices = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <p className="px-3 pt-2 pb-1 text-xs text-muted-foreground" aria-hidden="true">{label}</p>
    <ul aria-label={label}>{children}</ul>
  </div>
);
const Choice = ({ says, meta, below = false, near, onPick }: { says: string; meta?: string; below?: boolean; near?: () => void; onPick: () => void }) => (
  <li>
    <button type="button" data-choice="" onClick={onPick} onPointerEnter={near} onFocus={near} className={cn("flex min-h-9 w-full items-baseline gap-3 rounded-item px-3 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:min-h-11", below && "flex-col gap-0")}>
      <span className="min-w-0 max-w-full flex-1 truncate text-foreground">{says}</span>
      {meta && <span className={cn("text-xs text-foreground/70", !below && "max-w-1/2 shrink-0 truncate")}>{meta}</span>}
    </button>
  </li>
);

// The whole of what a yes covers, when the line under the box wasn't all of it.
function Asked({ thing, onClose, onSettled }: { thing: Thing; onClose: () => void; onSettled: (s: Settled) => void }) {
  const root = useRef<HTMLElement>(null);
  const id = useId();
  useEffect(() => root.current?.querySelector<HTMLElement>("[role=group]")?.focus(), []);
  return (
    <section ref={root} aria-labelledby={id} className="max-h-[70dvh] space-y-3 overflow-y-auto overscroll-contain rounded-panel bg-background p-4 shadow-float ring-1 ring-border">
      <div className="flex items-start gap-3">
        <h2 id={id} className="min-w-0 flex-1 text-sm font-medium text-foreground">Read this before you say yes</h2>
        <Button size="sm" variant="ghost" className="-mt-1.5 -mr-1.5 pointer-coarse:min-h-11" onClick={onClose}>Later</Button>
      </div>
      <Answer thing={thing} onSettled={onSettled} />
    </section>
  );
}

function ActForm({ can, on, words, days, busy, error, onClose, onSend }: { can: Can; on: Address; words: string; days: string; busy: boolean; error: string; onClose: () => void; onSend: (a: Omit<Ask, "id">) => Promise<Outcome | null> }) {
  const schema = useMemo(() => can.input ?? {}, [can]);
  // What was typed already goes where words go.
  const [raw, setRaw] = useState<Raw>(() => {
    const s = start(schema, schema);
    const open = fields(schema).filter((f) => typeof s === "object" && s[f.name] === "" && ["text", "long"].includes(drawn(f.schema, schema)));
    const need = open.find((f) => f.required);
    // More than a name's worth goes where there's room for a sentence, not into the name.
    const room = need && drawn(need.schema, schema) === "text" && words.split(/\s+/).length > 4 ? open.find((f) => drawn(f.schema, schema) === "long") : undefined;
    const first = (room ?? need)?.name;
    return words && first && typeof s === "object" ? { ...s, [first]: words } : s;
  });
  const [wrong, setWrong] = useState(new Map<string, string>());
  const [drew, setDrew] = useState(schema);
  if (drew !== schema) {
    setDrew(schema);
    setRaw(carry(raw, start(schema, schema)));
  }
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  const none = !fields(schema).length && (!can.input || schema.additionalProperties === false);
  // Everything answers for the space all packs live in.
  const space = spaceOf(on) || "~";
  // The version that was read when this opened goes with it, whatever has come in since, so an ask about
  // something that has moved on is caught.
  const seen = useOnce(on && space !== "~" ? placeQuery(on) : null).seen?.thing?.version;
  const [read, setRead] = useState(seen);
  if (!read && seen) setRead(seen);
  useEffect(() => form.current?.querySelector<HTMLElement>("input,textarea,select,button[type=submit]")?.focus(), []);
  return (
    <form
      ref={form}
      aria-labelledby={id}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        const r = none ? { value: {}, wrong: new Map<string, string>() } : readForm(schema, schema, raw, true);
        setWrong(r.wrong);
        if (r.wrong.size) return void requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
        void onSend({ space, can, input: (r.value ?? {}) as Record<string, unknown>, ...(on && on !== "~" ? { on } : {}), ...(read && on !== "~" ? { read } : {}), ...(days ? { why: `Looking at ${days}.` } : {}) }).then((r) => {
          if (r?.was === "stale") setRead(r.now.version);
          if (r?.was === "changed") setRead(r.version);
          // The button is described by what it does, so coming back to it reads the new words.
          if (r) requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("button[type=submit]")?.focus());
        });
      }}
      className="max-h-[70dvh] space-y-4 overflow-y-auto overscroll-contain rounded-panel bg-background p-4 shadow-float ring-1 ring-border"
    >
      <div>
        <h2 id={id} className="text-sm font-medium text-foreground">{can.label}</h2>
        <p className="text-xs text-muted-foreground">{on && on !== "~" ? `About ${nameOf(on)}${days ? `, ${days}` : ""}` : "For everything here"}</p>
      </div>
      {!none && <Field name="" given={{ ...schema, title: "" }} root={schema} required raw={raw} onRaw={setRaw} wrong={wrong} at="" />}
      <p id={`${id}t`} className="text-xs text-muted-foreground">{can.then} {undoWords(can.undo)}</p>
      <div role="alert" className="text-xs text-destructive empty:hidden">{error}</div>
      <div className="flex gap-2">
        {/* Not `disabled` while it sends: that would drop the focus of whoever pressed it. */}
        <Button type="submit" size="sm" aria-disabled={busy} aria-describedby={`${id}t`} className="aria-disabled:opacity-50 pointer-coarse:min-h-11">{busy ? "Sending…" : can.label}</Button>
        <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
