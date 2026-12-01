// WorkspaceLayout: the card list on the left, the active card on the right.
// j / k move through the list, Esc closes the card.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Card, Lane, State, Truth } from "@core/types.ts";
import { CardRow } from "@/components/patterns/CardRow";
import { EmptyState } from "@/components/patterns/EmptyState";
import { SectionLabel } from "@/components/patterns/SectionLabel";
import { api, type DetailWithChecks } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CardPane } from "./CardPane";

const GROUPS: { lane: Lane; label: string }[] = [
  { lane: "replied", label: "Replies" },
  { lane: "approved", label: "Approved, not sent" },
  { lane: "writing", label: "Writing" },
  { lane: "found", label: "Found" },
  { lane: "sent", label: "Sent, waiting" },
];

export function QueueView({
  state,
  product,
  truths,
  onRefresh,
}: {
  state: State;
  product: string | null;
  truths: Record<string, Truth>;
  onRefresh: () => void;
}) {
  const cards = useMemo(() => state.cards.filter((c) => !product || c.product === product), [state.cards, product]);
  const ordered = useMemo(() => GROUPS.flatMap((g) => cards.filter((c) => c.lane === g.lane)), [cards]);
  const [selected, setSelected] = useState<number | null>(null);
  const [detail, setDetail] = useState<DetailWithChecks | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback((id: number) => {
    setLoading(true);
    setError(null);
    api
      .card(id)
      .then(setDetail)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const select = useCallback(
    (id: number | null) => {
      setSelected(id);
      setDetail(null);
      if (id !== null) load(id);
    },
    [load],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable]")) return;
      if (e.key === "Escape") select(null);
      if (e.key !== "j" && e.key !== "k") return;
      const i = ordered.findIndex((c) => c.id === selected);
      const next = ordered[Math.max(0, Math.min(ordered.length - 1, i + (e.key === "j" ? 1 : -1)))];
      if (next) select(next.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ordered, selected, select]);

  const onChange = (d: DetailWithChecks) => {
    setDetail(d);
    onRefresh();
  };

  const versions = useMemo(() => Object.fromEntries(state.products.map((p) => [p.id, p.truthVersion])), [state.products]);
  const isStale = (c: Card) => (c.lane === "found" || c.lane === "writing" || c.lane === "approved") && versions[c.product] !== undefined && c.truthVersion !== versions[c.product];
  const closed = cards.filter((c) => c.lane === "closed").length;

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <nav aria-label="Cards" className={cn("min-h-0 w-full min-w-0 overflow-x-hidden overflow-y-auto border-r border-border md:w-96 md:shrink-0", selected !== null && "hidden md:block")}>
        {ordered.length === 0 ? (
          <EmptyState title={closed ? "Nothing waiting. Everything here is decided." : "No cards yet. Run Find, or have an agent add signals through the MCP."} />
        ) : (
          GROUPS.map((g) => {
            const list = cards.filter((c) => c.lane === g.lane);
            if (!list.length) return null;
            return (
              <section key={g.lane} aria-label={g.label}>
                <SectionLabel count={list.length}>{g.label}</SectionLabel>
                <div className="divide-y divide-border">
                  {list.map((c) => (
                    <CardRow key={c.id} card={c} selected={c.id === selected} stale={isStale(c)} showProduct={!product} onSelect={() => select(c.id)} />
                  ))}
                </div>
              </section>
            );
          })
        )}
        {closed > 0 && <p className="px-4 py-4 text-sm text-muted-foreground">{closed} closed, kept for learning.</p>}
      </nav>

      <main className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto", selected === null && "hidden md:block")}>
        {selected === null ? (
          <EmptyState title={ordered.length ? "Pick a card. j and k move through the list." : "Cards land here when Find or an agent spots something."} />
        ) : (
          <CardPane
            detail={detail}
            truth={detail ? (truths[detail.card.product] ?? null) : null}
            loading={loading}
            error={error}
            onRetry={() => load(selected)}
            onChange={onChange}
            onBack={() => select(null)}
          />
        )}
      </main>
    </div>
  );
}
