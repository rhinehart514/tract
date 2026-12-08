// One angle, every kind of customer (docs/explorations/go-wide.md, item 3): the person picks the kinds of
// customer and the channels, says the angle in a line, and Tract makes a frame per kind of customer with
// the angle drafted per channel inside it. One step, landing as the person's own drafts to read and approve;
// the toast's Undo takes all of it back. Tract never posts or sends any of it.

import { Plus } from "lucide-react";
import { useState } from "react";
import { siteOf, wideChoices, type WideFrame } from "@core/wide.ts";
import type { Workspace } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

type Row = { key: string; subject?: string; name: string; asks: string; on: boolean };
const START: WideFrame[] = ["x-post", "linkedin-post", "reddit-post"];

export function GoWide({ ws, open, onOpenChange, onDone, onError }: { ws: Workspace; open: boolean; onOpenChange: (o: boolean) => void; onDone: (frames: string[]) => void; onError: (m: string) => void }) {
  // The product's kinds of customer: its audiences, each with what it says about them as their everyday asks.
  const known = (): Row[] => ws.subjects.filter((s) => s.kind === "audience").map((s) => ({ key: s.id, subject: s.id, name: s.name, asks: s.about ?? "", on: false }));
  const [rows, setRows] = useState<Row[]>(known);
  const [angle, setAngle] = useState("");
  const [frames, setFrames] = useState<Set<WideFrame>>(new Set(START));
  const [site, setSite] = useState(() => siteOf(ws.assets.map((a) => `${a.body}\n${a.suggested?.body ?? ""}`)) ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picked = rows.filter((r) => r.on && r.name.trim());
  const pieces = picked.length * frames.size;
  const set = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const add = () => setRows((rs) => [...rs, { key: `new-${rs.length}-${Date.now()}`, name: "", asks: "", on: true }]);
  const go = () => {
    if (!angle.trim() || !picked.length || !frames.size || busy) return;
    setBusy(true);
    setError(null);
    api
      .goWide(ws.product, { angle: angle.trim(), customers: picked.map((r) => ({ ...(r.subject ? { subject: r.subject } : {}), name: r.name.trim(), asks: r.asks.trim() })), frames: [...frames], site: site.trim() || null })
      .then(
        (r) => {
          onOpenChange(false);
          onDone(r.frames);
          toast.show(r.said, {
            label: "Undo",
            run: () =>
              void api.undoWide(ws.product, r.step).then(
                (u) => (onDone([]), toast.show(u.said)),
                (e: Error) => onError(e.message),
              ),
          });
        },
        (e: Error) => setError(e.message),
      )
      .finally(() => setBusy(false));
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="One angle, every kind of customer" className="max-w-lg">
      <form
        className="space-y-5 overflow-y-auto p-5"
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
      >
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-foreground">The angle</span>
          <Input autoFocus aria-label="The angle" value={angle} placeholder="The owner's yes is the slow part" onChange={(e) => setAngle(e.target.value)} />
        </label>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground">Kinds of customer</legend>
          <p className="text-xs text-muted-foreground">Each gets its own frame, written from what they ask for every day.</p>
          <ul aria-label="Kinds of customer" className="divide-y divide-border rounded-panel ring-1 ring-border">
            {rows.map((r) => (
              <li key={r.key} className="space-y-1.5 px-3 py-2.5">
                <label className="flex items-center gap-2.5 text-sm text-foreground">
                  <input type="checkbox" className="size-4 accent-foreground" checked={r.on} aria-label={`Write for ${r.name || "this kind of customer"}`} onChange={() => set(r.key, { on: !r.on })} />
                  {r.subject ? <span className="min-w-0 flex-1 truncate">{r.name}</span> : <Input aria-label="Kind of customer" className="h-8 flex-1" value={r.name} placeholder="Home services" onChange={(e) => set(r.key, { name: e.target.value })} />}
                </label>
                {r.on && <Input aria-label={`What ${r.name || "they"} ask for every day`} className="h-8 text-xs" value={r.asks} placeholder="Change the hours, add a service area, swap the photos" onChange={(e) => set(r.key, { asks: e.target.value })} />}
              </li>
            ))}
            <li>
              <button type="button" onClick={add} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:underline">
                <Plus className="size-4" aria-hidden="true" />
                Add a kind of customer
              </button>
            </li>
          </ul>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground">Channels</legend>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Channels">
            {wideChoices().map((c) => {
              const on = frames.has(c.frame);
              return (
                <button
                  key={c.frame}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setFrames((s) => {
                      const n = new Set(s);
                      if (on) n.delete(c.frame);
                      else n.add(c.frame);
                      return n;
                    })
                  }
                  className={cn("h-7 rounded-full px-3 text-xs ring-1 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-selection", on ? "bg-foreground text-background ring-foreground" : "text-muted-foreground ring-border hover:text-foreground")}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-foreground">The link</span>
          <Input aria-label="The link" value={site} placeholder="https://" onChange={(e) => setSite(e.target.value)} />
          <span className="block text-xs text-muted-foreground">Each piece carries it with its own ref, so sign-ups add up per kind of customer.</span>
        </label>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy || !angle.trim() || !picked.length || !frames.size}>
            {pieces ? `Draft ${pieces} ${pieces === 1 ? "piece" : "pieces"}` : "Draft"}
          </Button>
          <span className="text-xs text-muted-foreground">Drafts only. You read and approve each, and post it yourself.</span>
        </div>
      </form>
    </Sheet>
  );
}
