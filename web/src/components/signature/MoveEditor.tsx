// You write the move; the channel decides the fields, checks and how you deliver it.
// Approval is bound to the exact text on screen: the moment you type, the delivery
// buttons go away until you approve again.

import { Check as CheckIcon, Copy, ExternalLink, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CHANNEL_DEFS } from "@channels/index.ts";
import type { Note, Truth } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, type Draft, type MoveWithChecks } from "@/lib/api";

export function MoveEditor({ detail, truth, onChange }: { detail: MoveWithChecks; truth: Truth | null; onChange: (d: MoveWithChecks) => void }) {
  const { move } = detail;
  const ch = CHANNEL_DEFS[move.channel];
  const [draft, setDraft] = useState<Draft>({ to: move.to, subject: move.subject, title: move.title, body: move.body });
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const done = move.status === "sent" || move.status === "closed";
  const approved = move.status === "approved" && move.to === draft.to && move.subject === draft.subject && move.title === draft.title && move.body === draft.body;

  const backed = [...(truth?.claims.map((c) => c.text) ?? []), ...detail.signals.flatMap((s) => [s.evidence, s.whyNow, s.title])];
  const checks = ch.checks(draft, { claimTexts: backed, avoid: truth?.voice.avoid ?? [], firstTouch: detail.history.filter((h) => h.channel === "email").length === 0 });
  const failing = checks.filter((c) => !c.ok);
  const lens = truth?.plays.find((p) => p.id === detail.signals[0]?.play);

  const edit = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    setCopied(false);
    window.clearTimeout(timer.current);
    setSaving("saving");
    timer.current = window.setTimeout(() => {
      api
        .saveMove(move.id, next)
        .then((d) => {
          setSaving("saved");
          setError(null);
          onChange(d);
        })
        .catch((e: Error) => {
          setSaving("idle");
          setError(e.message);
        });
    }, 450);
  };

  const run = async (fn: () => Promise<MoveWithChecks>) => {
    setBusy(true);
    setError(null);
    window.clearTimeout(timer.current);
    try {
      onChange(await fn());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const approve = () =>
    run(async () => {
      await api.saveMove(move.id, draft);
      return api.approve(move.id);
    });

  const insert = (n: Note) => {
    const at = bodyRef.current?.selectionStart ?? draft.body.length;
    const before = draft.body.slice(0, at);
    edit({ body: `${before}${before && !/\s$/.test(before) ? " " : ""}${n.body.replace(/^"|"$/g, "")}${draft.body.slice(at)}` });
  };

  const deliveries = ch.deliveries(draft, detail.signals[0]?.sourceUrl ?? null);
  const agentNotes = detail.notes.filter((n) => n.author === "agent");

  return (
    <div className="flex min-w-0 flex-col gap-6 lg:flex-row">
      <div className="min-w-0 flex-1 space-y-3">
        {ch.fields.to && (
          <label className="flex items-center gap-3">
            <span className="w-16 shrink-0 text-sm text-muted-foreground">To</span>
            <Input id="to" type="email" value={draft.to} disabled={done} placeholder="name@company.com" onChange={(e) => edit({ to: e.target.value })} />
          </label>
        )}
        {ch.fields.subject && (
          <label className="flex items-center gap-3">
            <span className="w-16 shrink-0 text-sm text-muted-foreground">Subject</span>
            <Input id="subject" value={draft.subject} disabled={done} placeholder="Two to five plain words" onChange={(e) => edit({ subject: e.target.value })} />
          </label>
        )}
        {ch.fields.title && (
          <label className="flex items-center gap-3">
            <span className="w-16 shrink-0 text-sm text-muted-foreground">Title</span>
            <Input id="title" value={draft.title} disabled={done} placeholder="The question it answers" onChange={(e) => edit({ title: e.target.value })} />
          </label>
        )}
        <Textarea
          id="body"
          ref={bodyRef}
          value={draft.body}
          disabled={done}
          aria-label={ch.label}
          className={move.channel === "page" ? "min-h-80 font-mono text-sm" : undefined}
          placeholder={lens?.cta && move.channel === "email" ? `End on: ${lens.cta}` : ch.placeholder}
          onChange={(e) => edit({ body: e.target.value })}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground" aria-live="polite">
            {done ? `Delivered ${move.sentAt ?? ""}` : approved ? "Approved: this exact text" : saving === "saving" ? "Saving…" : saving === "saved" ? "Saved" : " "}
          </span>
          {!done && (
            <div className="flex flex-wrap items-center gap-2">
              {move.channel === "note" ? (
                <Button disabled={busy || !draft.body.trim()} onClick={() => void run(async () => { await api.saveMove(move.id, draft); return api.delivered(move.id); })}>
                  Log it
                </Button>
              ) : approved ? (
                <>
                  <Button
                    variant="outline"
                    onClick={() => {
                      const text = [draft.title && `# ${draft.title}`, draft.subject, draft.body].filter(Boolean).join("\n\n");
                      void navigator.clipboard?.writeText(text).then(() => setCopied(true));
                    }}
                  >
                    <Copy /> {copied ? "Copied" : "Copy"}
                  </Button>
                  {deliveries
                    .filter((d) => d.url)
                    .map((d) => (
                      <Button key={d.label} variant="outline" render={<a href={d.url ?? "#"} target="_blank" rel="noreferrer" />} nativeButton={false}>
                        <ExternalLink /> {d.label}
                      </Button>
                    ))}
                  <Button disabled={busy} onClick={() => void run(() => api.delivered(move.id))}>
                    {move.channel === "page" ? "Save to gtm/outbox" : move.channel === "email" ? "I sent it" : "I posted it"}
                  </Button>
                </>
              ) : (
                <Button disabled={busy || !draft.body.trim()} onClick={() => void approve()}>
                  {busy ? "Approving…" : "Approve"}
                </Button>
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

      {move.channel !== "note" && (
        <aside className="min-w-0 space-y-5 lg:w-64 lg:shrink-0">
          <section aria-label="Checks">
            <h3 className="mb-2 text-sm font-medium text-foreground">
              Checks{" "}
              <span className="font-mono text-muted-foreground tabular-nums">
                {checks.length - failing.length}/{checks.length}
              </span>
            </h3>
            <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-surface shadow-tile ring-1 ring-border">
              {checks.map((c) => (
                <li key={c.id} className="flex items-start gap-2 px-3.5 py-2.5 text-sm" title={c.hint}>
                  {c.ok ? <CheckIcon className="mt-0.5 size-4 shrink-0 text-success" /> : <X className="mt-0.5 size-4 shrink-0 text-warning" />}
                  <span className="min-w-0 flex-1">
                    <span className="flex justify-between gap-2">
                      <span>{c.label}</span>
                      <span className="truncate font-mono text-muted-foreground tabular-nums">{c.value}</span>
                    </span>
                    {!c.ok && <span className="mt-0.5 block text-muted-foreground">{c.hint}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          {agentNotes.length > 0 && (
            <section aria-label="From agents">
              <h3 className="mb-2 text-sm font-medium text-foreground">From agents</h3>
              <ul className="space-y-2">
                {agentNotes.map((n) => (
                  <li key={n.id} className="rounded-2xl bg-surface p-3.5 text-sm shadow-tile ring-1 ring-border">
                    <p className="text-muted-foreground">{n.kind === "critique" ? "Critique" : n.kind === "suggestion" ? "Suggested line" : "Why this move"}</p>
                    <p className="mt-1 text-foreground">{n.body}</p>
                    {n.kind === "suggestion" && !done && (
                      <Button variant="ghost" size="sm" className="mt-2 -ml-2" onClick={() => insert(n)}>
                        Insert at cursor
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      )}
    </div>
  );
}
