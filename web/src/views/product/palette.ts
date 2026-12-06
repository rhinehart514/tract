// What ⌘K lists for a product: its cards, its copy, its GTMs, its facts, and
// every command with its key. One place to find any object and any verb.

import { areaOf } from "@core/shapes.ts";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { messageOf, plural } from "@/lib/utils";
import type { PaletteItem } from "../board/CommandPalette";
import { ADD_KINDS, KIND_LABEL } from "../story/AssetPanel";
import { cardTag, PLACEABLE } from "../story/plain";
import { AREA_BG } from "../story/StoryCard";
import { idsOf } from "./hooks";
import type { Ctx } from "./Inspector";

// What commands do beyond the board: the page's panels and sheets.
export type Verbs = { activity: () => void; ask: () => void; bet: () => void; settings: () => void; start: () => void };

const cmd = (id: string, label: string, run: () => void, keys?: string): PaletteItem => ({ id: `cmd-${id}`, group: "Commands", label, keys, run });

function commands(c: Ctx, v: Verbs): PaletteItem[] {
  const board = c.canvas.current;
  const ok = () => {
    c.reload();
    toast.show("Checkpoint saved");
  };
  const fail = (e: unknown) => c.fail(messageOf(e));
  const change = c.agent.open ? [cmd("keep", "Keep Claude's change", c.agent.keep, "Tab"), cmd("undo-claude", "Undo Claude's change", () => c.agent.undo(), "U")] : [];
  const selected = idsOf(c.sel).length ? [cmd("frame", "Frame the selection", () => board?.frame(), "F")] : [];
  return [
    cmd("card", `New card: ${PLACEABLE[0]?.label ?? "Who"}`, () => board?.place(PLACEABLE[0]?.kind ?? "audience"), "C"),
    cmd("note", "New note", () => board?.place("note"), "N"),
    ...ADD_KINDS.map((k) => cmd(`copy-${k}`, `New copy: ${KIND_LABEL[k]}`, () => c.startCopy(k, null))),
    ...change,
    cmd("ask", "Ask Claude about what's selected", v.ask, "A"),
    cmd("bet", "The bet: keep, test longer, or kill it", v.bet, "B"),
    ...selected,
    cmd("tidy", "Tidy into frames", () => board?.tidy()),
    cmd("fit", "Fit everything", () => board?.fit(), "⇧1"),
    cmd("activity", `Activity: checks (${c.ws.checks.status === "pass" ? "all pass" : `${c.ws.checks.checks.length} to look at`}), runs, every write, checkpoints`, v.activity),
    cmd("checkpoint", "Save a checkpoint", () => void api.saveCheckpoint(c.ws.product, "").then(ok, fail)),
    cmd("settings", "Settings: tools, agents, rules", v.settings),
    cmd("start", "Start another product", v.start),
  ];
}

export function paletteItems(c: Ctx, v: Verbs): PaletteItem[] {
  const nodes = c.ws.architecture.nodes;
  const cards = nodes
    .filter((n) => n.kind !== "note")
    .map((n): PaletteItem => {
      const area = areaOf(n);
      return {
        id: `card-${n.id}`,
        group: "Cards",
        label: n.label,
        meta: cardTag(n.kind) || undefined,
        dot: area ? AREA_BG[area] : "bg-border",
        run: () => {
          c.select({ kind: "cards", ids: [n.id] });
          c.canvas.current?.focus(n.id);
        },
        ask: () => {
          c.select({ kind: "cards", ids: [n.id] });
          v.ask();
        },
      };
    });
  const copy = c.ws.assets.map((a): PaletteItem => ({ id: `copy-${a.id}`, group: "Copy", label: a.title || KIND_LABEL[a.kind], meta: KIND_LABEL[a.kind], run: () => c.select({ kind: "copy", id: a.id }) }));
  const gtms = c.ws.pages.map(
    (p): PaletteItem => ({
      id: `gtm-${p.id}`,
      group: "GTMs",
      label: p.id === c.ws.page ? `${p.name} (open)` : `Open GTM: ${p.name}`,
      meta: p.bet?.says || plural(p.cards, "card"),
      run: () => {
        if (p.id !== c.ws.page) void api.openPage(c.ws.product, p.id).then(c.reload, (e: unknown) => c.fail(messageOf(e)));
      },
    }),
  );
  // A fact shows the promise it proves, or says where its proof is.
  const facts = (c.offer?.claims ?? []).map((f): PaletteItem => {
    const card = [...c.proofs].find(([, list]) => list.some((x) => x.id === f.id))?.[0];
    return {
      id: `fact-${f.id}`,
      group: "Facts",
      label: f.text,
      meta: f.anchor?.raw.split("#")[0] ?? "no proof",
      run: () => (card ? c.select({ kind: "cards", ids: [card] }) : toast.show(f.anchor?.raw ?? "No proof in the code yet")),
    };
  });
  return [...cards, ...copy, ...gtms, ...facts, ...commands(c, v)];
}

