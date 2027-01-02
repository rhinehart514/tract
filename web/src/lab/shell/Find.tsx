// The menu that finds anything and starts anything (⌘K): type a few letters of a place, a flow or something
// to do, arrows to move, Enter to go. Words that are none of those are asked of the business you're in.

import { Dialog } from "@base-ui/react/dialog";
import { Bot, CornerDownLeft, LayoutGrid, LayoutPanelLeft, Plus, Settings, Target, Workflow } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { addressOf } from "@protocol/client.ts";
import { STARTS } from "@/environment/starts";
import { stillThere, useOpener } from "@/lib/focus";
import { cn } from "@/lib/utils";
import { hashOf } from "@/now/where";
import { act, offered } from "../acts/open.ts";
import { askInput } from "./ctx";
import { useOnceAt } from "./data";
import { matches, type Findable } from "./match.ts";
import { useSpots } from "./places";
import { Square } from "./Sidebar";

interface Row extends Findable {
  icon: ReactNode;
  in?: string;
  keys?: string;
  run: () => void;
}
const go = (hash: string) => () => void (window.location.hash = hash);

export interface FindProps {
  open: boolean;
  onOpen: (open: boolean) => void;
  space: string | null;
  businesses: { space: string; name: string }[];
  onSettings: () => void;
}
export function Find(props: FindProps) {
  const opener = useOpener(props.open);
  return (
    <Dialog.Root open={props.open} onOpenChange={props.onOpen}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-overlay bg-foreground/10 transition-opacity duration-100 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup finalFocus={() => stillThere(opener.current) ?? true} className="fixed inset-x-3 top-[12vh] z-sheet mx-auto max-w-xl origin-top overflow-hidden rounded-panel bg-background shadow-float outline-none transition duration-100 ease-out data-ending-style:scale-98 data-ending-style:opacity-0 data-starting-style:scale-98 data-starting-style:opacity-0">
          <Dialog.Title className="sr-only">Find anything</Dialog.Title>
          <List {...props} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function List({ onOpen, space, businesses, onSettings }: FindProps) {
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const spots = useSpots();
  const here = businesses.find((b) => b.space === space);
  // What can be asked for on the business you're in, each read before it's sent. Drawing and taking it out have
  // places of their own.
  const can = useOnceAt(here?.space ?? null).seen?.thing?.can;
  const rows = useMemo<Row[]>(() => {
    const nameOf = (s: string) => businesses.find((b) => b.space === s)?.name ?? "";
    const I = "size-4 shrink-0 text-muted-foreground";
    const mine = [...spots].sort((a, b) => Number(b.space === space) - Number(a.space === space));
    return [
      { id: "home", name: "All products", group: "Go to", also: "home waiting for you", icon: <LayoutGrid className={I} />, keys: "G H", run: go("#/") },
      { id: "agents", name: "Agents", group: "Go to", also: "activity running stop pause waiting to hear replied paid what runs without you authority", icon: <Bot className={I} />, keys: "G A", run: go("#/agents") },
      ...businesses.map((b) => ({ id: b.space, name: b.name, group: "Go to", icon: <Square space={b.space} name={b.name} />, run: go(hashOf(b.space)) })),
      { id: "new", name: "Start a business", group: "Do", icon: <Plus className={I} />, run: () => askInput("New business: ") },
      ...(here ? [{ id: "draw", name: `Draw another for ${here.name}`, group: "Do", also: "flow new", icon: <Plus className={I} />, run: go(hashOf(addressOf(here.space, "flow", "new"))) }] : []),
      ...(here ? offered(can).filter((c) => c.act !== "draw" && c.act !== "remove-business").map((c) => ({ id: `do-${c.act}`, name: c.label, in: here.name, group: "Do", also: c.then, icon: <Plus className={I} />, run: () => act(here.space, c) })) : []),
      { id: "settings", name: "Settings", group: "Do", also: "budget tools keys", icon: <Settings className={I} />, run: onSettings },
      ...mine.map((s) => ({ id: s.at, name: s.name, in: nameOf(s.space), group: { goal: "Objectives", flow: "Flows", workspace: "Pages" }[s.is], icon: s.is === "goal" ? <Target className={I} /> : s.is === "flow" ? <Workflow className={I} /> : <LayoutPanelLeft className={I} />, run: go(hashOf(s.at)) })),
      ...STARTS.map((s) => ({ id: `start-${s.id}`, name: s.name, also: s.says, group: "Look at", icon: <LayoutPanelLeft className={I} />, run: go(`${space ? hashOf(space) : "#/"}?at=env%2F${s.id}`) })),
    ];
  }, [spots, businesses, here, space, can, onSettings]);
  const words = text.trim();
  const found = matches(rows, words);
  const ask: Row | null = words.length > 2 ? { id: "ask", name: `Ask for “${words}”`, group: here ? here.name : "Every business", icon: <CornerDownLeft className="size-4 shrink-0 text-muted-foreground" />, run: () => (here ? go(hashOf(addressOf(here.space, "view", words)))() : askInput(words)) } : null;
  const shown = ask ? [...found, ask] : found;
  const on = Math.min(at, shown.length - 1);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [on, words]);
  const run = (r: Row | undefined) => {
    if (!r) return;
    onOpen(false);
    // After the menu has given focus back, so what it opens can take it.
    window.setTimeout(r.run);
  };
  return (
    <>
      <input
        autoFocus
        role="combobox"
        aria-expanded="true"
        aria-controls="find-list"
        aria-activedescendant={shown[on] ? `find-${on}` : undefined}
        aria-label="Find anything"
        value={text}
        maxLength={300}
        placeholder={here ? `Find anything, or ask ${here.name}` : "Find anything"}
        onChange={(e) => (setText(e.target.value), setAt(0))}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          const step = e.key === "ArrowDown" || (e.ctrlKey && e.key === "n") ? 1 : e.key === "ArrowUp" || (e.ctrlKey && e.key === "p") ? -1 : 0;
          if (step) return e.preventDefault(), setAt((on + step + shown.length) % Math.max(1, shown.length));
          if (e.key === "Enter") return e.preventDefault(), run(shown[on]);
        }}
        className="h-12 w-full border-b border-border bg-transparent px-4 text-base outline-none"
      />
      <div ref={list} id="find-list" role="listbox" aria-label="What there is" className="max-h-[50vh] overflow-y-auto p-1.5">
        {shown.map((r, i) => (
          <div key={r.id}>
            {r.group !== shown[i - 1]?.group && <p role="presentation" className="px-2.5 pt-2 pb-1 text-xs text-muted-foreground">{r.group}</p>}
            <div
              id={`find-${i}`}
              role="option"
              aria-selected={i === on}
              onPointerMove={() => i !== on && setAt(i)}
              onClick={() => run(r)}
              className={cn("flex h-9 cursor-default items-center gap-2.5 rounded-item px-2.5 text-sm pointer-coarse:h-11", i === on && "bg-muted")}
            >
              {r.icon}
              <span className="min-w-0 flex-1 truncate">{r.name}</span>
              {r.in && <span className="shrink-0 truncate text-xs text-muted-foreground">{r.in}</span>}
              {r.keys && <kbd className="shrink-0 font-sans text-xs text-muted-foreground">{r.keys}</kbd>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
