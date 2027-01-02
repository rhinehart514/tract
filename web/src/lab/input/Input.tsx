// The one input. It knows where you are and what you've picked. While you type it says what it
// understood, what Enter will do and what isn't possible yet; Enter puts the place together at once, a
// short question is answered where you are, and an order to an agent starts one.

import { ArrowUp, Plus, X } from "lucide-react";
import { ownPane } from "@core/panes.ts";
import { useOwnKinds } from "@/environment/records.tsx";
import { readPanes, surfacesOf } from "@core/panesaid.ts";
import { readOrder, type Ordered } from "@core/saidact.ts";
import { undoLast } from "../shell/undo";
import { Commands, type Sheeted } from "./Commands.tsx";
import { scoped } from "@/environment/starts";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import { dayWords } from "@protocol/words.ts";
import { useKeys } from "@/hooks/useKeys";
import { askFor, askId, sayMine, useLook, type Ask } from "@/lib/protocol";
import { modalOpen } from "@/lib/focus";
import { cn } from "@/lib/utils";
import { hashOf } from "@/now/where";
import { receiptWords, useBusinesses, useOnceAt } from "../shell/data";
import { FOCUS, note, pick, setHere, takeAsked, useHere } from "../shell/ctx";
import { answerOf, sayingOf } from "./read";
import { beginOf } from "./starting.ts";
import { BeginPanel, startBusiness, startFolder } from "./Begin";
import { Picked } from "./Picked";
import { Acts, Matches } from "./Reach.tsx";
import { lookingAt } from "../acts/open.ts";
import { useUnderstood, type Understood } from "./useUnderstood";

const PRODUCTS = { kind: "product", limit: 200 } as const;
const goTo = (hash: string) => window.location.assign(hash);

// What was just said, until it's read or a few seconds pass.
export function Noted({ className }: { className: string }) {
  const { note: said } = useHere();
  useEffect(() => {
    if (!said || said.bad) return;
    const t = window.setTimeout(() => note(""), 8000);
    return () => window.clearTimeout(t);
  }, [said]);
  if (!said) return null;
  return (
    <p role="status" className={cn("lab-rise absolute left-1/2 flex w-max max-w-full -translate-x-1/2 items-start gap-2 rounded-tile bg-background px-3.5 py-2 text-sm shadow-float", said.bad ? "text-destructive" : "text-foreground", className)}>
      <span className="min-w-0">{said.says}</span>
      <button type="button" aria-label="Dismiss" onClick={() => note("")} className="shrink-0 rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"><X className="size-4" /></button>
    </p>
  );
}

