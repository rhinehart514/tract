// The bet as one sentence with blanks you fill in place. Each blank saves as you type; every
// save starts from the latest bet and waits for the one before, so a quick run of edits lands
// in order and none is lost. A date Tract can't read says so and leaves the other blanks alone.

import { useEffect, useRef, useState } from "react";
import { readDate } from "@core/dates.ts";
import type { Bet } from "@core/types.ts";
import { api } from "@/lib/api";
import { cn, dateOf, messageOf } from "@/lib/utils";
import { lowerFirst, upperFirst } from "./plain";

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
  return m[2] ? `${m[1] ?? ""} paying ${m[2].replace(/^paying\s+/i, "")}` : `${m[1] ?? ""} paying`;
};

type Status = { s: "idle" } | { s: "saving" } | { s: "saved" } | { s: "bad-date" } | { s: "bad-check-date" } | { s: "bad-check-n" } | { s: "error"; message: string };
const STATUS: Record<Exclude<Status["s"], "error">, { text: string; alert: boolean }> = {
  idle: { text: "", alert: false },
  saving: { text: "Saving…", alert: false },
  saved: { text: "Saved", alert: false },
  "bad-date": { text: "Couldn't read that date. Try “Jan 5, 2027”.", alert: true },
  "bad-check-date": { text: "Couldn't read that date. Try “Jan 15”.", alert: true },
  "bad-check-n": { text: "Write the checkpoint as a whole number, like 3.", alert: true },
};

// Saves in order, each from the latest bet; the status says when the last one lands.
function useBetSaves(product: string, bet: Bet | null, onSaved: () => void) {
  const [status, setStatus] = useState<Status>({ s: "idle" });
  const latest = useRef<Bet>(bet ?? EMPTY);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const waiting = useRef(0);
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
          if (waiting.current > 0) return;
          setStatus({ s: "saved" });
          onSaved();
        },
        (e: unknown) => {
          waiting.current -= 1;
          setStatus({ s: "error", message: messageOf(e) });
        },
      ),
    );
  };
  return { status, setStatus, save };
}

export function BetSentence({ product, bet, onSaved }: { product: string; bet: Bet | null; onSaved: () => void }) {
  const [now] = useState(() => Date.now());
  // The blanks are uncontrolled: they start from the saved bet and keep what you type.
  const [initial] = useState(() => ({ ...split(bet?.says ?? ""), pass: passShown(bet?.test?.pass ?? "") }));
  const [by, setBy] = useState(bet?.test?.by ?? "");
  const { status, setStatus, save } = useBetSaves(product, bet, onSaved);
  const parts = useRef(split(bet?.says ?? ""));

  const saveSays = (part: "who" | "what", text: string) => {
    parts.current = { ...parts.current, [part]: text };
    const says = join(parts.current.who, parts.current.what);
    save((b) => ({ ...b, says }));
  };
  const savePass = (text: string) => save((b) => ({ ...b, test: { by: b.test?.by ?? "", pass: passStored(text) } }));
  const saveDate = (text: string) => {
    const iso = readDate(text);
    if (iso === null) {
      setStatus({ s: "bad-date" });
      return;
    }
    setBy(iso);
    save((b) => ({ ...b, test: { by: iso, pass: b.test?.pass ?? "" } }));
  };
  const days = by ? Math.ceil((Date.parse(`${by}T00:00:00`) - now) / 86_400_000) : null;
  const shown = status.s === "error" ? { text: `Couldn't save the bet: ${status.message}`, alert: true } : STATUS[status.s];
  return (
    <div className="space-y-2">
      <p className="text-lede font-medium tracking-tight text-muted-foreground">
        I'm betting <Blank initial={initial.who} label="Who will pay" hint="who" onSave={(v) => saveSays("who", v)} /> will pay <Blank initial={initial.what} label="What they pay for" hint="what" onSave={(v) => saveSays("what", v)} />. I'll decide by{" "}
        <Blank key={by} initial={by ? dateOf(by, true) : ""} label="Decision date" hint="when" invalid={status.s === "bad-date"} onType={() => setStatus({ s: "idle" })} onSave={saveDate} />
        {days !== null && <span className="tabular-nums"> ({days >= 0 ? `${days} ${days === 1 ? "day" : "days"} left` : `${-days} days ago`})</span>}: if fewer than <Blank initial={initial.pass} label="How many must pay" hint="how many" onSave={savePass} /> pay, I stop.
      </p>
      <Checkpoint bet={bet} save={save} status={status} setStatus={setStatus} />
      <p role={shown.alert ? "alert" : undefined} aria-live="polite" className={cn("text-xs empty:hidden", shown.alert ? "text-destructive" : "text-muted-foreground")}>
        {shown.text}
      </p>
    </div>
  );
}

