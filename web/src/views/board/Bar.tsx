// The one bar at the foot of the canvas: the tools, a box that asks Claude about what's
// selected (or, after "/", runs a command), the conversation, and what waits on you. Whatever
// it opens (the queue, a lens, the conversation) stacks right above it.
//
// The box is a Base UI Autocomplete: typing "/" opens the commands as a real listbox (arrows
// move, Enter runs the highlighted one, the rest of what you type filters); Escape clears
// the box; anything not starting with "/" is a question for Claude and Enter sends it.

import { Autocomplete } from "@base-ui/react/autocomplete";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUp, MessageSquare, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { FloatPanel } from "@/components/patterns/FloatPanel";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type Command = { id: string; label: string; keys?: string; run: () => void };

export const BAR_INPUT = "bar-ask";

// Commands match on any word you type after "/", in order: "/fit" and "/f e" both find "Fit everything".
const matchCommands = (commands: Command[], text: string): Command[] => {
  const words = text.slice(1).trim().toLowerCase().split(/\s+/).filter(Boolean);
  return commands.filter((c) => {
    const l = c.label.toLowerCase();
    return words.every((w) => l.includes(w));
  });
};

export function Bar({
  tools,
  placeholder,
  onAsk,
  busy,
  commands,
  waiting,
  queueOpen,
  onQueue,
  talk,
  talkOpen,
  onTalk,
  extra,
  above,
}: {
  tools: ReactNode;
  placeholder: string;
  onAsk: (text: string) => Promise<unknown>;
  busy: boolean;
  commands: Command[];
  waiting: number;
  queueOpen: boolean;
  onQueue: () => void;
  // How many turns the conversation about what's selected has; 0 hides its button.
  talk: number;
  talkOpen: boolean;
  onTalk: () => void;
  // One action for what's selected (deleting several cards).
  extra?: ReactNode;
  // What stacks above the bar: keyed motion elements (FloatPanel, or a motion line), so each
  // grows in and fades out on its own.
  above?: ReactNode;
}) {
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const reduce = useReducedMotion();
  const slash = text.startsWith("/");
  const found = slash ? matchCommands(commands, text) : [];

  const run = (c: Command) => {
    setText("");
    input.current?.blur();
    c.run();
  };
  const send = () => {
    const t = text.trim();
    if (slash || !t || busy) return;
    void onAsk(t).then(() => setText(""));
  };

  return (
    <div className="flex flex-col gap-2">
      <AnimatePresence initial={false}>{above}</AnimatePresence>
      <div ref={row} className="flex items-center gap-1 rounded-panel bg-background p-1 ring-1 ring-border">
        {tools}
        <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />
        <Autocomplete.Root
          items={commands}
          filteredItems={found}
          itemToStringValue={(c: Command) => c.label}
          value={text}
          onValueChange={(v, d) => {
            // Picking a command runs it (its onClick); the box doesn't take its name.
            if (d.reason === "item-press") return;
            setText(v);
          }}
          open={slash && focused}
          onOpenChange={(open, d) => {
            // Escape clears the box instead of just closing the list.
            if (!open && d.reason === "escape-key") setText("");
          }}
          autoHighlight="always"
          mode="list"
        >
          <form
            className="flex min-w-0 flex-1 items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <Autocomplete.Input
              ref={input}
              id={BAR_INPUT}
              aria-label="Ask Claude, or type / for a command"
              autoComplete="off"
              placeholder={placeholder}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onKeyDown={(e) => {
                // Escape with no list open: clear what you typed and leave the box.
                if (e.key === "Escape" && !slash) {
                  setText("");
                  e.currentTarget.blur();
                }
              }}
              className="h-8 min-w-0 flex-1 bg-transparent px-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground"
            />
            {text.trim() && !slash && (
              <Tooltip label="Ask Claude" keys="↵">
                <Button type="submit" size="icon" className="size-8" aria-label="Send" disabled={busy}>
                  <ArrowUp />
                </Button>
              </Tooltip>
            )}
            {text && (
              <Tooltip label="Clear" keys="Esc">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label="Clear the box"
                  onClick={() => {
                    setText("");
                    input.current?.focus();
                  }}
                >
                  <X />
                </Button>
              </Tooltip>
            )}
          </form>
          <Autocomplete.Portal>
            <Autocomplete.Positioner anchor={row} side="top" align="start" sideOffset={8} className="z-popover">
              <Autocomplete.Popup
                aria-label="Commands"
                className="w-(--anchor-width) max-w-(--available-width) origin-(--transform-origin) overflow-hidden rounded-panel bg-background p-1 shadow-float ring-1 ring-border transition-[scale,opacity] duration-150 ease-out data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0"
              >
                <Autocomplete.Empty>
                  <p className="px-3 py-2 text-sm text-muted-foreground">No command called that. Remove the / to ask Claude instead.</p>
                </Autocomplete.Empty>
                <Autocomplete.List className="max-h-[min(22rem,var(--available-height))] overflow-y-auto overscroll-contain outline-none">
                  {(c: Command) => (
                    <Autocomplete.Item
                      key={c.id}
                      value={c}
                      onClick={() => run(c)}
                      className="flex cursor-default items-center gap-3 rounded-tile px-3 py-1.5 text-sm text-muted-foreground outline-none select-none data-highlighted:bg-muted data-highlighted:text-foreground"
                    >
                      <span className="min-w-0 flex-1 truncate">{c.label}</span>
                      {c.keys && <kbd className="shrink-0 font-sans text-xs text-muted-foreground">{c.keys}</kbd>}
                    </Autocomplete.Item>
                  )}
                </Autocomplete.List>
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
        {extra}
        {talk > 0 && (
          <Tooltip label={talkOpen ? "Hide the conversation" : "The conversation about this"}>
            <Button variant={talkOpen ? "secondary" : "ghost"} size="sm" className="h-8 gap-1.5 rounded-tile px-2.5 tabular-nums" aria-expanded={talkOpen} aria-label={`Conversation, ${talk}`} onClick={onTalk}>
              <MessageSquare /> {talk}
            </Button>
          </Tooltip>
        )}
        {waiting > 0 && (
          <Button
            variant={queueOpen ? "default" : "secondary"}
            size="sm"
            aria-expanded={queueOpen}
            onClick={onQueue}
            className="h-8 shrink-0 gap-2 rounded-tile px-3 tabular-nums"
          >
            <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" />
            {/* The count pops when it changes, so clearing one reads at a glance. */}
            <motion.span key={waiting} initial={reduce ? false : { scale: 1.25 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 600, damping: 18 }} className="inline-block">
              {waiting}
            </motion.span>
            waiting
          </Button>
        )}
      </div>
    </div>
  );
}

