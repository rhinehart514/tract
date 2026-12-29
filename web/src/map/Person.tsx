// One person on the way: who, their words, every step so far, and what can be done about them right
// here. A yes covers the exact words shown; posting them stays the person's own.

import { useState } from "react";
import { addressOf } from "@protocol/client.ts";
import { boxAt, type Flow } from "@core/flow.ts";
import { dayWords } from "@protocol/words.ts";
import { Side } from "@/flow/Panels";
import { nameOf, useOnce } from "@/lib/protocol";
import { Answer } from "@/now/Answer";
import { Heard } from "@/now/Heard";
import { PostIt, sayPosted } from "@/now/PostIt";
import { textOf, type Loop, type Person, type Waits } from "./model";

// "draft to wait: handed back (Claude)", with the boxes called what the drawing calls them.
export const stepWords = (line: string, f: Flow): { where: string; why: string } => {
  const m = /^(\S+) to (\S+): (.*)$/s.exec(line);
  if (!m) return { where: line, why: "" };
  const title = (id: string) => ((b) => (b ? (b.kind === "agent" ? b.title : b.title || id) : id))(boxAt(f, id));
  return { where: m[1] === m[2] ? title(m[2] ?? "") : `${title(m[1] ?? "")} → ${title(m[2] ?? "")}`, why: m[3] ?? "" };
};

export function PersonPanel({ person, loop, waits, tick, onAnswered, onOpenLoop, onClose }: { person: Person; loop: Loop; waits: Waits[]; tick: number; onAnswered: () => void; onOpenLoop: () => void; onClose: () => void }) {
  // Their dot only places them: the moves and their words are on the step when it's opened.
  const step = useOnce({ at: person.at }, tick).seen?.thing ?? null;
  const signal = useOnce(person.signal ? { at: person.signal } : null).seen?.thing ?? null;
  const [note, setNote] = useState("");
  const mine = waits.filter((w) => w.loop === loop.at && w.item === person.id);
  const sent = async (w: Waits, posted: boolean) => {
    const r = await sayPosted(loop.space, w.thing, posted);
    setNote(r.says);
    if (r.done) onAnswered();
  };
  const who = step ? textOf(step, "who") : "";
  const said = step ? textOf(step, "said") : "";
  const moves = step?.more ?? [];
  return (
    <Side title={who || person.name} onClose={onClose}>
      <p className="text-xs text-muted-foreground">
        {nameOf(addressOf(loop.space))} ·{" "}
        <button type="button" onClick={onOpenLoop} className="rounded-item underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:min-h-11">
          {loop.name}
        </button>
      </p>
      {(signal || said) && (
        <div className="space-y-1 rounded-tile bg-surface p-3">
          {signal && <p className="text-sm wrap-anywhere">{signal.says}</p>}
          {said && <p className="text-sm wrap-anywhere whitespace-pre-wrap">“{said}”</p>}
          {(signal?.more ?? []).filter((m) => /words/i.test(m.slice(0, 14))).map((m) => (
            <p key={m} className="text-sm wrap-anywhere whitespace-pre-wrap text-muted-foreground">{m}</p>
          ))}
          {signal?.open && (
            <a href={signal.open.url} target="_blank" rel="noreferrer" className="text-xs underline underline-offset-4">
              {signal.open.label}<span className="sr-only">, in a new tab</span>
            </a>
          )}
        </div>
      )}
      {mine.map((w) =>
        w.post ? (
          <PostIt
            key={w.thing.at}
            words={textOf(w.thing, "words")}
            url={((u) => (/^https?:\/\//i.test(u) ? u : null))(textOf(w.thing, "url"))}
            onSent={(posted) => void sent(w, posted)}
          />
        ) : (
          <Answer key={w.thing.at} thing={w.thing} onSettled={onAnswered} />
        ),
      )}
      <div role="group" aria-label="What happened">
        <Heard step={person.at} />
      </div>
      <p role="status" className="text-sm empty:hidden">{note}</p>
      <ol aria-label="Every step so far" className="space-y-0 border-l border-border pl-3">
        {moves.map((line, i) => {
          const s = stepWords(line, loop.flow);
          return (
            <li key={i} className="py-1 text-sm">
              <p className="font-medium wrap-anywhere">{s.where}</p>
              {s.why && <p className="text-xs wrap-anywhere text-muted-foreground">{s.why}</p>}
            </li>
          );
        })}
        <li className="py-1 text-sm">
          <p className="font-medium wrap-anywhere">{boxAt(loop.flow, person.box)?.title ?? person.box}</p>
          <p className="text-xs wrap-anywhere text-muted-foreground">
            Now: {person.says}
            {person.day ? ` · ${dayWords(person.day)}` : ""}
          </p>
        </li>
      </ol>
    </Side>
  );
}
