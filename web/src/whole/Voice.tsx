// Where the product speaks and is spoken to: one panel, not three. Its name and the agents on it, the one
// thing it needs you for, and the line to answer it or say something else. What you type is answered where
// it was speaking, so nothing opens over the picture. An agent that speaks for the whole product goes here:
// its switch and limit in `crew`'s row, its latest words in `lead`, and the line already talks to it.
//
// While you type, the parts it touches light up; Enter hands a change to an agent in the one way Cofork already does, on a copy, and a question
// is answered from the picture, or from the business, or not at all, and then it says so.

import { ArrowUp, X } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { addressOf } from "@protocol/client.ts";
import type { Piece } from "@core/picture.ts";
import type { Touches } from "@core/touches.ts";
import { readAsk } from "@core/view.ts";
import { Button } from "@/components/ui/button";
import { useKeys } from "@/hooks/useKeys";
import { askInput, FOCUS, note } from "@/lab/shell/ctx";
import { useOnceAt } from "@/lab/shell/data";
import { beginOf } from "@/lab/input/starting.ts";
import { modalOpen } from "@/lib/focus";
import { askFor, askId, type Ask } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { hashOf } from "@/now/where";
import { answerHere, isQuestion, type OnPicture } from "./asked";
import { usd, type CaptainHere } from "./captain";

