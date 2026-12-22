// The bet as one sentence with blanks you fill in place. Each blank saves as you
// type; every save starts from the latest bet and waits for the one before, so a
// quick run of edits lands in order and none is lost. A date Tract can't read shows
// an inline error and leaves the other blanks alone. Half a sentence is a draft: it's
// kept in this browser and becomes the bet once who, the verb and what are all there.

import { useEffect, useRef, useState } from "react";
import type { Bet } from "@core/types.ts";
import { daysLeft, readDate } from "@core/dates.ts";
import { betSays, passStored, readBet } from "@core/betsentence.ts";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { dateOf, upperFirst } from "./plain";

const EMPTY: Bet = { stage: "testing", says: "", test: null, primary: "", log: [] };

// Half a sentence, kept per product in this browser until it's the bet.
type Draft = { who: string; verb: string; what: string };
const draftKey = (product: string) => `tract:bet-draft:${product}`;
const readDraft = (product: string): Draft | null => {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey(product)) ?? "null") as Partial<Draft> | null;
    return d && typeof d.who === "string" && typeof d.verb === "string" && typeof d.what === "string" ? { who: d.who, verb: d.verb, what: d.what } : null;
  } catch {
    return null;
  }
};
const writeDraft = (product: string, d: Draft | null) => {
  try {
    if (d && (d.who.trim() || d.what.trim())) localStorage.setItem(draftKey(product), JSON.stringify(d));
    else localStorage.removeItem(draftKey(product));
  } catch {
    // A browser that keeps nothing: the draft lives as long as the page.
  }
};

type Status = { s: "idle" } | { s: "saving" } | { s: "saved" } | { s: "draft"; missing: string } | { s: "error"; message: string };

