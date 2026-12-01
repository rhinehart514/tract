// Writing a frame: fields per channel, a live preview, and the same checks the
// server enforces. Approval is bound to the exact text: the moment you type,
// the send buttons go away. When you cut a phrase, gtm offers to make it a rule.

import { Check as CheckIcon, ExternalLink, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Delivery } from "@core/channels.ts";
import { CHANNEL_DEFS } from "@core/channels.ts";
import { checkFrame } from "@core/checks.ts";
import type { ActionBatch, FrameDetail, Offer } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ago, api, type Draft } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ChannelPreview } from "./ChannelPreview";

export function FrameEditor({ detail, offer, batch, onChange }: { detail: FrameDetail; offer: Offer | null; batch: ActionBatch | null; onChange: () => void }) {
  const { frame } = detail;
  const ch = CHANNEL_DEFS[frame.channel];
  const [draft, setDraft] = useState<Draft>({ to: frame.to, subject: frame.subject, title: frame.title, body: frame.body });
  const [audience, setAudience] = useState(frame.audience);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const [showPassing, setShowPassing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [override, setOverride] = useState("");
  const [cut, setCut] = useState<string[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const saved = useRef<Draft>(draft);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const out = frame.status === "live" || frame.status === "archived";
  const pending = batch?.state === "approved" ? batch.items.find((i) => i.frameId === frame.id && i.state === "pending") : undefined;
  const ready = Boolean(pending) && frame.approvedHash !== null && frame.to === draft.to && frame.subject === draft.subject && frame.title === draft.title && frame.body === draft.body;

  useEffect(() => {
    if (!ready || !batch) return;
    let live = true;
    api
      .deliveries(batch.id, frame.id)
      .then((d) => live && setDeliveries(d))
      .catch(() => live && setDeliveries([]));
    return () => {
      live = false;
    };
  }, [ready, batch, frame.id]);

  const evidence = detail.signals.flatMap((s) => [s.evidence, s.whyNow, s.title]);
  const verdict = offer ? checkFrame(draft, { channel: frame.channel, audience, claims: offer.claims, rules: offer.rules, evidence, firstTouch: detail.timeline.every((t) => t.kind !== "touch") }) : null;
  const hardFails = verdict?.blocking.filter((c) => !c.id.startsWith("claims_")) ?? [];
  const claimFails = verdict?.blocking.filter((c) => c.id.startsWith("claims_")) ?? [];

  const save = (next: Draft, nextAudience = audience) => {
    window.clearTimeout(timer.current);
    setSaving("saving");
    timer.current = window.setTimeout(() => {
      const before = saved.current.body;
      api
        .edit(frame.id, { ...next, audience: nextAudience })
        .then(() => {
          setSaving("saved");
          setError(null);
          saved.current = next;
          onChange();
          return before && next.body.length < before.length ? api.removed(before, next.body) : [];
        })
        .then((phrases) => setCut((c) => [...new Set([...phrases, ...c])].slice(0, 3)))
        .catch((e: Error) => {
          setSaving("idle");
          setError(e.message);
        });
    }, 500);
  };

  const edit = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    save(next);
  };

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    window.clearTimeout(timer.current);
    try {
      await fn();
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const approve = () =>
    run(async () => {
      await api.edit(frame.id, { ...draft, audience });
      await api.approve(frame.id, hardFails.length ? override : undefined);
    });

  const field = (key: keyof Draft, label: string, placeholder: string) => (
    <label className="flex items-center gap-3">
      <span className="w-16 shrink-0 text-sm text-muted-foreground">{label}</span>
      <Input id={key} value={draft[key]} disabled={out} placeholder={placeholder} onChange={(e) => edit({ [key]: e.target.value })} />
    </label>
  );

  return (
    <div className="flex min-w-0 flex-col gap-6 xl:flex-row">
      <div className="min-w-0 flex-1 space-y-3">
        {offer && offer.audiences.length > 1 && (
          <label className="flex items-center gap-3">
            <span className="w-16 shrink-0 text-sm text-muted-foreground">For</span>
            <select
              id="audience"
              value={audience}
              disabled={out}
              onChange={(e) => {
                setAudience(e.target.value);
                save(draft, e.target.value);
              }}
              className="h-10 w-full min-w-0 rounded-xl bg-surface px-3 text-sm text-foreground shadow-tile ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              {offer.audiences.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.who}
                </option>
              ))}
            </select>
          </label>
        )}
        {ch.fields.to && field("to", "To", "name@company.com")}
        {ch.fields.subject && field("subject", "Subject", "Two to five plain words")}
        {ch.fields.title && field("title", frame.channel === "hero" ? "Headline" : "Title", frame.channel === "hero" ? "Ten words or fewer" : "The question it answers")}
        <Textarea id="body" value={draft.body} disabled={out} aria-label={ch.label} className={frame.channel === "page" ? "min-h-72" : undefined} placeholder={ch.placeholder} onChange={(e) => edit({ body: e.target.value })} />

        {cut.length > 0 && !out && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-muted/60 px-3 py-2 text-sm">
            <span className="text-muted-foreground">You cut</span>
            {cut.map((p) => (
              <span key={p} className="flex items-center gap-1">
                <span className="font-medium text-foreground">"{p}"</span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    void run(async () => {
                      await api.commitRule(frame.product, { scope: "global", kind: "avoid", value: p });
                      setCut((c) => c.filter((x) => x !== p));
                    })
                  }
                >
                  Always avoid
                </Button>
              </span>
            ))}
            <Button variant="ghost" size="sm" onClick={() => setCut([])}>
              Just here
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground" aria-live="polite">
            {frame.status === "live" ? `Out ${ago(frame.sentAt ?? "")} ago` : ready ? "Approved" : saving === "saving" ? "Saving…" : saving === "saved" ? "Saved" : " "}
          </span>
          {!out && (
            <div className="flex flex-wrap items-center gap-2">
              {ready && batch ? (
                <>
                  {deliveries
                    .filter((d) => d.url)
                    .map((d) => (
                      <Button key={d.label} variant="outline" render={<a href={d.url ?? "#"} target="_blank" rel="noreferrer" />} nativeButton={false}>
                        <ExternalLink /> {d.label}
                      </Button>
                    ))}
                  <Button disabled={busy} onClick={() => void run(() => api.sendItem(batch.id, frame.id))}>
                    {ch.adapter === "repo" ? "Write to repo" : frame.channel === "email" ? "I sent it" : frame.channel === "note" ? "Log it" : "I posted it"}
                  </Button>
                </>
              ) : (
                <>
                  {hardFails.length > 0 && claimFails.length === 0 && (
                    <Input id="override" className="h-9 w-56" placeholder="Override reason" value={override} onChange={(e) => setOverride(e.target.value)} />
                  )}
                  <Button disabled={busy || (frame.channel !== "note" && !draft.body.trim()) || claimFails.length > 0 || (hardFails.length > 0 && !override.trim())} onClick={() => void approve()}>
                    {busy ? "Approving…" : "Approve"}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>

      <aside className="min-w-0 space-y-5 xl:w-80 xl:shrink-0">
        {offer && frame.channel !== "note" && <ChannelPreview channel={frame.channel} draft={draft} claims={offer.claims} name={offer.name} />}
        {verdict && verdict.checks.length > 0 && (
          <section aria-label="Checks">
            <h3 className="mb-2 text-sm font-medium text-foreground">
              Checks <span className="font-mono text-muted-foreground tabular-nums">{verdict.checks.filter((c) => c.ok).length}/{verdict.checks.length}</span>
            </h3>
            <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-surface shadow-tile ring-1 ring-border">
              {verdict.checks
                .filter((c) => !c.ok || showPassing)
                .map((c) => (
                <li key={c.id} className="flex items-start gap-2 px-3.5 py-2.5 text-sm" title={c.hint}>
                  {c.ok ? <CheckIcon className="mt-0.5 size-4 shrink-0 text-success" /> : <X className={cn("mt-0.5 size-4 shrink-0", c.hard ? "text-destructive" : "text-warning")} />}
                  <span className="min-w-0 flex-1">
                    <span className="flex justify-between gap-2">
                      <span>{c.label}</span>
                      <span className="truncate font-mono text-muted-foreground tabular-nums">{c.value}</span>
                    </span>
                    {!c.ok && <span className="mt-0.5 block text-muted-foreground">{c.hint}</span>}
                  </span>
                </li>
              ))}
              {verdict.checks.some((c) => c.ok) && (
                <li>
                  <button type="button" onClick={() => setShowPassing((v) => !v)} className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-sm text-muted-foreground transition-colors duration-150 hover:bg-muted">
                    <CheckIcon className="size-4 shrink-0 text-success" />
                    {showPassing ? "Hide passing" : `${verdict.checks.filter((c) => c.ok).length} pass`}
                  </button>
                </li>
              )}
            </ul>
          </section>
        )}
        {detail.notes.filter((x) => x.author === "agent").length > 0 && (
          <section aria-label="Agent">
            <h3 className="mb-2 text-sm font-medium text-foreground">Agent</h3>
            <ul className="space-y-2">
              {detail.notes
                .filter((x) => x.author === "agent")
                .map((x) => (
                  <li key={x.id} className="rounded-2xl bg-surface p-3.5 text-sm shadow-tile ring-1 ring-border">
                    <p className="text-muted-foreground">{x.kind === "critique" ? "Feedback" : x.kind === "suggestion" ? "Try" : "Why"}</p>
                    <p className="mt-1 text-foreground">{x.body}</p>
                  </li>
                ))}
            </ul>
          </section>
        )}
      </aside>
    </div>
  );
}
