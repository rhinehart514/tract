// Placing a lens card from ⌘K or the canvas's place tool: a value card (the promise, the price, the offer
// line, or a fact used as a value) or a copy card (copy you have, or new words, then the place it's read).
// Only the pointer goes on the board; the words stay where they live.

import { useState } from "react";
import type { NamedValueId } from "@core/cards.ts";
import { DEFAULT_FRAME, FRAME_SPECS, FRAMES, type FrameId } from "@core/distribution.ts";
import { ASSET_CHANNEL, ASSET_KIND_LABEL, type AssetKind, type Offer, type Workspace } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export type Placed = { kind: "named"; value: NamedValueId } | { kind: "copy"; copy: string; frame: FrameId } | { kind: "copy"; draft: { kind: AssetKind; title: string; body: string }; frame: FrameId };

const ROW = "flex w-full flex-col items-start gap-0.5 rounded-lg px-2.5 py-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-selection";
const NEW_KINDS: AssetKind[] = ["hero", "post", "email", "page"];

function Row({ name, line, onPick, label }: { name: string; line: string; onPick: () => void; label?: string }) {
  return (
    <li>
      <button type="button" aria-label={label ?? name} onClick={onPick} className={ROW}>
        <span className="text-[13px] font-medium text-foreground">{name}</span>
        <span className="line-clamp-2 text-[12px] text-muted-foreground">{line || "Not said yet"}</span>
      </button>
    </li>
  );
}

export function PlaceValue({ offer, onPlace }: { offer: Offer | null; onPlace: (p: Placed) => void }) {
  const page = offer ? { promise: offer.primaryPromise, price: offer.price, offer: offer.offer } : null;
  const lines: { v: NamedValueId; name: string }[] = [
    { v: "promise", name: "Promise" },
    { v: "price", name: "Price" },
    { v: "offer", name: "Offer" },
  ];
  const facts = offer?.claims ?? [];
  return (
    <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto p-1">
      <p className="px-2.5 text-[12px] text-muted-foreground">Copy that names it reads it, and follows it when it changes.</p>
      <ul aria-label="The offer" className="flex flex-col">
        {lines.map((l) => (
          <Row key={l.v} name={l.name} line={page?.[l.v as "promise" | "price" | "offer"] ?? ""} onPick={() => onPlace({ kind: "named", value: l.v })} />
        ))}
      </ul>
      {facts.length > 0 && (
        <ul aria-label="Facts" className="flex flex-col border-t border-border pt-2">
          {facts.map((c) => (
            <Row key={c.id} name={`{${c.id}}`} label={`Fact ${c.id}`} line={c.text} onPick={() => onPlace({ kind: "named", value: `fact:${c.id.toLowerCase()}` })} />
          ))}
        </ul>
      )}
    </div>
  );
}

export function PlaceCopy({ ws, onPlace }: { ws: Workspace; onPlace: (p: Placed) => void }) {
  const [picked, setPicked] = useState<{ copy: string; kind: AssetKind } | { draft: { kind: AssetKind; title: string; body: string } } | null>(null);
  const [writing, setWriting] = useState(false);
  const [kind, setKind] = useState<AssetKind>("hero");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  if (picked) {
    const k = "copy" in picked ? picked.kind : picked.draft.kind;
    const first = DEFAULT_FRAME[ASSET_CHANNEL[k]];
    const frames = [first, ...FRAMES.filter((f) => f !== first)];
    return (
      <div className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto p-1">
        <p className="px-2.5 text-[12px] text-muted-foreground">Where is it read?</p>
        <ul aria-label="Where it's read" className="flex flex-col">
          {frames.map((f) => (
            <Row key={f} name={FRAME_SPECS[f].label} line={f === first ? "Where this kind of copy is read" : ""} onPick={() => onPlace("copy" in picked ? { kind: "copy", copy: picked.copy, frame: f } : { kind: "copy", draft: picked.draft, frame: f })} />
          ))}
        </ul>
      </div>
    );
  }
  if (writing)
    return (
      <form
        aria-label="New copy"
        className="flex flex-col gap-2.5 p-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (body.trim()) setPicked({ draft: { kind, title: title.trim(), body: body.trim() } });
        }}
      >
        <div role="radiogroup" aria-label="What it is" className="flex flex-wrap gap-1">
          {NEW_KINDS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={cn("h-7 rounded-full px-2.5 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-selection", kind === k ? "bg-foreground text-background" : "bg-muted text-foreground")}>
              {ASSET_KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <Input aria-label={kind === "email" ? "Subject" : "Headline"} placeholder={kind === "email" ? "Subject" : kind === "post" ? "No headline" : "Headline"} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        <Textarea aria-label="Words" placeholder="Name a value to have it follow along: {price}, {promise}, a fact's {id}" value={body} className="min-h-24" maxLength={4000} onChange={(e) => setBody(e.target.value)} />
        <Button type="submit" size="sm" disabled={!body.trim()}>
          Next: where it's read
        </Button>
      </form>
    );
  return (
    <div className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto p-1">
      <Button type="button" size="sm" variant="ghost" className="justify-start" onClick={() => setWriting(true)}>
        Write new copy
      </Button>
      {ws.assets.length > 0 && (
        <ul aria-label="Your copy" className="flex flex-col border-t border-border pt-2">
          {ws.assets.map((a) => (
            <Row key={a.id} name={a.title.trim() || ASSET_KIND_LABEL[a.kind]} line={a.shown.body} onPick={() => setPicked({ copy: a.id, kind: a.kind })} />
          ))}
        </ul>
      )}
    </div>
  );
}

// The panel the place tool opens where a lens card is going: Esc leaves without placing anything.
export function PlacePanel({ placing, ws, offer, onPlace, onCancel }: { placing: { kind: "named" | "copy" }; ws: Workspace; offer: Offer | null; onPlace: (p: Placed) => void; onCancel: () => void }) {
  return (
    <div
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onCancel();
      }}
    >
      {placing.kind === "named" ? <PlaceValue offer={offer} onPlace={onPlace} /> : <PlaceCopy ws={ws} onPlace={onPlace} />}
    </div>
  );
}
