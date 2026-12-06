// The bet as one sentence with blanks you fill in place. Each blank saves as you
// type; every save starts from the latest bet and waits for the one before, so a
// quick run of edits lands in order and none is lost. A date Tract can't read shows
// an inline error and leaves the other blanks alone.

import { useEffect, useRef, useState } from "react";
import type { Bet } from "@core/types.ts";
import { daysLeft, readDate } from "@core/dates.ts";
import { moneyBet } from "@core/binding.ts";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { dateOf, lowerFirst, upperFirst } from "./plain";

const EMPTY: Bet = { stage: "testing", says: "", test: null, primary: "", log: [] };

// "Agencies pay $39/mo to …" reads as who = "agencies", what = "$39/mo to …".
const split = (says: string): { who: string; what: string } => {
  const m = /^(.+?)\s+(?:will\s+)?pay\s+(.+)$/i.exec(says.trim());
  return m ? { who: lowerFirst(m[1] ?? ""), what: m[2] ?? "" } : { who: lowerFirst(says.trim()), what: "" };
};
const join = (who: string, what: string): string => (who && what ? `${upperFirst(who)} pay ${what}` : upperFirst(who || what));

// "3 paying agencies" reads as "3 agencies" in "if fewer than 3 agencies pay"; it's stored back with "paying".
const passShown = (pass: string): string => pass.replace(/\s*\bpaying\b\s*/i, " ").trim();
const passStored = (text: string): string => {
  const m = /^(\d+)\s*(.*)$/.exec(text.trim());
  if (!m) return text.trim();
  return m[2] ? `${m[1]} paying ${m[2].replace(/^paying\s+/i, "")}` : `${m[1]} paying`;
};

type Status = { s: "idle" } | { s: "saving" } | { s: "saved" } | { s: "error"; message: string };

export function BetSentence({ product, bet, onSaved }: { product: string; bet: Bet | null; onSaved: () => void }) {
  const [now] = useState(() => Date.now());
  // A bet whose number isn't money (weekly visitors, bookings, donors) never reads "pay": it's one
  // blank for what has to be true, and the stop rule in its own words.
  const [money] = useState(() => moneyBet(bet));
  // The blanks are uncontrolled: they start from the saved bet and keep what you type.
  const [initial] = useState(() => ({ ...split(bet?.says ?? ""), pass: money ? passShown(bet?.test?.pass ?? "") : (bet?.test?.pass ?? ""), says: bet?.says ?? "" }));
  const [by, setBy] = useState(bet?.test?.by ?? "");
  const [dateError, setDateError] = useState(false);
  const [status, setStatus] = useState<Status>({ s: "idle" });

  const latest = useRef<Bet>(bet ?? EMPTY);
  const parts = useRef(split(bet?.says ?? ""));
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

  const saveSays = (part: "who" | "what", text: string) => {
    parts.current = { ...parts.current, [part]: text };
    const says = join(parts.current.who, parts.current.what);
    save((b) => ({ ...b, says }));
  };
  const savePass = (text: string) => save((b) => ({ ...b, test: { by: b.test?.by ?? "", pass: money ? passStored(text) : text.trim() } }));
  const saveWhole = (text: string) => save((b) => ({ ...b, says: upperFirst(text.trim()) }));
  const saveDate = (text: string) => {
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

  return (
    <div className="space-y-2">
      {!money && (
        <p className="text-lede font-medium tracking-tight text-muted-foreground">
          I'm betting <Blank initial={initial.says} label="What has to be true" hint="what has to be true" onType={(v) => typed("says", () => saveWhole(v))} onDone={(v) => left("says", () => saveWhole(v))} />. I'll decide by{" "}
          <Blank key={by} initial={by ? dateOf(by, true) : ""} label="Decision date" invalid={dateError} onType={() => setDateError(false)} onDone={saveDate} />
          {days !== null && <span className="tabular-nums"> ({days >= 0 ? `${days} ${days === 1 ? "day" : "days"} left` : `${-days} days ago`})</span>}: if there are fewer than{" "}
          <Blank initial={initial.pass} label="The number that decides it" hint="how many of what" onType={(v) => typed("pass", () => savePass(v))} onDone={(v) => left("pass", () => savePass(v))} />, I stop.
        </p>
      )}
      {money && (
      <p className="text-lede font-medium tracking-tight text-muted-foreground">
        I'm betting <Blank initial={initial.who} label="Who will pay" hint="who" onType={(v) => typed("who", () => saveSays("who", v))} onDone={(v) => left("who", () => saveSays("who", v))} /> will pay{" "}
        <Blank initial={initial.what} label="What they pay for" hint="what" onType={(v) => typed("what", () => saveSays("what", v))} onDone={(v) => left("what", () => saveSays("what", v))} />. I'll decide by{" "}
        <Blank key={by} initial={by ? dateOf(by, true) : ""} label="Decision date" invalid={dateError} onType={() => setDateError(false)} onDone={saveDate} />
        {days !== null && <span className="tabular-nums"> ({days >= 0 ? `${days} ${days === 1 ? "day" : "days"} left` : `${-days} days ago`})</span>}: if fewer than{" "}
        <Blank initial={initial.pass} label="How many must pay" hint="how many" onType={(v) => typed("pass", () => savePass(v))} onDone={(v) => left("pass", () => savePass(v))} /> pay, I stop.
      </p>
      )}
      <p className="text-sm text-muted-foreground">
        On the way, if fewer than <Blank initial={checkN} label="Checkpoint count" hint="how many" invalid={Boolean(checkError) && !/date/.test(checkError ?? "")} onType={(v) => typed("check-n", () => saveCheck("n", v), 800)} onDone={(v) => left("check-n", () => saveCheck("n", v))} /> by{" "}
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
        "rounded-item text-foreground underline decoration-border decoration-2 underline-offset-4 transition-colors duration-150 outline-none hover:bg-muted/60 focus:bg-muted focus:decoration-foreground focus:ring-2 focus:ring-ring/60",
        "blank",
        empty && "inline-block min-w-16 align-bottom",
        invalid && "decoration-destructive",
      )}
    >
      {initial}
    </span>
  );
}
