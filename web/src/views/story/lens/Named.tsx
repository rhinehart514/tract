import { useEffect, useRef, useState } from "react";
import { tokenOf, type NamedCard } from "@core/cards.ts";
import { cn } from "@/lib/utils";
import { useRipple } from "./ripple";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const PROOF: Record<NonNullable<NamedCard["proof"]>, string> = { verified: "Backed by the code", stale: "Its proof changed", removed: "Its proof is gone", unverified: "Not checked yet" };

// One named value: its name small, what it says now large. Click the words to change them in place: every
// copy card that names it re-reads as you type (the ripple), and it saves once, on Enter or when you
// leave the field. A person's edit is a direct change, as in Compare; an agent's waits in the Inbox.
// A subject (the buyer, a rival, a partner) as a value: its name large, the token copy names it by, and
// its one line. Not edited here: its words live on the subject, not in the offer.
function SubjectFace({ card, onOpen }: { card: NamedCard; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-label={card.reads ? `${card.label} · ${card.reads}` : card.label} className="block w-full px-3.5 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-selection">
      <span className="block truncate font-mono text-[11px] text-muted-foreground">{`{${tokenOf(card.value)}}`}</span>
      <span className="mt-1 line-clamp-2 block text-[15px] leading-snug font-medium text-foreground">{card.label}</span>
      {card.reads && <span className="mt-0.5 line-clamp-2 block text-[12px] leading-snug text-muted-foreground">{card.reads}</span>}
    </button>
  );
}

export function NamedFace({ card, onOpen }: { card: NamedCard; onOpen: () => void }) {
  if (card.value.startsWith("subject:")) return <SubjectFace card={card} onOpen={onOpen} />;
  return <ValueFace card={card} onOpen={onOpen} />;
}

function ValueFace({ card, onOpen }: { card: NamedCard; onOpen: () => void }) {
  const r = useRipple();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(card.reads);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const mine = r.draft?.card === card.id ? r.draft : null;
  // The draft stays on the board until the saved words come back, so nothing flickers back to the old.
  useEffect(() => {
    if (!mine || editing) return;
    if (card.reads.trim() === mine.to.trim()) return r.setDraft(null);
    const t = window.setTimeout(() => r.setDraft(null), 6000);
    return () => window.clearTimeout(t);
  }, [card.reads, mine, editing, r]);
  useEffect(() => {
    if (!editing || !field.current) return;
    const el = field.current;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [editing, text]);

  const start = () => {
    onOpen();
    setText(card.reads);
    setEditing(true);
    window.requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.select();
    });
  };
  const type = (to: string) => {
    setText(to);
    r.setDraft({ card: card.id, value: card.value, to });
  };
  const cancel = () => {
    setEditing(false);
    r.setDraft(null);
  };
  const save = () => {
    setEditing(false);
    const to = text.trim();
    if (!to || to === card.reads.trim()) return r.setDraft(null);
    setSaving(true);
    setError(null);
    r.save(card.value, to).then(
      () => setSaving(false),
      (e: Error) => {
        setSaving(false);
        setError(e.message);
        r.setDraft(null);
      },
    );
  };

  const live = mine ? r.live : null;
  const reach = live ? new Set(live.copy.map((c) => c.asset)).size : card.usedBy.length;
  const lapse = live ? new Set(live.copy.filter((c) => c.lapses).map((c) => c.asset)).size : 0;
  const shown = mine && !editing ? mine.to : card.reads;
  return (
    <span className="block px-3.5 py-3">
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-1.5 text-left text-[11px] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-selection">
        <span className="min-w-0 truncate">
          {card.label}
          {card.own && " · this GTM's own"}
          {reach > 0 && ` · in ${plural(reach, "piece")} of copy`}
        </span>
        {saving && <span className="ml-auto shrink-0">Saving</span>}
      </button>
      {editing ? (
        <textarea
          ref={field}
          aria-label={`${card.label}, its words`}
          value={text}
          rows={1}
          maxLength={card.value === "price" ? 200 : card.value.startsWith("fact:") ? 300 : 600}
          onChange={(e) => type(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              cancel();
            }
          }}
          className="mt-1 block w-full resize-none overflow-hidden rounded-md bg-muted/60 px-1.5 py-1 -mx-1.5 text-[15px] leading-snug font-medium text-foreground outline-none ring-2 ring-selection"
        />
      ) : (
        <button type="button" aria-label={`Change ${card.label.toLowerCase()}: ${shown || "not said yet"}`} onClick={start} className={cn("mt-1 block w-full cursor-text rounded-md px-1.5 py-1 -mx-1.5 text-left text-[15px] leading-snug font-medium text-foreground outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-selection", !shown && "text-muted-foreground")}>
          {shown || "Not said yet"}
        </button>
      )}
      {editing && live && (
        <span role="status" className="mt-1.5 block text-[11px] text-muted-foreground">
          {reach ? `${plural(reach, "piece")} of copy read it` : "No copy names it yet"}
          {lapse > 0 && <span className="text-warning">{` · ${plural(lapse, "approval")} would lapse`}</span>}
          {" · Enter saves, Esc puts it back"}
        </span>
      )}
      {error && !editing && (
        <span role="alert" className="mt-1 block text-[11px] text-destructive">
          {error}
        </span>
      )}
      {!editing && card.proof && card.proof !== "verified" && <span className="mt-1 block text-[11px] text-warning">{PROOF[card.proof]}</span>}
    </span>
  );
}
