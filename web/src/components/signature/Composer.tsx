// The signature component: you write, the brief sits above, the checks sit beside.
// Approval is bound to the exact text; editing after approving resets it.

import { Check as CheckIcon, Copy, ExternalLink, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Check } from "@core/lint.ts";
import { gmailComposeUrl } from "@core/compose.ts";
import { lintMessage } from "@core/lint.ts";
import type { Note, Truth } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, type DetailWithChecks } from "@/lib/api";
import { cn } from "@/lib/utils";

type Props = {
  detail: DetailWithChecks;
  truth: Truth | null;
  onChange: (d: DetailWithChecks) => void;
};

export function Composer({ detail, truth, onChange }: Props) {
  const { card, draft } = detail;
  const [to, setTo] = useState(draft?.to ?? "");
  const [subject, setSubject] = useState(draft?.subject ?? "");
  const [body, setBody] = useState(draft?.body ?? "");
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const saveTimer = useRef<number | undefined>(undefined);

  // Approved only while the text on screen is exactly what the server approved.
  // The moment you type, the send buttons go away, before the save even lands.
  const approved =
    card.lane === "approved" && Boolean(draft?.approvedHash) && draft?.to === to && draft.subject === subject && draft.body === body;
  const sent = card.lane === "sent" || card.lane === "replied";

  // Checks run locally as you type, with the same code the server uses.
  const backed = [...(truth?.claims.map((c) => c.text) ?? []), card.summary, card.whyNow];
  const checks: Check[] = lintMessage(subject, body, { claimTexts: backed, avoid: truth?.voice.avoid ?? [], firstTouch: detail.history.length === 0 });

  const save = (next: { to: string; subject: string; body: string }) => {
    window.clearTimeout(saveTimer.current);
    setSaving("saving");
    saveTimer.current = window.setTimeout(() => {
      api
        .saveDraft(card.id, next)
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

  useEffect(() => () => window.clearTimeout(saveTimer.current), []);

  const edit = (patch: Partial<{ to: string; subject: string; body: string }>) => {
    const next = { to, subject, body, ...patch };
    setTo(next.to);
    setSubject(next.subject);
    setBody(next.body);
    save(next);
  };

  const insert = (note: Note) => {
    const el = bodyRef.current;
    const at = el?.selectionStart ?? body.length;
    const line = note.body.replace(/^"|"$/g, "");
    edit({ body: `${body.slice(0, at)}${at > 0 && !body.slice(0, at).endsWith("\n") ? " " : ""}${line}${body.slice(at)}` });
  };

  const approve = async () => {
    setBusy(true);
    setError(null);
    window.clearTimeout(saveTimer.current);
    try {
      await api.saveDraft(card.id, { to, subject, body });
      onChange(await api.approve(card.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const markSent = async () => {
    setBusy(true);
    try {
      onChange(await api.sent(card.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const failing = checks.filter((c) => !c.ok);
  const suggestions = detail.notes.filter((n) => n.author === "agent");
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex min-w-0 flex-col gap-6 lg:flex-row">
      <div className="min-w-0 flex-1 space-y-3">
        <label className="flex items-center gap-3">
          <span className="w-16 shrink-0 text-sm text-muted-foreground">To</span>
          <Input id="to" type="email" value={to} disabled={sent} placeholder="name@company.com" onChange={(e) => edit({ to: e.target.value })} />
        </label>
        <label className="flex items-center gap-3">
          <span className="w-16 shrink-0 text-sm text-muted-foreground">Subject</span>
          <Input id="subject" value={subject} disabled={sent} placeholder="Two to five plain words" onChange={(e) => edit({ subject: e.target.value })} />
        </label>
        <Textarea
          id="body"
          ref={bodyRef}
          value={body}
          disabled={sent}
          aria-label="Message"
          placeholder={truth?.plays.find((p) => p.id === card.play)?.cta ? `End on: ${truth.plays.find((p) => p.id === card.play)?.cta}` : "Write it the way you'd say it."}
          onChange={(e) => edit({ body: e.target.value })}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground" aria-live="polite">
            {sent ? `Sent ${draft?.sentAt ?? ""}` : approved ? "Approved: this exact text" : saving === "saving" ? "Saving…" : saving === "saved" ? "Saved" : " "}
          </span>
          {!sent && (
            <div className="flex flex-wrap items-center gap-2">
              {approved ? (
                <>
                  <Button
                    variant="outline"
                    onClick={() => {
                      void navigator.clipboard?.writeText(`${subject}\n\n${body}`).then(() => setCopied(true));
                    }}
                  >
                    <Copy /> {copied ? "Copied" : "Copy"}
                  </Button>
                  <Button variant="outline" render={<a href={gmailComposeUrl(to, subject, body)} target="_blank" rel="noreferrer" />} nativeButton={false}>
                    <ExternalLink /> Open in Gmail
                  </Button>
                  <Button onClick={() => void markSent()} disabled={busy}>
                    I sent it
                  </Button>
                </>
              ) : (
                <Button onClick={() => void approve()} disabled={busy || !body.trim()}>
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

      <aside className="min-w-0 space-y-5 lg:w-64 lg:shrink-0">
        <section aria-label="Checks">
          <h3 className="mb-2 text-sm font-medium text-foreground">
            Checks <span className="font-mono text-muted-foreground tabular-nums">{checks.length - failing.length}/{checks.length}</span>
          </h3>
          <ul className="divide-y divide-border rounded-md border border-border">
            {checks.map((c) => (
              <li key={c.id} className="flex items-start gap-2 px-3 py-2 text-sm" title={c.hint}>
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

        {suggestions.length > 0 && (
          <section aria-label="From agents">
            <h3 className="mb-2 text-sm font-medium text-foreground">From agents</h3>
            <ul className="space-y-2">
              {suggestions.map((n) => (
                <li key={n.id} className="rounded-md border border-border p-3 text-sm">
                  <p className="text-muted-foreground">{n.kind === "critique" ? "Critique" : n.kind === "suggestion" ? "Suggested line" : "Note"}</p>
                  <p className="mt-1 text-foreground">{n.body}</p>
                  {n.kind === "suggestion" && !sent && (
                    <Button variant="ghost" size="sm" className="mt-2 -ml-2" onClick={() => insert(n)}>
                      Insert at cursor
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-label="Phone preview" className={cn(!body && "hidden")}>
          <h3 className="mb-2 text-sm font-medium text-foreground">On a phone</h3>
          <div className="max-w-64 rounded-xl border border-border bg-surface p-3 text-sm whitespace-pre-wrap text-foreground">
            <p className="font-medium">{subject || "No subject"}</p>
            <p className="mt-2 line-clamp-6 text-muted-foreground">{body}</p>
          </div>
        </section>
      </aside>
    </div>
  );
}