export const Input = ({ space }: { space: string | null }) => {
  const here = useHere();
  const businesses = useBusinesses();
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  // A business chosen in the panel, when none was named.
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Where the list of what can be done was opened, so moving on shuts it.
  const [listed, setListed] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const context = chosen ?? here.workspace?.space ?? space;
  const selected = here.selection[0]?.at ?? null;
  const on = selected ?? context ?? "~";
  const begin = beginOf(text);
  const kept = useOwnKinds(context ?? "*");
  const own = useMemo(() => kept.map(ownPane), [kept]);
  // What it'll be called, when the person has changed what was made of their words.
  const [named, setNamed] = useState<string | null>(null);
  const [progress, setProgress] = useState("");
  const [selling, setSelling] = useState(true);
  const name = named ?? begin?.name ?? "";
  // A sentence that orders something is shown as what it would do; it never becomes a page.
  const order = !begin && text.trim() ? readOrder(text, businesses) : null;
  const panes = !begin && !order && text.trim() ? readPanes(text, businesses, own) : null;
  const [sheet, setSheet] = useState<Sheeted | null>(null);
  const got = useUnderstood(begin || order ? "" : text, context, selected);
  // No business on record, as opposed to none read yet.
  const known = useLook(PRODUCTS).seen !== null;
  const none = known && businesses.length === 0;
  // What a sentence about panes puts up is known at once, before anything is asked.
  const early = Boolean(order) || Boolean(panes && (got?.text !== text.trim() || panes.refuses));
  const fresh = got && got.text === text.trim() ? got : null;
  const local = text.trim() && !order ? (here.local?.(text) ?? []) : [];
  const saying = sayingOf(text);

  useKeys((e) => {
    if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.defaultPrevented && !modalOpen() && !(e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable]"))) {
      e.preventDefault();
      box.current?.focus();
      box.current?.select();
    }
  });
  useEffect(() => {
    const put = (words: string) => {
      if (words) setText(words);
      box.current?.focus();
    };
    const on = (e: Event) => {
      e.preventDefault();
      put((e as CustomEvent<string>).detail);
    };
    const asked = takeAsked();
    if (asked !== null) put(asked);
    window.addEventListener(FOCUS, on);
    return () => window.removeEventListener(FOCUS, on);
  }, []);
  // Grows with what's in it, a few lines at most.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(120, el.scrollHeight)}px`;
  }, [text]);

  const done = useCallback(() => {
    setText("");
    setChosen(null);
    setNamed(null);
    setProgress("");
    box.current?.blur();
  }, []);

  const target = saying === "agent" && context && (fresh?.composed.spaces.length ?? 0) > 1 ? context : (fresh?.composed.step?.space ?? fresh?.composed.spaces[0]?.space ?? context);
  const compose = async () => {
    const words = text.trim();
    const to = target ?? businesses[0]?.space;
    if (!words) return;
    if (!to) return note("Start a business first: type its web address or its name. There's nothing on record to show yet.", true);
    setBusy(true);
    // Seen at once: the place takes its title while it's being put together.
    // What's on record shows at once; the server writes down the same panes.
    const panes = readPanes(words, businesses, own);
    const every = !context || here.all;
    setHere({ composing: { words, panes: panes ? scoped(surfacesOf(panes), every) : [], space: every ? null : context } });
    box.current?.blur();
    try {
      const r = await sayMine({ space: to, act: "intend", on: to, input: { text: words, ...(every ? { all: true } : {}), ...(selected ? { selected } : {}) } });
      const at = r.was === "done" ? /[^\s:/]+\/workspace\/[^\s.]+/.exec(r.says)?.[0] : undefined;
      if (at) {
        done();
        pick(null);
        goTo(hashOf(at));
      } else {
        setHere({ composing: null });
        note(receiptWords(r).says, true);
      }
    } catch (e) {
      setHere({ composing: null });
      note((e as Error).message, true);
    }
    setBusy(false);
  };
  // What handing it to an agent does, as offered where it would land: shown under the words, and the
  // yes is only signed over a plan that says the same.
  const bench = here.workspace ? addressOf(here.workspace.space, "workspace", here.workspace.id) : null;
  const offeredAt = text.trim() && !begin ? (bench ?? target) : null;
  const agentCan = useOnceAt(offeredAt).seen?.thing?.can?.find((c) => c.act === (bench ? "direct" : "work"));
  // An agent spends on one business, and nobody guesses which.
  const guessed = !here.workspace && !context && businesses.length > 1 && !fresh?.composed.spaces[0]?.why.includes("you named");
  // Sent again because nobody heard back, it's the same ask. Anything answered, a failure too, is over.
  const sent = useRef<{ key: string; ask: Ask } | null>(null);
  const hand = async () => {
    const words = text.trim();
    const to = here.workspace?.space ?? target;
    if (!words || !to) return;
    if (guessed) return note("Pick which business it's for first.", true);
    if (!agentCan) return note("Still reading what an agent does here. Press it again in a moment.", true);
    setBusy(true);
    const about = here.selection.map((p) => p.at);
    const why = lookingAt();
    const a: Omit<Ask, "id"> = {
      space: to,
      can: agentCan,
      ...(bench ? { on: bench, input: { how: words, about } } : { on: about[0] && partsOfAddress(about[0]).space === to ? about[0] : to, input: { ask: words } }),
      ...(why ? { why } : {}),
    };
    const key = JSON.stringify([a.space, a.can.act, a.on, a.input, a.why]);
    if (sent.current?.key !== key) sent.current = { key, ask: { ...a, id: askId() } };
    try {
      const r = await askFor({ ...sent.current.ask, can: agentCan });
      sent.current = null;
      if (r.was === "done") {
        note(`${r.says}${r.undo ? ` To undo: ${r.undo}` : ""}`);
        done();
      } else if (r.was === "waiting") {
        note("It waits for your yes: read all of it first.");
        done();
        goTo(hashOf(r.at));
      } else if (r.was === "changed") note("What this does has changed since it was on screen, so nothing was sent. Read it and send it again.", true);
      else note(r.was === "stale" ? `${r.says} ${r.now.says}` : r.says, true);
    } catch (e) {
      note(`${(e as Error).message} It may not have been sent. Your words are still here.`, true);
    }
    setBusy(false);
  };
  const start = (go: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    void go().then(done, (e: Error) => (setProgress(""), note(e.message, true))).finally(() => setBusy(false));
  };
  const obey = (o: Ordered) => {
    if (none) return note("Start a business first: type its web address or its name. There's nothing on record to do that to yet.", true);
    if (o.is === "undo") {
      const screen = here.local?.("undo")[0];
      done();
      return void (screen ? here.run?.(screen) : undoLast(() => Promise.resolve("There's nothing to undo here.")).then((says) => says && note(says)));
    }
    if (o.is === "reuse") {
      if (!here.openOn) return note("Open the screen you want to use there first, then say it again.", true);
      here.openOn(o.on);
      return done();
    }
    setSheet(o);
    done();
  };
  // Enter pressed before the businesses were read isn't lost: it goes as soon as they are.
  const held = useRef<{ words: string; agent: boolean } | null>(null);
  const enter = (agent: boolean) => {
    if (busy || !text.trim()) return;
    if (!begin && !known) return void (held.current = { words: text, agent });
    if (begin) {
      if (begin.kind === "words" && !begin.words) return;
      const had = businesses.find((b) => b.name.toLowerCase() === name.trim().toLowerCase());
      if (had) return (done(), goTo(hashOf(had.space)));
      return name.trim() ? start(() => startBusiness(begin, name.trim(), setProgress, selling)) : undefined;
    }
    if (order && !agent) return obey(order);
    // A business's own name is a place to go, not something to work on.
    const named = !agent && businesses.find((b) => b.name.toLowerCase() === text.trim().toLowerCase());
    if (named) return (done(), goTo(hashOf(named.space)));
    if (!agent && local[0] && here.run) {
      here.run(local[0]);
      return done();
    }
    // Something Cofork doesn't do makes no page: it says so and stops.
    const refused = fresh?.composed.refuses ?? panes?.refuses;
    if (refused) {
      note(refused, true);
      return;
    }
    if (agent || saying === "agent") return void hand();
    // The answer is already on screen: Enter has nothing to do but keep it there.
    if (saying === "question" && !panes && answerFor(text, fresh)) return;
    void compose();
  };

  const release = useEffectEvent(() => {
    const h = held.current;
    held.current = null;
    if (h?.words === text) enter(h.agent);
  });
  useEffect(() => {
    if (known) release();
  }, [known]);

  // Once it's being put together, the place itself is the answer: the panel steps out of its way.
  const open = focused && text.trim().length >= 3 && (!busy || Boolean(begin));
  return (
    // Its own strip under the page, so nothing is ever behind it. What opens while typing rises over the page.
    <div className="relative z-bar flex shrink-0 justify-center px-3 pt-2 pb-3 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-4 before:bg-linear-to-t before:from-(--canvas) sm:px-4 sm:pb-4">
      <div data-input role="region" aria-label="Ask or do" className="relative flex w-full max-w-[42rem] flex-col gap-2" onBlur={() => window.setTimeout(() => setFocused(Boolean(document.activeElement?.closest("[data-input]"))), 160)}>
        {!open && <Noted className="bottom-full mb-2" />}
        {here.selection.length > 0 && !open && <Picked />}
        {listed === on && !open && <Acts on={on} onDone={() => setListed(null)} />}
        {here.days && !open && (
          <p className="flex items-center gap-1 self-start rounded-item bg-background py-1 pr-1 pl-3 text-sm shadow-float">
            Looking at {dayWords(here.days.from)} to {dayWords(here.days.to)}
            <button type="button" aria-label="Stop looking at these days" onClick={() => setHere({ days: null })} className="rounded-item p-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"><X className="size-4" /></button>
          </p>
        )}
        {open && (
          <div className="absolute inset-x-0 bottom-full mb-2 overflow-hidden rounded-panel bg-background shadow-float ring-1 ring-border">
          {/* What couldn't be done is said here too: the panel is over the note. */}
          {here.note?.bad && <p role="status" className="border-b border-border px-4 py-2 text-sm text-destructive">{here.note.says}</p>}
          {begin && (
            <BeginPanel
              begin={begin}
              businesses={businesses}
              busy={busy}
              progress={progress}
              name={name}
              onName={setNamed}
              selling={selling}
              onSelling={setSelling}
              onStart={() => enter(false)}
              onRepo={(r) => start(() => startFolder(r.dir, setProgress, selling, r))}
            />
          )}
          {/* What's done here at once needs no other way offered. */}
          {!begin && local.length === 0 && <Matches text={text} space={space} on={on} onDone={done} />}
          {!begin && (early || (panes && none)) && local.length === 0 && (
            <p className="flex items-baseline gap-2 px-4 py-3 text-sm">
              <kbd className="rounded-item bg-muted px-1.5 py-0.5 font-sans text-xs text-muted-foreground">Enter</kbd>
              <span>
                {none
                  ? "Start a business first: there's nothing on record yet."
                  : order
                    ? SAYS[order.is](order.is === "reuse" ? (businesses.find((b) => b.space === order.on)?.name ?? order.on) : "")
                    : panes?.refuses ?? `Puts together ${surfacesOf(panes as NonNullable<typeof panes>).map((s) => s.name.toLowerCase()).join(", ")}.${panes?.unread.length ? ` Didn't read “${panes.unread.join(", ")}”.` : ""}`}
              </span>
            </p>
          )}
          {!begin && !((early || (panes && none)) && local.length === 0) && (
            <Panel
              text={text}
              got={fresh ?? got}
              saying={saying}
              local={local.map((d) => d.says)}
              businesses={businesses}
              context={context}
              onContext={setChosen}
              onCompose={() => void compose()}
              onHand={() => void hand()}
              busy={busy}
              inWorkspace={Boolean(here.workspace)}
              guessed={guessed}
              agent={agentCan ? `${agentCan.then} ${agentCan.undo ? `To undo: ${agentCan.undo}` : "It can't be undone."}` : ""}
            />
          )}
          </div>
        )}
        <Commands order={sheet} space={context} businesses={businesses} close={() => setSheet(null)} />
        <div className="rounded-panel bg-background shadow-float ring-1 ring-border">
          <form
            className="flex items-end gap-2 py-1.5 pr-1.5 pl-2"
            onSubmit={(e) => {
              e.preventDefault();
              enter(false);
            }}
          >
            <button type="button" aria-label="What can be done here" aria-expanded={listed === on} onClick={() => setListed(listed === on ? null : on)} className="flex size-9 shrink-0 items-center justify-center rounded-item text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:size-11">
              <Plus className="size-4" />
            </button>
            <textarea
              ref={box}
              rows={1}
              value={text}
              aria-label="Say what you're after"
              placeholder={here.selection.length ? `Ask about ${here.selection.length === 1 ? here.selection[0]?.name : `these ${here.selection.length}`}` : here.workspace ? "Ask, change this, or start something" : "What are you trying to do?"}
              onChange={(e) => {
                setText(e.target.value);
                if (here.note?.bad) note("");
              }}
              onFocus={() => setFocused(true)}
              // A press inside the panel lands first.
              onBlur={() => window.setTimeout(() => setFocused(document.activeElement === box.current || Boolean(box.current?.closest("[data-input]")?.contains(document.activeElement))), 160)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  enter(e.metaKey || e.ctrlKey);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  if (text) setText("");
                  else box.current?.blur();
                }
              }}
              className="min-h-9 flex-1 resize-none bg-transparent py-2 text-base leading-5 outline-none placeholder:text-muted-foreground"
            />
            {text.trim() ? (
              <button type="submit" aria-label="Go" disabled={busy} className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-45 pointer-coarse:size-11">
                <ArrowUp className="size-4" />
              </button>
            ) : (
              <kbd className="mr-2 mb-2 hidden font-sans text-xs text-muted-foreground sm:block">/</kbd>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};

// What Enter does with an order, before it's pressed.
const SAYS: Record<Ordered["is"], (on: string) => string> = {
  undo: () => "Takes back your last change.",
  move: () => "Shows what would move and what it costs, to say yes to.",
  authority: () => "Fills in the limits for you to read and change. Nothing is given yet.",
  reuse: (on) => `Sets this screen up for ${on}.`,
  try: () => "Fills in a new approach for you to read and add. Nothing goes out.",
};

const answerFor = (text: string, got: Understood | null): { says: string; more: string[] } | null => {
  if (!got) return null;
  const direct = got.composed.refuses ?? (got.composed.payment ? got.composed.answer : undefined);
  if (direct) return { says: direct, more: [] };
  if (got.day && /\b(why|fell|fall|drop|happen|changed)\b/i.test(text)) return { says: got.day, more: [] };
  if (got.business) {
    const a = answerOf(text, got.business);
    if (a) return a;
  }
  const lead = got.composed.questions[0];
  return lead && lead.from === "here" && !lead.why.startsWith("The ") ? { says: lead.why, more: [] } : null;
};

const Word = ({ children }: { children: ReactNode }) => <span className="font-medium text-foreground">{children}</span>;

function Panel({ text, got, saying, local, businesses, context, onContext, onCompose, onHand, busy, inWorkspace, agent, guessed }: { guessed: boolean; agent: string; text: string; got: Understood | null; saying: ReturnType<typeof sayingOf>; local: string[]; businesses: { space: string; name: string }[]; context: string | null; onContext: (s: string) => void; onCompose: () => void; onHand: () => void; busy: boolean; inWorkspace: boolean }) {
  const [picking, setPicking] = useState(false);
  if (!got) return <p className="px-4 py-3 text-sm text-muted-foreground">Reading your record</p>;
  const c = got.composed;
  // An order to an agent is about where you are unless a business is named.
  const own = saying === "agent" && context && c.spaces.length > 1;
  const space = own ? context : (c.step?.space ?? c.spaces[0]?.space ?? context);
  const name = c.spaces.length > 1 && !own ? "Every business" : (businesses.find((b) => b.space === space)?.name ?? c.spaces[0]?.name);
  const answer = saying === "question" || got?.composed.refuses ? answerFor(text, got) : null;
  const surfaces = c.surfaces.filter((s) => s.id !== "open");
  const open = c.questions.filter((q) => q.from !== "here");
  const missing = c.possible.missing.filter((m) => !/^A count/.test(m.what))[0] ?? c.possible.missing[0];
  const key = "rounded-item bg-muted px-1.5 py-0.5 font-sans text-xs text-muted-foreground";
  return (
    <div className="max-h-[50vh] space-y-2 overflow-y-auto px-4 py-3 text-sm" onMouseDown={(e) => e.preventDefault()}>
      {local.length > 0 && (
        <p className="flex items-baseline gap-2"><kbd className={key}>Enter</kbd><Word>{local[0]}</Word><span className="text-muted-foreground">on this screen</span></p>
      )}
      {answer && local.length === 0 && (
        <div>
          <p className="text-base leading-snug text-foreground">{answer.says}</p>
          {answer.more.map((m) => <p key={m} className="text-muted-foreground">{m}</p>)}
        </div>
      )}
      {/* What was understood, each part its own word. */}
      {local.length === 0 && !c.refuses && <p className="flex flex-wrap items-baseline gap-x-1.5 text-muted-foreground">
        <button type="button" onClick={() => setPicking((p) => !p)} className="font-medium text-foreground underline decoration-dotted underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60">{name ?? "No business"}</button>
        {c.step && c.spaces.length < 2 && <span>at <Word>{c.step.label}</Word></span>}
        {c.aim && <span>toward <Word>{c.aim}</Word></span>}
        {c.spaces[0]?.why && !/you named|you're in/.test(c.spaces[0].why) && c.spaces.length < 2 && <span>(you didn't name one)</span>}
      </p>}
      {picking && (
        <div className="flex flex-wrap gap-1">
          {businesses.map((b) => (
            <button key={b.space} type="button" onClick={() => { onContext(b.space); setPicking(false); }} className={cn("rounded-item px-3 py-1 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60", b.space === space ? "bg-muted text-foreground" : "text-muted-foreground")}>{b.name}</button>
          ))}
        </div>
      )}
      {c.unread.length > 0 && local.length === 0 && saying === "intent" && <p className="text-muted-foreground">Didn't read “{c.unread.join(", ")}”.</p>}
      {local.length === 0 && !c.refuses && (
        <div className="space-y-1.5">
          {guessed && (
            <div role="group" aria-label="Which business is this for, if an agent takes it?" className="flex flex-wrap items-center gap-1 text-muted-foreground">
              <span className="pr-1">For an agent, pick the business:</span>
              {businesses.map((b) => (
                <button key={b.space} type="button" onClick={() => onContext(b.space)} className="rounded-item px-3 py-1 text-foreground ring-1 ring-border outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2.5">{b.name}</button>
              ))}
            </div>
          )}
          {guessed && saying === "agent" ? null : saying === "agent" ? (
            <p className="flex items-baseline gap-2"><kbd className={key}>Enter</kbd><span>Starts an agent on it{inWorkspace ? ", working in this workspace" : ""}. {agent}</span></p>
          ) : answer ? (
            <button type="button" disabled={busy} onClick={onCompose} className="font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60">Work on this</button>
          ) : (
            <p className="flex items-baseline gap-2">
              <kbd className={key}>Enter</kbd>
              <span className="min-w-0">
                {surfaces.length ? <>Puts together <Word>{surfaces.slice(0, 3).map((s) => lower(s.name)).join(", ")}</Word>{surfaces.length > 3 ? ` and ${surfaces.length - 3} more` : ""}.</> : "Nothing on record answers this yet."}
                {open.length > 0 && <span className="text-muted-foreground"> {open.length} of its questions need more than what's here.</span>}
              </span>
            </p>
          )}
          {!guessed && saying !== "agent" && (
            <button type="button" disabled={busy} onClick={onHand} className="flex items-baseline gap-2 text-left text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2">
              <kbd className={key}>⌘ Enter</kbd>
              <span>Hand it to an agent{agent ? `. ${agent}` : ""}</span>
            </button>
          )}
        </div>
      )}
      {missing && local.length === 0 && !c.refuses && <p className="text-muted-foreground">Not possible yet: {lower(missing.opens)}. It needs {lower(missing.what)}.</p>}
    </div>
  );
}
// A name mid-sentence: a lower-case start, unless it's a name of its own.
const lower = (s: string) => (/^[A-Z][a-z]* /.test(s) || /^[A-Z][a-z]+$/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
