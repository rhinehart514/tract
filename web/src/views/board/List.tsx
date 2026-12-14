// A card's list: the board holds the workflow, the rows live in Postgres. In the card's panel, the
// list is a few words (how many, new this week), the rule for what belongs on it, and the switch
// that has Claude fill it on a schedule. The rows open as a table in a sheet, however many there are.
// Claude only finds and saves; the person drops what doesn't belong, and nothing is ever sent.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Search } from "lucide-react";
import { useState } from "react";
import { countShort, STAGE_WORDS, stageOf, type Every, type ListInfo } from "@core/lists.ts";
import type { ArchNode } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { ago, agoWords, api } from "@/lib/api";
import { keys } from "@/lib/queries";
import { cn } from "@/lib/utils";

// The list's size in a few words, for a card's face and its panel.
export const listWords = (l: ListInfo | undefined): string | null => (l && l.total > 0 ? `${countShort(l.total)}${l.week ? ` · +${countShort(l.week)} this week` : ""}` : null);

const RUN_WORDS: Record<NonNullable<ListInfo["last"]>["status"], string> = { open: "Waiting for Claude", running: "Claude is filling it", done: "Last filled", failed: "Last run failed" };

export function ListSection({ product, node, list, measured, onRule, onOpen, onChanged }: { product: string; node: ArchNode; list: ListInfo | undefined; measured: boolean; onRule: (find: string) => void; onOpen: () => void; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const job = list?.job ?? null;
  const stage = stageOf(node, list, measured);
  const act = (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    work()
      .then(onChanged, (e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  const setJob = (on: boolean, every: Every) => act(() => api.setJob(product, node.id, { on, every }));
  const words = listWords(list);
  const last = list?.last;
  const ruled = Boolean(node.find?.trim());
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-foreground tabular-nums">{words ?? "Empty"}</span>
        <span className={cn("rounded-full px-2 py-px text-xs ring-1", stage === "running" ? "text-claude ring-claude/40" : "text-muted-foreground ring-border")}>{STAGE_WORDS[stage]}</span>
      </div>
      <label className="block space-y-1">
        <span className="text-xs text-muted-foreground">What belongs on it</span>
        <Input
          key={node.find ?? ""}
          defaultValue={node.find ?? ""}
          placeholder="Who or what, and where to look"
          maxLength={300}
          onBlur={(e) => {
            const v = e.currentTarget.value.trim();
            if (v !== (node.find ?? "")) onRule(v);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </label>
      {/* Each control shows once it can do something: Claude fills it once there's a rule, how often
          once it's on, and the buttons once there's a list to open or a rule to fill from. */}
      {ruled && (
        <div className="flex min-h-8 items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm text-foreground">
            <Switch checked={job?.on ?? false} disabled={busy} onCheckedChange={(on) => setJob(on, job?.every ?? "day")} aria-label="Claude fills it" />
            Claude fills it
          </label>
          {job?.on && (
            <SegmentedControl
              label="How often"
              value={job.every}
              onValueChange={(v) => setJob(true, v)}
              options={[
                { value: "day", label: "Daily" },
                { value: "week", label: "Weekly" },
              ]}
            />
          )}
        </div>
      )}
      {last && (
        <p className={cn("text-xs text-pretty", last.status === "failed" ? "text-destructive" : "text-muted-foreground")}>
          {RUN_WORDS[last.status]} {last.status === "done" || last.status === "failed" ? agoWords(last.at) : ""}
          {last.said && last.status !== "running" ? `: ${last.said}` : ""}
          {last.status === "failed" ? `${last.said ? "" : ", and Claude didn't say why"}${/[.!?]$/.test(last.said ?? "") ? " " : ". "}${ruled ? "Fill it now to try again." : "Say what belongs on it, then fill it again."}` : ""}
        </p>
      )}
      {(Boolean(list?.total) || ruled) && (
        <div className="flex flex-wrap gap-1.5">
          {Boolean(list?.total) && (
            <Button size="sm" variant="secondary" onClick={onOpen}>
              Open the list
            </Button>
          )}
          {ruled && (
            <Button size="sm" variant="ghost" className={cn(!list?.total && "-ml-3.5")} disabled={busy || last?.status === "running" || last?.status === "open"} onClick={() => act(() => api.fill(product, node.id))}>
              Fill it now
            </Button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

const PAGE = 100;

// Every row, newest first, a hundred at a time: search, open the source, drop what doesn't belong.
export function ListSheet({ product, node, open, onOpenChange, running }: { product: string; node: ArchNode | null; open: boolean; onOpenChange: (open: boolean) => void; running: boolean }) {
  const qc = useQueryClient();
  const card = node?.id ?? "";
  const rows = useQuery({ queryKey: keys.list(product, card), queryFn: () => api.listRows(product, card), enabled: open && Boolean(card), refetchInterval: open && running ? 5000 : false });
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [dropped, setDropped] = useState(false);
  const all = rows.data ?? [];
  const words = q.trim().toLowerCase();
  const hits = all.filter((r) => r.dropped === dropped && (!words || `${r.title} ${r.source} ${r.url ?? ""}`.toLowerCase().includes(words)));
  const kept = all.filter((r) => !r.dropped).length;
  const toggle = (id: number, drop: boolean) =>
    (drop ? api.dismiss([id], "Doesn't belong on the list") : api.reopen(id)).then(() => {
      void qc.invalidateQueries({ queryKey: keys.list(product, card) });
      void qc.invalidateQueries({ queryKey: keys.workspace(product) });
    });
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={node ? `${node.label} · ${countShort(kept)}` : "List"} className="max-w-3xl">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5">
        <label className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={q} onChange={(e) => (setQ(e.target.value), setShown(PAGE))} placeholder="Search the list" aria-label="Search the list" className="pl-8" />
        </label>
        <SegmentedControl
          label="Which rows"
          value={dropped ? "dropped" : "kept"}
          onValueChange={(v) => (setDropped(v === "dropped"), setShown(PAGE))}
          options={[
            { value: "kept", label: `On it · ${countShort(kept)}` },
            { value: "dropped", label: `Dropped · ${countShort(all.length - kept)}` },
          ]}
        />
        {running && (
          <span className="flex items-center gap-1.5 text-xs text-claude">
            <span className="size-1.5 animate-pulse rounded-full bg-claude" aria-hidden="true" />
            Claude is adding to it
          </span>
        )}
      </div>
      <div className="min-h-0 flex-1 scroll-pt-9 overflow-y-auto overscroll-contain">
        {rows.isPending ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">Reading the list…</p>
        ) : hits.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">{words ? "Nothing matches." : dropped ? "Nothing dropped." : "Nothing on it yet."}</p>
        ) : (
          <table className="w-full table-fixed text-left text-sm">
            <thead className="sticky top-0 bg-background text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th className="px-4 py-2 font-normal">Name</th>
                <th className="hidden w-44 px-2 py-2 font-normal sm:table-cell">From</th>
                <th className="w-14 px-2 py-2 text-right font-normal">Fit</th>
                <th className="w-16 px-2 py-2 text-right font-normal">Added</th>
                <th className="w-28 px-4 py-2"><span className="sr-only">Drop or put back</span></th>
              </tr>
            </thead>
            <tbody>
              {hits.slice(0, shown).map((r) => (
                <tr key={r.id} className="group border-b border-border/60 hover:bg-muted/40">
                  <td className="px-4 py-2">
                    {r.url ? (
                      <a href={r.url} target="_blank" rel="noreferrer noopener" className="flex items-center gap-1.5 truncate text-foreground hover:underline">
                        <span className="truncate">{r.title}</span>
                        <ExternalLink className="size-3 shrink-0 opacity-0 group-hover:opacity-60" aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="block truncate text-foreground">{r.title}</span>
                    )}
                  </td>
                  <td className="hidden truncate px-2 py-2 text-muted-foreground sm:table-cell">{r.source}</td>
                  <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{r.strength}</td>
                  <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{ago(r.at)}</td>
                  <td className="px-4 py-1.5 text-right">
                    <Button size="sm" variant="ghost" className="h-7" onClick={() => void toggle(r.id, !r.dropped)}>
                      {r.dropped ? "Put back" : "Drop"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {hits.length > shown && (
          <div className="px-4 py-3">
            <Button size="sm" variant="ghost" onClick={() => setShown((n) => n + PAGE)}>
              Show {Math.min(PAGE, hits.length - shown)} more of {countShort(hits.length - shown)}
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
