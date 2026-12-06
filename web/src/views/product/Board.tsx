// The board on wide screens (FreeCanvas, with the lines above its tools), and a card as the
// board and the phone's lists draw it.

import { AnimatePresence, motion } from "motion/react";
import { Undo2 } from "lucide-react";
import type { ReactNode } from "react";
import { unquote } from "@core/claimtext.ts";
import type { ArchNode } from "@core/types.ts";
import { FreeCanvas } from "@/components/signature/FreeCanvas";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { amount } from "@/lib/arch";
import { cn } from "@/lib/utils";
import { CardEditor, NoteEditor } from "../board/parts";
import { laneSlot, laneTitle, NEW_LABEL, PLACEABLE } from "../story/plain";
import { StoryCard } from "../story/StoryCard";
import { cardOf, idsOf, NONE, tally } from "./hooks";
import { Chips, type Ctx } from "./Inspector";

// A card as the board shows it: edited where it sits, or drawn as itself with its copy under it.
export function CardOnBoard({ c, node: n }: { c: Ctx; node: ArchNode }) {
  const done = () => c.select({ kind: "cards", ids: [n.id] });
  if (c.sel.kind === "edit" && c.sel.id === n.id) {
    if (n.kind === "note") return <NoteEditor key={n.id} text={n.label === NEW_LABEL.note ? "" : n.label} onSave={(t) => t.trim() !== n.label && c.board.patch(n.id, { label: t.trim() || NEW_LABEL.note }, "Wrote a note")} onDone={done} />;
    return <CardEditor key={n.id} label={n.label} line={n.notes ?? ""} onSave={(label, line) => c.board.patch(n.id, { label, notes: line || undefined }, `Edited “${unquote(label)}”`)} onDone={done} />;
  }
  return (
    <div className="space-y-1.5">
      <StoryCard node={n} fresh={c.agent.freshOf(n)} ws={c.ws} proofs={c.proofs.get(n.id) ?? []} selected={idsOf(c.sel).includes(n.id)} onOpen={() => c.select({ kind: "cards", ids: [n.id] })} />
      <div className="pl-3">
        <Chips c={c} assets={c.ws.assets.filter((a) => a.card === n.id)} />
      </div>
    </div>
  );
}

const LINE = "pointer-events-auto flex max-w-full min-w-0 items-center gap-1 self-start rounded-panel bg-background py-1 pr-1 pl-3.5 text-sm ring-1 ring-border";
const RISE = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 } };

// Lines above the tools: an error to dismiss, and Claude's change to keep or undo.
export function Notices({ c, error, onDismiss }: { c: Ctx; error: string | null; onDismiss: () => void }) {
  const { agent } = c;
  return (
    <AnimatePresence initial={false}>
      {error && (
        <motion.div key="error" role="alert" {...RISE} className={cn(LINE, "w-full justify-between text-destructive")}>
          <span className="min-w-0 break-words">{error}</span>
          <Button size="sm" variant="ghost" onClick={onDismiss}>
            Dismiss
          </Button>
        </motion.div>
      )}
      {agent.open && (
        <motion.div key="change" role="note" {...RISE} className={cn(LINE, "text-muted-foreground")}>
          <Tooltip label={agent.open.why || `${agent.who}'s last change`} disabled={!agent.open.why}>
            <span className="min-w-0 truncate">
              {agent.who} {tally(agent.open) || "changed the board"} · Tab keeps them, U undoes
            </span>
          </Tooltip>
          <Button size="sm" variant="ghost" onClick={agent.keep}>
            Keep
          </Button>
          <Button size="sm" variant="ghost" disabled={agent.undoing} onClick={() => agent.undo()}>
            <Undo2 /> {agent.undoing ? "Undoing…" : "Undo"}
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// Claude at work, as a cursor on what it's working on; or its unkept cards, with their keys.
const cursorOf = (c: Ctx) => {
  const working = c.ws.requests.find((r) => r.status === "running");
  if (working) return { on: working.selection, label: `Claude · ${working.progress || working.steps.at(-1) || "reading"}`.slice(0, 48) };
  return c.agent.open && c.agent.ghosts.size ? { on: c.agent.open.added, label: `${c.agent.who} · Tab to keep, U to undo` } : null;
};

export function Board({ c, notices }: { c: Ctx; notices: ReactNode }) {
  const nodes = c.ws.architecture.nodes;
  return (
    <FreeCanvas
      handle={c.canvas}
      fitKey={`${c.ws.product}/${c.ws.page}`}
      focus={cardOf(c.sel)}
      items={nodes.map((n) => ({ id: n.id, label: n.label, kind: n.kind, at: n.at ?? [0, 0] }))}
      edges={c.ws.architecture.edges}
      frames={c.ws.architecture.frames ?? []}
      selected={idsOf(c.sel)}
      kinds={PLACEABLE}
      renderCard={(id) => {
        const n = nodes.find((x) => x.id === id);
        return n ? <CardOnBoard c={c} node={n} /> : null;
      }}
      onSelect={(ids) => c.select(ids.length ? { kind: "cards", ids } : NONE)}
      onMove={c.board.move}
      onCreate={(kind, at) => {
        const id = c.board.add(kind, at);
        c.select(kind === "note" ? { kind: "edit", id } : { kind: "cards", ids: [id] });
      }}
      onDelete={(ids) => {
        c.board.remove(ids);
        c.select(NONE);
      }}
      onOpen={(id) => c.select({ kind: "edit", id })}
      onLink={c.board.link}
      onUnlink={c.board.unlink}
      onFrames={c.board.frames}
      laneOf={laneSlot}
      laneTitle={laneTitle}
      ghosts={c.agent.ghosts}
      claude={cursorOf(c)}
      figureOf={(id) => {
        const r = c.ws.readings[id]?.[0];
        return r ? `${amount(r.value)} ${r.label}` : null;
      }}
      bar={(tools) => (
        <div className="pointer-events-none flex flex-col items-center gap-2">
          {notices}
          <div className="pointer-events-auto flex items-center gap-1 rounded-[14px] bg-background p-1 shadow-float ring-1 ring-border">{tools}</div>
        </div>
      )}
    />
  );
}
