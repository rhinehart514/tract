// The bet as one sentence with blanks you fill in place, saved as one bet once it's
// whole. Saves wait for the one before, so a quick run of edits lands in order. A
// date Tract can't read shows an inline error and nothing is saved.

import { useRef, useState } from "react";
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
const joinSays = (who: string, what: string): string => (who && what ? `${upperFirst(who)} pay ${what}` : upperFirst(who || what));

// "3 paying agencies" reads as "3 agencies" in "if fewer than 3 agencies pay"; it's stored back with "paying".
const passShown = (pass: string): string => pass.replace(/\s*\bpaying\b\s*/i, " ").trim();
const passStored = (text: string): string => {
  const m = /^(\d+)\s*(.*)$/.exec(text.trim());
  if (!m) return text.trim();
  return m[2] ? `${m[1]} paying ${m[2].replace(/^paying\s+/i, "")}` : `${m[1]} paying`;
};

type Status = { s: "idle" } | { s: "saving" } | { s: "saved" } | { s: "error"; message: string };

// The sentence is one draft. Typing saves nothing; Tab and Enter move between blanks. It saves when
// it's whole (every blank filled, as you move on), on Enter in the last blank, or when you leave the
// sentence altogether. Half a bet never lands on its own: the first blank can't save without the rest.
// onSaved(done): done once the saved bet has its words, its date and its stop number.
export function BetSentence({ product, bet, onSaved }: { product: string; bet: Bet | null; onSaved: (done: boolean) => void }) {
  const [now] = useState(() => Date.now());
  // A bet whose number isn't money (weekly visitors, bookings, donors) never reads "pay": it's one
  // blank for what has to be true, and the stop rule in its own words.
  const [money] = useState(() => moneyBet(bet));
  // The blanks are uncontrolled: they start from the saved bet and keep what you type.
  const firstCheck = bet?.checkpoints?.[0];
  const [initial] = useState(() => ({
    ...split(bet?.says ?? ""),
    pass: money ? passShown(bet?.test?.pass ?? "") : (bet?.test?.pass ?? ""),
    says: bet?.says ?? "",
    by: bet?.test?.by ? dateOf(bet.test.by, true) : "",
    checkN: firstCheck ? String(firstCheck.atLeast) : "",
    checkBy: firstCheck?.by ? dateOf(firstCheck.by, true) : "",
  }));
  const draft = useRef<Record<string, string>>({ who: initial.who, what: initial.what, says: initial.says, by: initial.by, pass: initial.pass, checkN: initial.checkN, checkBy: initial.checkBy });
  const [by, setBy] = useState(bet?.test?.by ?? "");
  const [dateError, setDateError] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>({ s: "idle" });
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef<Bet>(bet ?? EMPTY);
  const queue = useRef<Promise<void>>(Promise.resolve());

  // The main sentence's blanks in order; the checkpoint's two come after and are optional.
  const order = money ? ["who", "what", "by", "pass"] : ["says", "by", "pass"];
  const whole = () => order.every((k) => (draft.current[k] ?? "").trim() !== "") && readDate(draft.current.by ?? "") !== null;

  // The draft as a bet, or a reason it can't be one yet (a date Tract can't read).
  const build = (): Bet | string => {
    const d = draft.current;
    const b = latest.current;
    const byText = (d.by ?? "").trim();
    const iso = byText ? readDate(byText) : "";
    if (iso === null) return "date";
    const says = money ? joinSays(d.who ?? "", d.what ?? "") : upperFirst((d.says ?? "").trim());
    const passText = (d.pass ?? "").trim();
    const pass = money ? (passText ? passStored(passText) : "") : passText;
    const cn = (d.checkN ?? "").trim();
    const cbText = (d.checkBy ?? "").trim();
    if (cn && !/^\d+$/.test(cn)) return "check-n";
    const cb = cbText ? readDate(cbText) : "";
    if (cb === null) return "check-date";
    // Half a checkpoint waits for its other blank; it's dropped, not saved, if left that way.
    const checkpoints = [...(cb && cn ? [{ by: cb, atLeast: Number(cn) }] : []), ...(b.checkpoints ?? []).slice(1)];
    return { ...b, says, test: iso || pass ? { by: iso, pass } : null, ...(checkpoints.length || b.checkpoints ? { checkpoints } : {}) };
  };

  const commit = () => {
    const next = build();
    if (typeof next === "string") {
      if (next === "date") setDateError(true);
      if (next === "check-n") setCheckError("Write the checkpoint as a whole number, like 3.");
      if (next === "check-date") setCheckError("Couldn't read that date. Try “Jan 15”.");
      return;
    }
    setDateError(false);
    setCheckError(null);
    if (next.test?.by) setBy(next.test.by);
    if (JSON.stringify(next) === JSON.stringify(latest.current)) return;
    // Nothing written at all: there's nothing to save.
    if (!next.says && !next.test?.pass && !next.test?.by && !bet) return;
    latest.current = next;
    const done = Boolean(next.says && next.test?.by && next.test.pass);
    setStatus({ s: "saving" });
    queue.current = queue.current.then(() =>
      api.setBet(product, { ...next, count: undefined }).then(
        () => {
          setStatus({ s: "saved" });
          onSaved(done);
        },
        (e: Error) => setStatus({ s: "error", message: e.message }),
      ),
    );
  };

  const blanks = () => [...(box.current?.querySelectorAll<HTMLElement>("[data-blank]") ?? [])];
  // Tab, Shift-Tab and Enter move between the blanks; Enter on the main sentence's last blank saves it.
  const move = (from: HTMLElement, step: 1 | -1) => {
    const all = blanks();
    const next = all[all.indexOf(from) + step];
    if (next) {
      next.focus();
      if (whole()) commit();
      return true;
    }
    return false;
  };
  const onKey = (key: string, e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === "Tab") {
      // The board's own Tab (keep Claude's cards) never sees a Tab typed here.
      e.stopPropagation();
      if (move(e.currentTarget, e.shiftKey ? -1 : 1)) e.preventDefault();
      return;
    }
    if (e.key !== "Enter") return;
    e.preventDefault();
    e.stopPropagation();
    if (key === "pass" || key === "checkBy") {
      commit();
      e.currentTarget.blur();
      return;
    }
    move(e.currentTarget, 1);
  };
  const typed = (key: string, v: string) => {
    draft.current = { ...draft.current, [key]: v };
    if (key === "by") setDateError(false);
    if (key.startsWith("check")) setCheckError(null);
    if (status.s !== "idle") setStatus({ s: "idle" });
  };
  // Leaving the sentence altogether (not just moving to its next blank) saves what's there.
  const onLeave = (e: React.FocusEvent<HTMLDivElement>) => {
    const to = e.relatedTarget;
    if (to instanceof Node && box.current?.contains(to)) return;
    commit();
  };

  const days = daysLeft(by, now);
  const blank = (key: string, label: string, hint?: string, invalid?: boolean) => <Blank key={key} name={key} initial={initial[key as keyof typeof initial]} label={label} hint={hint} invalid={invalid} onType={(v) => typed(key, v)} onKey={(e) => onKey(key, e)} />;

  return (
    <div ref={box} className="space-y-2" onBlur={onLeave}>
      {!money && (
        <p className="text-lede font-medium tracking-tight text-muted-foreground">
          I'm betting {blank("says", "What has to be true", "what has to be true")}. I'll decide by {blank("by", "Decision date", "a date", dateError)}
          {days !== null && <span className="tabular-nums"> ({days >= 0 ? `${days} ${days === 1 ? "day" : "days"} left` : `${-days} days ago`})</span>}: if there are fewer than {blank("pass", "The number that decides it", "how many of what")}, I stop.
        </p>
      )}
      {money && (
        <p className="text-lede font-medium tracking-tight text-muted-foreground">
          I'm betting {blank("who", "Who will pay", "who")} will pay {blank("what", "What they pay for", "what")}. I'll decide by {blank("by", "Decision date", "a date", dateError)}
          {days !== null && <span className="tabular-nums"> ({days >= 0 ? `${days} ${days === 1 ? "day" : "days"} left` : `${-days} days ago`})</span>}: if fewer than {blank("pass", "How many must pay", "how many")} pay, I stop.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        On the way, if fewer than {blank("checkN", "Checkpoint count", "how many", Boolean(checkError) && !/date/.test(checkError ?? ""))} by {blank("checkBy", "Checkpoint date", "when", /date/.test(checkError ?? ""))}, I stop early. <span className="text-xs">(optional)</span>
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
        ) : (
          <p className="text-muted-foreground">It saves once every blank is filled (Tab moves to the next), or when you leave the sentence.</p>
        )}
      </div>
    </div>
  );
}

// A blank inside the sentence: it wraps with the text. Typing only updates the draft; the sentence decides when to save.
function Blank({ name, initial, label, hint, invalid, onType, onKey }: { name: string; initial: string; label: string; hint?: string; invalid?: boolean; onType: (v: string) => void; onKey: (e: React.KeyboardEvent<HTMLElement>) => void }) {
  const [empty, setEmpty] = useState(!initial);
  const read = (el: HTMLElement) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
  return (
    <span
      role="textbox"
      aria-label={label}
      data-blank={name}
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
      onKeyDown={onKey}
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
