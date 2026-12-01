// Appears when finds are selected: draft one frame for all of them, group them, or set them aside.
// The suggested move (from the selection's shape) is the primary button.

import { useState } from "react";
import type { ChannelId, ChannelInfo, Offer, Signal } from "@core/types.ts";
import { DISMISS_REASONS } from "@core/types.ts";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { suggestMove } from "@/lib/cluster";
import { ChannelGlyph } from "@/lib/visual";

export function SelectionBar({
  selected,
  channels,
  offers,
  onRespond,
  onClear,
  onChanged,
}: {
  selected: Signal[];
  channels: ChannelInfo[];
  offers: Record<string, Offer>;
  onRespond: (moveId: number) => void;
  onClear: () => void;
  onChanged: () => void;
}) {
  const [mode, setMode] = useState<"idle" | "tag" | "dismiss">("idle");
  const [theme, setTheme] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const products = new Set(selected.map((s) => s.product));
  const lens = offers[selected[0]?.product ?? ""]?.plays.find((p) => p.id === selected[0]?.play)?.move;
  const sug = suggestMove(selected, lens);
  const ordered = [...channels].sort((a, b) => Number(b.id === sug.channel) - Number(a.id === sug.channel));

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const respond = (channel: ChannelId) =>
    run(async () => {
      const d = await api.draft(
        selected.map((s) => s.id),
        channel,
      );
      onRespond(d.frame.id);
    });

  return (
    <div role="region" aria-label="Selection" className="w-fit max-w-4xl rounded-3xl bg-surface px-3 py-2.5 shadow-float ring-1 ring-border">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 pl-1 text-sm text-foreground">
          <span className="font-mono tabular-nums">{selected.length}</span>
        </span>
        {products.size > 1 ? (
          <span className="text-sm text-warning">Pick one product.</span>
        ) : mode === "tag" ? (
          <form
            className="flex flex-1 items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!theme.trim()) return;
              void run(async () => {
                await api.tag(
                  selected.map((s) => s.id),
                  [theme],
                );
                setTheme("");
                setMode("idle");
                onChanged();
              });
            }}
          >
            <Input id="theme" autoFocus placeholder="Name this group" value={theme} onChange={(e) => setTheme(e.target.value)} />
            <Button type="submit" size="sm" disabled={busy || !theme.trim()}>
              Save
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setMode("idle")}>
              Cancel
            </Button>
          </form>
        ) : mode === "dismiss" ? (
          <>
            {DISMISS_REASONS.map((r) => (
              <Button
                key={r}
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await api.dismiss(
                      selected.map((s) => s.id),
                      r,
                    );
                    onClear();
                    onChanged();
                  })
                }
              >
                {r}
              </Button>
            ))}
            <Button variant="ghost" size="sm" onClick={() => setMode("idle")}>
              Cancel
            </Button>
          </>
        ) : (
          <>
            {ordered.map((c, i) =>
              i === 0 ? (
                <Button key={c.id} size="sm" disabled={busy} title={sug.why} onClick={() => void respond(c.id)}>
                  <ChannelGlyph channel={c.id} /> {c.verb}
                </Button>
              ) : (
                <Button key={c.id} variant="secondary" size="icon" aria-label={c.label} title={c.label} disabled={busy} onClick={() => void respond(c.id)}>
                  <ChannelGlyph channel={c.id} />
                </Button>
              ),
            )}
            <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
            <Button variant="ghost" size="sm" onClick={() => setMode("tag")}>
              Group
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setMode("dismiss")}>
              Not for us
            </Button>
            <Button variant="ghost" size="icon" aria-label="Clear selection" onClick={onClear}>
              <X />
            </Button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