// A panel stacked above the bar: a queue item, a lens, the conversation. A non-modal dialog
// named by its title; Close or Escape puts it away and focus goes back to what opened it.
export function Above({ id, title, onClose, children, actions }: { id: string; title: ReactNode; onClose: () => void; children: ReactNode; actions?: ReactNode }) {
  const heading = `above-${id}`;
  return (
    <FloatPanel labelledBy={heading} origin="bottom" className="flex max-h-[min(60vh,560px)] flex-col overflow-hidden">
      <header className="flex h-11 shrink-0 items-center gap-2 pr-1.5 pl-4">
        <h2 id={heading} className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
          {title}
        </h2>
        {actions}
        <Tooltip label="Close" keys="Esc">
          <Button variant="ghost" size="sm" className="h-8" onClick={onClose}>
            Close
          </Button>
        </Tooltip>
      </header>
      <div className={cn("min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pb-4")}>{children}</div>
    </FloatPanel>
  );
}

// A one-line notice stacked above the bar (an error, Claude's last change).
export function AboveLine({ children, tone = "quiet", className }: { children: ReactNode; tone?: "quiet" | "error"; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      layout="position"
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      role={tone === "error" ? "alert" : "status"}
      className={cn("flex max-w-full min-w-0 items-center gap-1 self-start rounded-panel bg-background py-1 pr-1 pl-3.5 text-sm ring-1 ring-border", tone === "error" ? "text-destructive" : "text-muted-foreground", className)}
    >
      {children}
    </motion.div>
  );
}