type Saves = ReturnType<typeof useBetSaves>;

// One checkpoint on the way, written here: both blanks, or neither. A file can hold more; the rest are kept.
function Checkpoint({ bet, save, status, setStatus }: { bet: Bet | null; save: Saves["save"]; status: Status; setStatus: Saves["setStatus"] }) {
  const first = bet?.checkpoints?.[0];
  const [initial] = useState(first ? String(first.atLeast) : "");
  const [by, setBy] = useState(first?.by ?? "");
  const check = useRef({ by: first?.by ?? "", n: initial });
  const keep = (part: "by" | "n", value: string) => {
    check.current = { ...check.current, [part]: value };
    const { by: cb, n } = check.current;
    // Half-written: wait for the other blank.
    if (Boolean(cb) !== Boolean(n)) return;
    save((b) => ({ ...b, checkpoints: [...(cb && n ? [{ by: cb, atLeast: Number(n) }] : []), ...(b.checkpoints ?? []).slice(1)] }));
  };
  const saveN = (text: string) => {
    if (text && !/^\d+$/.test(text)) setStatus({ s: "bad-check-n" });
    else keep("n", text);
  };
  const saveBy = (text: string) => {
    const iso = text ? readDate(text) : "";
    if (iso === null) {
      setStatus({ s: "bad-check-date" });
      return;
    }
    setBy(iso);
    keep("by", iso);
  };
  return (
    <p className="text-sm text-muted-foreground">
      On the way, if fewer than <Blank initial={initial} label="Checkpoint count" hint="how many" invalid={status.s === "bad-check-n"} onSave={saveN} /> by <Blank key={by} initial={by ? dateOf(by, true) : ""} label="Checkpoint date" hint="when" invalid={status.s === "bad-check-date"} onType={() => setStatus({ s: "idle" })} onSave={saveBy} />, I stop early. <span className="text-xs">(optional)</span>
    </p>
  );
}

// A blank inside the sentence: it wraps with the text. Typing saves after a short pause (unless
// `onType` says otherwise); Enter or leaving it saves at once.
function Blank({ initial, label, hint, invalid = false, onType, onSave }: { initial: string; label: string; hint: string; invalid?: boolean; onType?: (v: string) => void; onSave: (v: string) => void }) {
  const [empty, setEmpty] = useState(!initial);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const typed = (v: string) => {
    window.clearTimeout(timer.current);
    if (onType) onType(v);
    else timer.current = window.setTimeout(() => onSave(v), 500);
  };
  const read = (el: HTMLElement) => (el.textContent).replace(/\s+/g, " ").trim();
  return (
    <span
      role="textbox"
      aria-label={label}
      data-placeholder={hint}
      aria-invalid={invalid || undefined}
      tabIndex={0}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      onInput={(e) => {
        const v = read(e.currentTarget);
        setEmpty(!v);
        typed(v);
      }}
      onBlur={(e) => {
        window.clearTimeout(timer.current);
        onSave(read(e.currentTarget));
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        e.currentTarget.blur();
      }}
      className={cn("blank rounded-item text-foreground underline decoration-border decoration-2 underline-offset-4 transition-colors duration-150 outline-none hover:bg-muted/60 focus:bg-muted focus:decoration-foreground focus:ring-2 focus:ring-ring/60", empty && "inline-block min-w-16 align-bottom", invalid && "decoration-destructive")}
    >
      {initial}
    </span>
  );
}