export function BetSentence({ product, bet, onSaved }: { product: string; bet: Bet | null; onSaved: () => void }) {
  const [now] = useState(() => Date.now());
  // The bet read into its blanks: who, the verb (pay, install, star…), what, the stop rule. A bet
  // written as one line that doesn't read that way keeps one blank for what has to be true.
  const [read] = useState(() => readBet(bet));
  // The blanks are uncontrolled: they start from the saved bet (or the draft) and keep what you type.
  const [initial] = useState(() => {
    const draft = bet?.says.trim() ? null : readDraft(product);
    return { who: draft?.who ?? read?.who ?? "", verb: draft?.verb || read?.verb || "pay", what: draft?.what ?? read?.what ?? "", pass: read ? read.pass : (bet?.test?.pass ?? ""), says: bet?.says ?? "" };
  });
  const [verb, setVerb] = useState(initial.verb);
  const [by, setBy] = useState(bet?.test?.by ?? "");
  const [dateError, setDateError] = useState(false);
  const [status, setStatus] = useState<Status>(() => (initial.who || initial.what) && !bet?.says.trim() ? { s: "draft", missing: !initial.who ? "who" : "what" } : { s: "idle" });

  const latest = useRef<Bet>(bet ?? EMPTY);
  const parts = useRef<Draft>({ who: initial.who, verb: initial.verb, what: initial.what });
  const passText = useRef(initial.pass);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const waiting = useRef(0);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    const t = timers.current;
    return () => Object.values(t).forEach(clearTimeout);
  }, []);

  const save = (change: (b: Bet) => Bet) => {
    const next = change(latest.current);
    if (JSON.stringify(next) === JSON.stringify(latest.current)) return;
    latest.current = next;
    waiting.current += 1;
    setStatus({ s: "saving" });
    queue.current = queue.current.then(() =>
      api.setBet(product, { ...next, count: undefined }).then(
        () => {
          waiting.current -= 1;
          if (waiting.current === 0) {
            setStatus({ s: "saved" });
            onSaved();
          }
        },
        (e: Error) => {
          waiting.current -= 1;
          setStatus({ s: "error", message: e.message });
        },
      ),
    );
  };

  // An emptied blank is someone thinking, not a new answer: the bet keeps what it said until it's filled.
  const emptied = (text: string, missing: string): boolean => {
    if (text.trim()) return false;
    setStatus({ s: "draft", missing });
    return true;
  };
  const savePass = (text: string) => {
    if (emptied(text, "how many")) return;
    passText.current = text;
    save((b) => ({ ...b, test: { by: b.test?.by ?? "", pass: read ? passStored(text, parts.current.verb) : text.trim() } }));
  };
  const saveSays = (part: keyof Draft, text: string) => {
    parts.current = { ...parts.current, [part]: text };
    const { who, verb: v, what } = parts.current;
    const says = betSays(who, v, what);
    if (says === null) {
      // Half a sentence stays a draft here; the bet keeps what it said.
      writeDraft(product, parts.current);
      const missing = [!who.trim() && "who", !v.trim() && "what they'd do", !what.trim() && "what"].filter(Boolean).join(" and ");
      setStatus({ s: "draft", missing });
      return;
    }
    writeDraft(product, null);
    save((b) => ({ ...b, says }));
    // The stop rule counts in the verb's own words: "3 paying", "50 installs".
    if (part === "verb" && passText.current.trim()) savePass(passText.current);
  };
  const saveWhole = (text: string) => {
    if (!emptied(text, "what has to be true")) save((b) => ({ ...b, says: upperFirst(text.trim()) }));
  };
  const saveDate = (text: string) => {
    if (emptied(text, "the date")) return;
    const iso = readDate(text);
    if (iso === null) return setDateError(true);
    setDateError(false);
    setBy(iso);
    save((b) => ({ ...b, test: { by: iso, pass: b.test?.pass ?? "" } }));
  };

  // Typing saves after a short pause; leaving the blank saves at once.
  const typed = (key: string, run: () => void, wait = 500) => {
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(run, wait);
  };
  const left = (key: string, run: () => void) => {
    clearTimeout(timers.current[key]);
    run();
  };

  // One checkpoint on the way, written here; a file can hold more, and they're kept.
  const firstCheck = bet?.checkpoints?.[0];
  const [checkBy, setCheckBy] = useState(firstCheck?.by ?? "");
  const [checkN] = useState(firstCheck ? String(firstCheck.atLeast) : "");
  const [checkError, setCheckError] = useState<string | null>(null);
  const check = useRef({ by: firstCheck?.by ?? "", n: firstCheck ? String(firstCheck.atLeast) : "" });
  const saveCheck = (part: "by" | "n", text: string) => {
    let value = text.trim();
    if (part === "by" && value) {
      const iso = readDate(value);
      if (iso === null) return setCheckError("Couldn't read that date. Try “Jan 15”.");
      value = iso;
      setCheckBy(iso);
    }
    if (part === "n" && value && !/^\d+$/.test(value)) return setCheckError("Write the checkpoint as a whole number, like 3.");
    setCheckError(null);
    check.current = { ...check.current, [part]: value };
    const { by: cb, n: cn } = check.current;
    // Half-written: wait for the other blank. Both empty: no checkpoint.
    if (Boolean(cb) !== Boolean(cn)) return;
    save((b) => ({ ...b, checkpoints: [...(cb && cn ? [{ by: cb, atLeast: Number(cn) }] : []), ...(b.checkpoints ?? []).slice(1)] }));
  };

  const days = daysLeft(by, now);
  // The stop rule ends on the verb you chose: "if fewer than 50 install, I stop".
  const verbShown = verb.trim().replace(/^will\s+/i, "") || "pay";

  return (
    <div className="space-y-2">
      {!read && (
        <p className="text-lede font-medium tracking-tight text-muted-foreground">
          I'm betting <Blank initial={initial.says} label="What has to be true" hint="what has to be true" onType={(v) => typed("says", () => saveWhole(v))} onDone={(v) => left("says", () => saveWhole(v))} />. I'll decide by{" "}
          <Blank key={by} initial={by ? dateOf(by, true) : ""} label="Decision date" invalid={dateError} onType={() => setDateError(false)} onDone={saveDate} />
          {days !== null && <span className="tabular-nums"> ({days >= 0 ? `${days} ${days === 1 ? "day" : "days"} left` : `${-days} days ago`})</span>}: if there are fewer than{" "}
          <Blank initial={initial.pass} label="The number that decides it" hint="how many of what" onType={(v) => typed("pass", () => savePass(v))} onDone={(v) => left("pass", () => savePass(v))} />, I stop.
        </p>
      )}
      {read && (
        <p className="text-lede font-medium tracking-tight text-muted-foreground">
          I'm betting <Blank initial={initial.who} label="Who" hint="who" onType={(v) => typed("who", () => saveSays("who", v))} onDone={(v) => left("who", () => saveSays("who", v))} /> will{" "}
          <Blank
            initial={initial.verb}
            label="What they'll do"
            hint="pay"
            onType={(v) => {
              setVerb(v);
              typed("verb", () => saveSays("verb", v));
            }}
            onDone={(v) => left("verb", () => saveSays("verb", v))}
          />{" "}
          <Blank initial={initial.what} label="What" hint="what" onType={(v) => typed("what", () => saveSays("what", v))} onDone={(v) => left("what", () => saveSays("what", v))} />. I'll decide by{" "}
          <Blank key={by} initial={by ? dateOf(by, true) : ""} label="Decision date" invalid={dateError} onType={() => setDateError(false)} onDone={saveDate} />
          {days !== null && <span className="tabular-nums"> ({days >= 0 ? `${days} ${days === 1 ? "day" : "days"} left` : `${-days} days ago`})</span>}: if fewer than{" "}
          <Blank initial={initial.pass} label="How many" hint="how many" onType={(v) => typed("pass", () => savePass(v))} onDone={(v) => left("pass", () => savePass(v))} /> {verbShown}, I stop.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        “{read ? "How many" : "How many of what"}” is the number that gets scored. On the way, if fewer than <Blank initial={checkN} label="Checkpoint count" hint="how many" invalid={Boolean(checkError) && !/date/.test(checkError ?? "")} onType={(v) => typed("check-n", () => saveCheck("n", v), 800)} onDone={(v) => left("check-n", () => saveCheck("n", v))} /> by{" "}
        <Blank key={checkBy} initial={checkBy ? dateOf(checkBy, true) : ""} label="Checkpoint date" hint="when" invalid={/date/.test(checkError ?? "")} onType={() => setCheckError(null)} onDone={(v) => saveCheck("by", v)} />, I stop early. <span className="text-xs">(optional)</span>
      </p>
      <div className="text-xs empty:hidden" aria-live="polite">
        {checkError ? (
          <p role="alert" className="text-destructive">
            {checkError}
          </p>
        ) : dateError ? (
          <p role="alert" className="text-destructive">
            Couldn't read that date. Try “Jan 5, 2027”.
          </p>
        ) : status.s === "error" ? (
          <p role="alert" className="text-destructive">
            Couldn't save the bet: {status.message}
          </p>
        ) : status.s === "draft" ? (
          <p className="text-muted-foreground">{`${bet?.says ? "The bet keeps what it said" : "Draft kept here"}. Fill in ${status.missing} to save.`}</p>
        ) : status.s === "saving" ? (
          <p className="text-muted-foreground">Saving…</p>
        ) : status.s === "saved" ? (
          <p className="text-muted-foreground">Saved</p>
        ) : null}
      </div>
    </div>
  );
}

// A blank inside the sentence: it wraps with the text, Enter or leaving it saves.
function Blank({ initial, label, hint, invalid, onType, onDone }: { initial: string; label: string; hint?: string; invalid?: boolean; onType: (v: string) => void; onDone: (v: string) => void }) {
  const [empty, setEmpty] = useState(!initial);
  const read = (el: HTMLElement) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
  return (
    <span
      role="textbox"
      aria-label={label}
      data-placeholder={hint ?? label.toLowerCase()}
      aria-invalid={invalid || undefined}
      tabIndex={0}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      onInput={(e) => {
        const v = read(e.currentTarget);
        setEmpty(!v);
        onType(v);
      }}
      onBlur={(e) => onDone(read(e.currentTarget))}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      className={cn(
        // One mark for focus, not three: the line under the blank goes solid and dark, on a faint tint.
        "rounded-[6px] px-0.5 text-foreground underline decoration-border decoration-2 underline-offset-4 transition-colors duration-150 outline-none hover:bg-muted/60 hover:decoration-muted-foreground focus:bg-muted/70 focus:decoration-foreground",
        "blank",
        empty && "inline-block min-w-16 align-bottom",
        invalid && "decoration-destructive",
      )}
    >
      {initial}
    </span>
  );
}