export interface VoiceHandle {
  say: (words: string) => void;
}
interface VoiceProps {
  space: string;
  text: string;
  onText: (t: string) => void;
  touches: Touches | null;
  // What's on the picture, to answer from.
  here: OnPicture;
  // The row at the top: whose voice this is, and who's working for it.
  crew?: ReactNode;
  // What it needs you for.
  lead?: ReactNode;
  // The one agent that holds the whole product. While it's on, what's typed is said to it.
  captain?: CaptainHere;
  // One part is open, so words that name none are about it.
  part: Piece | null;
  ref?: Ref<VoiceHandle>;
}
const list = (xs: readonly string[]): string => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1) ?? ""}`);
const TO_CAPTAIN = /^(hey |ask |tell )?(the )?captain[,:]?\s+(to )?/i;
const TO_AGENT = /^(have|ask|get|tell) (an? |the )?(agent|claude|codex)( code)? (to )?/i;

export function Voice({ space, text, onText, touches, here, part, crew, lead, captain, ref }: VoiceProps) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<{ about: string; says: string; agent: boolean } | null>(null);
  const can = useOnceAt(space).seen?.thing?.can;
  const t = text.trim();
  const begin = beginOf(t);
  const question = !begin && isQuestion(t);
  // Words that only ask for finding out change nothing, so they aren't made as a change to the code.
  const looks = /^(find out|look into|research|check|work out|figure out|explain|tell me)\b/i.test(t.replace(TO_AGENT, "")) && !/\b(fix|change|add|remove|rewrite)\b/i.test(t);
  const act = can?.find((c) => c.act === (looks || told?.agent ? "work" : "code")) ?? null;
  const focus = (words?: string) => {
    if (words !== undefined) onText(words);
    window.setTimeout(() => (box.current?.focus(), box.current?.setSelectionRange(box.current.value.length, box.current.value.length)), 0);
  };
  useImperativeHandle(ref, () => ({ say: (words) => focus(words) }));
  useKeys((e) => {
    if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.defaultPrevented && !modalOpen() && !(e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable]"))) {
      e.preventDefault();
      box.current?.focus();
      box.current?.select();
    }
  });
  useEffect(() => {
    const on = (e: Event) => {
      const words = (e as CustomEvent<string>).detail;
      // Starting another business has its own line, on the page of all of them.
      if (beginOf(words) || /^new business/i.test(words)) return;
      e.preventDefault();
      onText(words);
      box.current?.focus();
    };
    window.addEventListener(FOCUS, on);
    return () => window.removeEventListener(FOCUS, on);
  }, [onText]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(120, el.scrollHeight)}px`;
  }, [text]);
  // Sent again because nobody heard back, it's the same ask.
  const sent = useRef<{ key: string; ask: Ask } | null>(null);
  const on = touches?.on.length ? touches.on : part ? [part] : [];
  const led = captain?.data?.is !== undefined && !["off", "paused"].includes(captain.data.is);
  const tellIt = async () => {
    const words = t.replace(TO_CAPTAIN, "");
    setBusy(true);
    const o = await captain?.say(on.length ? `${words} (On the picture this touches ${on.map((p) => `${p.name}, part ${p.key}`).join("; ")}.)` : words);
    if (o && !o.bad) {
      note("The captain is reading that.");
      onText("");
      setTold(null);
      box.current?.blur();
    } else note(o?.says ?? "It couldn’t be told.", true);
    setBusy(false);
  };
  const hand = async (asWork = looks) => {
    const c = can?.find((k) => k.act === (asWork ? "work" : "code"));
    if (!c) return note(can ? "Cofork can’t hand that to an agent here." : "Still reading what an agent can do here. Press it again in a moment.", true);
    const words = t.replace(TO_AGENT, "");
    const where = on.length ? `On the picture of the product this touches ${on.map((p) => `${p.name}${p.code[0] ? ` (${p.code.slice(0, 2).join(", ")})` : ""}`).join("; ")}.` : "";
    const a: Omit<Ask, "id"> = { space, can: c, on: space, input: asWork ? { ask: [words, where].filter(Boolean).join("\n\n") } : { title: words.replace(/\s+/g, " ").slice(0, 120), change: [words, where].filter(Boolean).join("\n\n") } };
    const key = JSON.stringify([a.can.act, a.input]);
    if (sent.current?.key !== key) sent.current = { key, ask: { ...a, id: askId() } };
    setBusy(true);
    try {
      const r = await askFor({ ...sent.current.ask, can: c });
      sent.current = null;
      if (r.was === "done") {
        note(r.says.replace(/,? as change \d+/, "").replace(/: [^\s:/]+\/work\/\d+/, "").replace(/ as [^\s:/]+\/work\/\d+/, ""));
        onText("");
        setTold(null);
        box.current?.blur();
      } else if (r.was === "waiting") {
        onText("");
        window.location.hash = hashOf(r.at);
      } else note(r.was === "changed" ? "What this does has changed since it was on screen, so nothing was sent. Read it and send it again." : r.was === "stale" ? `${r.says} ${r.now.says}` : r.says, true);
    } catch (e) {
      note(`${(e as Error).message} It may not have been sent. Your words are still here.`, true);
    }
    setBusy(false);
  };
  const enter = () => {
    if (!t || busy) return;
    if (begin) return askInput(text);
    // A question the screen can answer by itself costs nothing to ask.
    if (led) return ((says) => (says ? setTold({ about: t, says, agent: false }) : void tellIt()))(question && told?.about !== t && !TO_CAPTAIN.test(t) ? answerHere(t, here) : null);
    if (!question) return void hand(looks || told?.about === t);
    if (told?.about === t && told.agent) return void hand(true);
    const says = answerHere(t, here);
    if (says) return setTold({ about: t, says, agent: false });
    // The business has its own answers, about money, people and what's being tried.
    if (readAsk(t).lens !== "whole") {
      onText("");
      return void (window.location.hash = hashOf(addressOf(space, "view", t)));
    }
    setTold({ about: t, says: "Cofork can’t answer that from what it can read. An agent can look into it.", agent: true });
  };
  const answer = told?.about === t ? told : null;
  const show = t.length > 2;
  return (
    <div className="relative z-bar flex shrink-0 justify-center px-3 pt-1.5 pb-3 md:pb-4" data-dock="">
      <div className="relative w-full max-w-3xl rounded-panel bg-background shadow-float has-[textarea:focus]:ring-1 has-[textarea:focus]:ring-foreground">
        {crew}
        {!show && lead}
        {show && (
          <div role="status" className="wp-strip flex flex-wrap items-center gap-x-4 gap-y-2 py-2 pr-2 pl-3.5 text-sm">
            <div className="min-w-0 flex-1 basis-60 leading-snug">
              {begin ? <p>Starts another business. Nothing here changes.</p> : answer ? <p className="text-base leading-snug">{answer.says}</p> : led ? <><p>{on.length ? <>Touches <b className="font-medium">{list(on.map((p) => p.name))}</b>.</> : "The captain reads this now."}</p><p className="text-xs text-muted-foreground">It answers, or puts an agent on it, inside your {captain?.data ? usd(captain.data.aDay) : ""} a day.</p></> : question ? <p className="text-muted-foreground">Answers it from what Cofork can read. Nothing changes.</p> : (
                <>
                  <p>{looks ? <>Looks into {on.length ? <b className="font-medium">{list(on.map((p) => p.name))}</b> : "it"}. Nothing changes.</> : on.length ? <>Touches <b className="font-medium">{list(on.map((p) => p.name))}</b>.{touches && touches.may.length > 0 && <span className="text-muted-foreground"> May be affected: {touches.may.length > 4 ? `${touches.may.slice(0, 3).map((p) => p.name).join(", ")} and ${touches.may.length - 3} more` : list(touches.may.map((p) => p.name))}.</span>}</> : "Cofork can’t tell which part that touches. The agent looks for it."}</p>
                  {act && <p className="text-xs text-muted-foreground">{act.then}</p>}
                </>
              )}
            </div>
            {(!answer || answer.agent) && <Button aria-disabled={busy} className="aria-disabled:opacity-50 pointer-coarse:min-h-11" onClick={enter}>{begin ? "Start it" : led ? (busy ? "Telling it" : "Tell the captain") : question && !answer ? "Ask" : busy ? "Handing it over" : "Give it to an agent"}<kbd className="font-sans text-xs text-primary-foreground/60 pointer-coarse:hidden">↵</kbd></Button>}
            {answer && !answer.agent && <Button variant="ghost" size="icon" aria-label="Done" onClick={() => (onText(""), setTold(null))}><X /></Button>}
          </div>
        )}
        <form onSubmit={(e) => (e.preventDefault(), enter())} className={cn("flex items-end gap-2 py-1 pr-1.5 pl-3.5", (show || crew || lead) && "border-t border-border")}>
          <textarea
            ref={box}
            rows={1}
            value={text}
            aria-label={part ? `Say what should change on ${part.name}, or ask about it` : "Say what should change, or ask about it"}
            placeholder={led ? "Tell the captain anything, or ask" : part ? `What should change on ${part.name}?` : "Say what should change, or ask"}
            onChange={(e) => onText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                enter();
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                if (text) {
                  onText("");
                  setTold(null);
                } else box.current?.blur();
              }
            }}
            className="min-h-9 min-w-0 flex-1 resize-none bg-transparent py-2 text-base leading-5 outline-none placeholder:text-muted-foreground"
          />
          {t ? <button type="submit" aria-label={question ? "Ask" : "Go"} className="grid size-9 shrink-0 place-items-center rounded-item bg-muted outline-none hover:bg-border focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:size-11"><ArrowUp aria-hidden="true" className="size-4" /></button> : <kbd className="mr-2 mb-2 font-sans text-xs text-muted-foreground pointer-coarse:hidden">/</kbd>}
        </form>
      </div>
    </div>
  );
}
