// The face of a lens card: a card that shows a kernel object (docs/explorations/visual-canvas.md).
// One file per kind, so each can grow on its own: Named (a value), Copy (copy in its real frame),
// Fact (a claim and its proof), Number (one number beside what produced it).

import type { BoardCard } from "@core/cards.ts";
import { CopyFace } from "./Copy";
import { FactFace } from "./Fact";
import { NamedFace } from "./Named";
import { NumberFace } from "./Number";

export const lensLabel = (c: BoardCard): string =>
  c.kind === "named" ? `${c.label}: ${c.reads}` : c.kind === "copy" ? `Copy: ${c.title || c.shown.title || c.shown.body.slice(0, 60)}` : c.kind === "fact" ? `Fact: ${c.text}` : c.kind === "number" ? `${c.label}: ${c.value ?? "not measured yet"}` : c.kind === "missing" ? c.says : c.id;

export function LensFace({ card, onOpen = () => {} }: { card: BoardCard; onOpen?: () => void }) {
  switch (card.kind) {
    case "named":
      return <NamedFace card={card} onOpen={onOpen} />;
    case "copy":
      return <CopyFace card={card} />;
    case "fact":
      return <FactFace card={card} />;
    case "number":
      return <NumberFace card={card} />;
    case "missing":
      return <span className="block px-3.5 py-3 text-[13px] text-muted-foreground">{card.says}</span>;
    default:
      return null;
  }
}
