// Today on a branch: where its pipeline stands (people found to paid), then the first touches
// waiting on your yes, one at a time with their words above your reply, and what stands before them
// ranked by how many drafts each frees. Y says yes (the words are copied and their thread opens: you
// post it there; Tract never sends), E edits, S skips, X sets the person aside.

import { Check, ExternalLink } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { suggestPrediction } from "@core/branches.ts";
import { CHANNEL_DEFS } from "@core/channels.ts";
import { quoteDiff, quoteDiffWords, quoteFix } from "@core/firsttouch.ts";
import { isWebUrl, tagLinks } from "@core/ref.ts";
import { readyOf, type Today, type TodayBlocker, type TodayDraft } from "@core/today.ts";
import type { PageInfo } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useKeys } from "@/hooks/useKeys";
import { agoWords, api } from "@/lib/api";
import { holdDecision } from "@/lib/held";
import { cn } from "@/lib/utils";

// The pipeline as one strip, CI-run style: each stage's count, the one waiting on you marked.
export function PipelineStrip({ today, compact = false }: { today: Today; compact?: boolean }) {
  const c = today.counts;
  const sentYet = c.sent + c.replied + c.paid > 0;
  const stages: { label: string; n: number; of?: string; bar?: number; wait?: boolean }[] = [
    // This GTM's own finds: the board's Market section counts main's too, so it can read higher.
    { label: "Found by this GTM", n: c.found, ...(c.want ? { of: `/ ${c.want}`, bar: c.found / c.want } : {}) },
    { label: "Drafted", n: c.drafted, ...(c.found ? { bar: c.drafted / c.found } : {}) },
    { label: "Waiting on you", n: c.waiting, wait: c.waiting > 0 },
    // Before anything is sent, three zeros say nothing: the stages after it wait for the first send.
    ...(sentYet
      ? [
          { label: "Sent", n: c.sent },
          { label: "Replied", n: c.replied, ...(today.prediction?.of && /repl/i.test(today.prediction.says) ? { of: `/ ${predictedReplies(today.prediction.says) ?? today.prediction.of}` } : {}) },
          { label: "Paid", n: c.paid },
        ]
      : []),
  ];
  return (
    <section aria-label="Where this GTM is" className={cn("flex shrink-0 items-stretch border-b border-border bg-background", compact ? "gap-x-4 gap-y-2 overflow-x-auto px-4 py-3" : "px-4 py-2.5")}>
      {stages.map((s, i) => (
        <div key={s.label} className={cn(compact ? "shrink-0" : "min-w-0 flex-1 px-3.5 py-1", !compact && i > 0 && "border-s border-border")}>
          <p className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
            {s.wait && <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" />}
            {s.label}
          </p>
          <p className={cn("text-base font-medium whitespace-nowrap tabular-nums", s.wait && "text-warning-ink")}>
            {s.n}
            {s.of && <span className="ms-1 text-xs font-normal text-muted-foreground">{s.of}</span>}
          </p>
          {!compact && (
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-foreground" style={{ width: `${Math.min(100, Math.round((s.bar ?? 0) * 100))}%` }} />
            </div>
          )}
        </div>
      ))}
      {!sentYet && (
        <div className={cn(compact ? "shrink-0" : "min-w-0 flex-[2] border-s border-border px-3.5 py-1")}>
          <p className="text-xs whitespace-nowrap text-muted-foreground">Sent, replied, paid</p>
          <p className={cn("text-pretty", compact ? "text-base font-medium" : "text-sm")}>{compact ? "None yet" : today.prediction?.says ? `None yet. You predicted ${today.prediction.says.replace(/^[^:]*:\s*/, "")}.` : "None yet: they count from the first send."}</p>
        </div>
      )}
      {!compact && today.runs && (
        <div className="min-w-0 flex-[1.4] border-s border-border px-3.5 py-1">
          <p className="text-xs text-muted-foreground">Runs by itself</p>
          <p className="text-xs text-pretty">{today.runs}</p>
        </div>
      )}
    </section>
  );
}

// "6 of 20 reply" → 6.
const predictedReplies = (says: string): number | null => {
  const m = /(\d+)\s+of\s+\d+\s+repl/i.exec(says);
  return m ? Number(m[1]) : null;
};

const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return Boolean(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable));
};

export function useToday(product: string, page: string | null, refresh: unknown) {
  const [today, setToday] = useState<Today | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!page) return Promise.resolve();
    return api.today(product, page).then(
      (t) => {
        setToday(t);
        setError(null);
      },
      (e: Error) => setError(e.message),
    );
  }, [product, page]);
  useEffect(() => {
    void load();
  }, [load, refresh]);
  return { today: today && today.page === page ? today : null, error, reload: load };
}

export function TodayView({ product, today, offer, narrow = false, onReload }: { product: string; today: Today; offer: PageInfo["offer"] | null; narrow?: boolean; onReload: () => Promise<unknown> }) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const order = [...today.drafts.filter((d) => !skipped.includes(d.id)), ...skipped.flatMap((id) => today.drafts.filter((d) => d.id === id))];
  const [at, setAt] = useState<string | null>(null);
  const current = order.find((d) => d.id === at) ?? order[0] ?? null;
  const index = current ? order.indexOf(current) : -1;
  const ready = readyOf(today.drafts);
  // After Skip or a yes, the next draft takes focus: the button you pressed is gone with its card.
  const moved = useRef(false);
  const deckRef = useRef<HTMLDivElement>(null);
  const next = () => {
    const n = order[index + 1] ?? order.find((d) => d.id !== current?.id) ?? null;
    moved.current = true;
    setAt(n?.id ?? null);
  };
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    deckRef.current?.querySelector<HTMLElement>("article, [data-empty]")?.focus();
  }, [current?.id]);
  const skip = () => {
    if (!current) return;
    setSkipped((s) => [...s.filter((x) => x !== current.id), current.id]);
    next();
  };

  const deck = <div ref={deckRef}>{current ? (
    <DraftCard key={current.id} product={product} page={today.page} draft={current} index={index} total={order.length} narrow={narrow} blocker={blockerOf(current, today.blockers)} onSkip={skip} onDone={() => (next(), void onReload())} />
  ) : (
    <div data-empty tabIndex={-1} className="rounded-panel bg-background p-6 shadow-card outline-hidden focus-visible:ring-2 focus-visible:ring-selection">
      <p className="text-base font-medium">Nothing waits on you</p>
      <p className="mt-1 text-sm text-muted-foreground">{today.runs ?? "This GTM runs nothing by itself yet."}</p>
    </div>
  )}</div>;

  const blockers = today.blockers.length > 0 && <Blockers product={product} page={today.page} blockers={today.blockers} prediction={today.prediction} offer={offer} narrow={narrow} covered={!narrow && current !== null && blockerOf(current, today.blockers)?.kind === "prediction"} onDone={onReload} />;

  if (narrow)
    return (
      <div className="space-y-3 px-4 pt-3 pb-28">
        {blockers}
        {deck}
        {order.length > 1 && <p className="text-center text-xs text-muted-foreground">{order.length - index - 1} more after this</p>}
      </div>
    );

  return (
    <div className="canvas-fill h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1080px] items-start gap-5 px-6 py-6">
        <div className="min-w-0 flex-1">
          {deck}
          {order.length > 1 && (
            <div className="mt-4 flex flex-col items-center gap-2">
              <div className="flex gap-1.5" aria-hidden="true">
                {order.map((d) => (
                  <span key={d.id} className={cn("h-1.5 w-6 rounded-full", d.id === current?.id ? "bg-foreground" : d.held.length ? "bg-warning/30" : "bg-border")} />
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {ready} ready{ready < order.length ? ` · ${order.length - ready} wait on ${waitWords(today.blockers)}` : ""}
              </p>
            </div>
          )}
        </div>
        <aside className="w-96 shrink-0 space-y-3">
          {blockers}
          {today.lately.length > 0 && (
            <section aria-label="Lately" className="rounded-panel bg-background p-4 shadow-card">
              <h2 className="mb-2 text-sm font-medium">Lately</h2>
              <ul className="space-y-1.5">
                {today.lately.map((l) => (
                  <li key={l.at} className="flex items-baseline gap-2 text-sm">
                    <span className="w-16 shrink-0 text-xs text-muted-foreground">{agoWords(l.at)}</span>
                    <span className="min-w-0 flex-1">{l.status === "failed" ? `${l.did}: didn't finish` : l.status === "done" ? l.did : `${l.did}…`}</span>
                    {l.status === "done" && <span className="tabular-nums text-muted-foreground">{l.n ? `+${l.n}` : "none new"}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function DraftCard({ product, page, draft: d, index, total, narrow, blocker, onSkip, onDone }: { product: string; page: string; draft: TodayDraft; index: number; total: number; narrow: boolean; blocker: TodayBlocker | null; onSkip: () => void; onDone: () => void }) {
  // A quote that slipped from their words is put back in them before you read it: you see what
  // changed and can undo it. Nothing is saved until your yes.
  const [fixed] = useState(() => quoteFix(d.body, [d.quote]));
  const [body, setBody] = useState(fixed ?? d.body);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const dirty = body !== d.body;
  const held = d.held[0] ?? null;
  const fail = (e: Error) => (setBusy(false), setError(e.message));

  // The words go on the clipboard and their thread opens inside the click, before the yes lands,
  // so no popup blocker stops it; if the yes fails it closes again. They press Post there.
  const yes = () => {
    if (held || busy || !body.trim()) return;
    const url = CHANNEL_DEFS.post.deliveries({ to: "", subject: "", title: "", body: tagLinks(body, d.id) }, d.url)[0]?.url ?? d.url;
    if (!url || !isWebUrl(url)) return setError("Their post has no web link, so there's nowhere to open.");
    void navigator.clipboard?.writeText(tagLinks(body, d.id)).catch(() => undefined);
    const w = window.open("", "_blank");
    setBusy(true);
    setError(null);
    const words = d.suggested ? api.decideAsset(product, d.id, true) : null;
    const saved = (words ?? Promise.resolve(null)).then((a) => (dirty || !a ? api.saveAsset(product, d.id, { body }) : a));
    saved
      .then((a) => (d.approved && !dirty ? a : api.approveAsset(product, d.id, a.hash, undefined, a.reads)))
      .then(
        () => {
          if (w) {
            w.opener = null;
            w.location.href = url;
          }
          setBusy(false);
          setOpened(true);
        },
        (e: Error) => (w?.close(), fail(e)),
      );
  };
  const out = () => {
    setBusy(true);
    api.deliverAsset(product, d.id, "copied").then(() => (toast.show("Marked as out. Replies come back to this GTM."), onDone()), fail);
  };
  const wrong = () =>
    holdDecision(
      product,
      `wrong:${d.id}`,
      "Set aside",
      () => Promise.all([api.dismiss([d.signal], "Not the right person"), d.suggested ? api.decideAsset(product, d.id, false) : Promise.resolve(null)]),
      onDone,
      (e) => setError(e.message),
    );

  useKeys((e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || typing(e) || document.querySelector("[role=dialog]")) return;
    const k = e.key.toLowerCase();
    const whenOpened: Record<string, () => void> = { enter: out, y: out, n: onDone, s: onDone };
    const before: Record<string, () => void> = { y: yes, e: () => field.current?.focus(), s: onSkip, x: wrong };
    const act = (opened ? whenOpened : before)[k];
    if (!act) return;
    e.preventDefault();
    act();
  });

  const off = quoteDiff(body, [d.quote]);
  const was = fixed && body === fixed ? quoteDiff(d.body, [d.quote]) : null;
  return (
    <article tabIndex={-1} aria-label={`First touch ${index + 1} of ${total}`} className={cn("outline-hidden focus-visible:ring-2 focus-visible:ring-selection rounded-panel bg-background shadow-card", narrow ? "p-4" : "p-6")}>
      <header className="flex items-start gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 break-words">
          {[d.who, d.where, d.said && `found ${agoWords(d.said)}`].filter(Boolean).join(" · ")}
        </span>
        <span className="shrink-0 tabular-nums">
          {index + 1} of {total}
        </span>
      </header>
      <TheirWords quote={d.quote} url={d.url} />
      <p className="mt-4 mb-1.5 text-xs text-muted-foreground">{opened ? "What you're posting" : narrow ? "Your reply · tap to edit" : "Your reply · E to edit"}</p>
      <Textarea ref={field} aria-label="Your reply" value={body} readOnly={opened} rows={narrow ? 5 : 3} onChange={(e) => setBody(e.target.value)} className="min-h-0 bg-surface text-sm leading-relaxed" />
      {off && <p className="mt-1 text-xs text-warning-ink">{quoteDiffWords(off)}</p>}
      {was?.theirs && (
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-xs text-success-ink">
          <span>
            Put back in their words: “{was.theirs}” <span className="text-muted-foreground">(was “{was.quoted}”)</span>
          </span>
          <button type="button" onClick={() => setBody(d.body)} className="rounded-item text-muted-foreground underline outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
            Undo
          </button>
        </p>
      )}
      <ul aria-label="Checks" className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        {d.checks.map((c) => (c.id === "first_touch" && !c.ok && !c.hard && !off ? { ...c, ok: true } : c)).map((c) => (
          <li key={c.id + (c.community ?? "")} className={cn("flex items-center gap-1.5 text-xs", c.ok ? "text-muted-foreground" : "text-warning-ink")}>
            <span className={cn("flex size-3.5 items-center justify-center rounded-full text-background", c.ok ? "bg-success" : "bg-warning")} aria-hidden="true">
              {c.ok ? <Check className="size-2.5" strokeWidth={3} /> : "!"}
            </span>
            {checkWords(c)}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {opened ? (
        <div className="mt-5 space-y-2">
          <p className="text-sm">Their thread is open with your words copied. Paste and post it there. Did it go out?</p>
          <div className={cn("flex gap-2", narrow && "fixed inset-x-0 bottom-0 z-sheet border-t border-border bg-background px-4 pt-3 pb-6")}>
            <Button aria-keyshortcuts="Enter" className={cn(narrow && "flex-1")} onClick={out} disabled={busy}>
              Yes, it's out {!narrow && <Kbd>↵</Kbd>}
            </Button>
            <Button className={cn(narrow && "flex-1")} variant="secondary" onClick={onDone}>
              Not yet
            </Button>
          </div>
        </div>
      ) : held ? (
        <div className="mt-5 flex flex-wrap items-center gap-2 rounded-tile bg-surface p-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{blocker ? "One step before this can go" : "Can't go yet"}</p>
            <p className="text-xs text-pretty text-muted-foreground">{blocker ? blockerWords(blocker) : heldWords(held)}</p>
          </div>
          {blocker?.kind === "prediction" && !narrow ? (
            // Keeps the prediction as it reads beside the drafts. On a phone the form, just above, has its own.
            <Button type="submit" form={predictionForm(page)} aria-keyshortcuts="Enter">
              Keep it {!narrow && <Kbd>↵</Kbd>}
            </Button>
          ) : blocker?.kind === "rules" ? (
            <Button onClick={() => document.getElementById(ruleField(blocker.community))?.focus()}>Paste their rule</Button>
          ) : null}
          <Button aria-keyshortcuts="S" variant="secondary" onClick={onSkip}>
            Skip {!narrow && <Kbd>S</Kbd>}
          </Button>
        </div>
      ) : (
        <div className={cn("mt-5 flex items-center gap-2", narrow && "fixed inset-x-0 bottom-0 z-sheet border-t border-border bg-background px-4 pt-3 pb-6")}>
          {narrow ? (
            <>
              <Button className="flex-1" variant="secondary" onClick={onSkip}>
                Skip
              </Button>
              <Button className="flex-[2]" onClick={yes} disabled={busy}>
                <ExternalLink /> Yes, copy and open
              </Button>
            </>
          ) : (
            <>
              <Button aria-keyshortcuts="Y" onClick={yes} disabled={busy}>
                <ExternalLink /> Yes, copy and open {d.where || "their post"} <Kbd>Y</Kbd>
              </Button>
              <Button aria-keyshortcuts="E" variant="secondary" onClick={() => field.current?.focus()}>
                Edit <Kbd>E</Kbd>
              </Button>
              <Button aria-keyshortcuts="S" variant="secondary" onClick={onSkip}>
                Skip <Kbd>S</Kbd>
              </Button>
              <Button aria-keyshortcuts="X" variant="ghost" onClick={wrong}>
                Wrong person <Kbd>X</Kbd>
              </Button>
            </>
          )}
        </div>
      )}
    </article>
  );
}

// The key hint is for the eye; the button carries it as aria-keyshortcuts, so its name stays its words.
const Kbd = ({ children }: { children: string }) => <kbd aria-hidden="true" className="ms-1 rounded-item px-1 font-sans text-xs opacity-70 ring-1 ring-current/30">{children}</kbd>;

// Their words over your reply: long ones cut at QUOTE_CUT with a way to the rest, and their post a
// click away when it has a link.
const QUOTE_CUT = 320;
function TheirWords({ quote, url }: { quote: string; url: string | null }) {
  const [all, setAll] = useState(false);
  const words = quote.trim();
  const long = words.length > QUOTE_CUT;
  const shown = `“${long && !all ? `${words.slice(0, QUOTE_CUT).trimEnd()}…` : words}”`;
  return (
    <blockquote className="mt-3 text-lede leading-snug">
      {url ? (
        <a href={url} target="_blank" rel="noreferrer" className="outline-none hover:underline focus-visible:ring-2 focus-visible:ring-selection">
          {shown}
        </a>
      ) : (
        shown
      )}
      {long && (
        <button type="button" aria-expanded={all} onClick={() => setAll((x) => !x)} className="ms-2 rounded-item text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
          {all ? "Show less" : "Show all"}
        </button>
      )}
    </blockquote>
  );
}

// What the drafts that can't go yet wait on: "your prediction and 2 community rules".
const waitWords = (blockers: TodayBlocker[]): string => {
  const rules = blockers.filter((b) => b.kind === "rules").length;
  const parts = [...(blockers.some((b) => b.kind === "prediction") ? ["your prediction"] : []), ...(rules ? [`${rules} community ${rules === 1 ? "rule" : "rules"}`] : [])];
  return parts.join(" and ") || "a check";
};

const CHECK_WORDS: Record<string, string> = {
  first_touch: "Their words, one question, no link",
  branch_prediction: "Prediction",
  first_touch_cap: "Today's cap",
  own_community: "Not your own community",
  community_paused: "Community not paused",
};
const checkWords = (c: { id: string; label: string; ok: boolean; hard: boolean; value: string }) =>
  c.id === "community_rules" ? c.label : c.id === "first_touch" && !c.ok && !c.hard ? "Their words, not word for word" : (CHECK_WORDS[c.id] ?? c.label);
// What one blocker frees, for the draft it holds up: "Keep the prediction: 9 drafts are ready after".
const blockerWords = (b: TodayBlocker): string =>
  `${b.kind === "prediction" ? "Keep your prediction" : `Record ${b.label}'s rule on self-promotion`}, and ${b.drafts === 1 ? "this draft is" : `${b.drafts} drafts are`} free to go.`;
// The blocker that holds a draft up: its first held check, matched to the list beside the drafts.
const blockerOf = (d: TodayDraft, blockers: TodayBlocker[]): TodayBlocker | null => {
  const h = d.held[0];
  if (!h) return null;
  if (h.id === "branch_prediction") return blockers.find((b) => b.kind === "prediction") ?? null;
  if (h.id === "community_rules") return blockers.find((b) => b.kind === "rules" && (b.community === h.community || `${b.label}'s rules` === h.label)) ?? null;
  return null;
};
const predictionForm = (page: string) => `${page}-prediction`;
const ruleField = (community: string) => `rule-${community.replace(/[^a-z0-9]+/gi, "-")}`;
const heldWords = (c: { id: string; label: string; value: string }) =>
  c.id === "branch_prediction" ? "write the prediction first." : c.id === "community_rules" ? `${c.label.replace(/'s rules$/, "")}'s rules aren't recorded yet.` : `${c.label}: ${c.value}`;

// What stands before the drafts, most freed first: the prediction (pre-filled, Enter keeps it), then
// each community whose rule nobody has recorded (open it, paste it, Enter).
function Blockers({ product, page, blockers, prediction, offer, narrow, covered, onDone }: { product: string; page: string; blockers: TodayBlocker[]; prediction: Today["prediction"]; offer: PageInfo["offer"] | null; narrow: boolean; covered: boolean; onDone: () => Promise<unknown> }) {
  return (
    <section aria-label="Before these can go" className={cn("rounded-panel bg-background shadow-card", narrow ? "p-4" : "p-4")}>
      <h2 className="mb-3 text-sm font-medium">Before these can go</h2>
      <ol className="space-y-4">
        {blockers.map((b, i) => (
          <li key={b.kind === "rules" ? b.community : b.kind} className="flex gap-2.5">
            <span className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-xs", i === 0 ? "bg-foreground text-background" : "bg-muted text-muted-foreground")} aria-hidden="true">
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              {b.kind === "prediction" ? <PredictionStep product={product} page={page} offer={offer} prediction={prediction} drafts={b.drafts} first={i === 0 && !narrow} covered={covered} onDone={onDone} /> : <RuleStep product={product} blocker={b} onDone={onDone} />}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

// A visible label over its field, so a filled field still says what it holds.
function Field({ label, id, className, children }: { label: string; id: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("space-y-1", className)}>
      <label htmlFor={id} className="block text-xs text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

const frees = (n: number) => <span className="text-xs text-muted-foreground tabular-nums">Frees {n === 1 ? "1 draft" : `${n} drafts`}</span>;

// `covered`: the draft beside it carries the Keep it button, so the form doesn't show a second one.
function PredictionStep({ product, page, offer, drafts, first, covered, onDone }: { product: string; page: string; offer: PageInfo["offer"] | null; prediction: Today["prediction"]; drafts: number; first: boolean; covered: boolean; onDone: () => Promise<unknown> }) {
  const [start] = useState(() => (offer ? suggestPrediction(offer, new Date()) : null));
  const [says, setSays] = useState(start?.says ?? "");
  const [pass, setPass] = useState(start?.test.pass ?? "");
  const [by, setBy] = useState(start?.test.by ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = () => {
    if (!says.trim() || !pass.trim() || !by) return setError("Say what you expect, what counts as passing, and by when.");
    setBusy(true);
    api.writePrediction(product, page, { says: says.trim(), test: { by, pass: pass.trim() } }).then(
      () => (setBusy(false), toast.show("Prediction kept. Replies are checked against it."), void onDone()),
      (e: Error) => (setBusy(false), setError(e.message)),
    );
  };
  return (
    <form
      id={predictionForm(page)}
      aria-label="Your prediction"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="space-y-2"
    >
      <p className="text-sm">Your prediction</p>
      <Field label="You expect" id={`${page}-says`}>
        <Textarea
          id={`${page}-says`}
          autoFocus={first}
          value={says}
          maxLength={200}
          rows={2}
          placeholder="6 of 20 reply, 1 pays"
          onChange={(e) => setSays(e.target.value)}
          onKeyDown={(e) => {
            // Enter keeps it, as in a one-line field; Shift+Enter is a new line.
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              save();
            }
          }}
          className="min-h-0 py-2"
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Field label="Passes at" id={`${page}-pass`} className="min-w-40 flex-[3]">
          <Input id={`${page}-pass`} value={pass} maxLength={200} placeholder="1 paying homeowner" onChange={(e) => setPass(e.target.value)} />
        </Field>
        <Field label="By" id={`${page}-by`} className="min-w-36 flex-[2]">
          <Input id={`${page}-by`} type="date" value={by} onChange={(e) => setBy(e.target.value)} />
        </Field>
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="flex min-h-8 items-center justify-between">
        {frees(drafts)}
        {!covered && (
          <Button aria-keyshortcuts="Enter" size="sm" variant="secondary" type="submit" disabled={busy}>
            Keep it <Kbd>↵</Kbd>
          </Button>
        )}
      </div>
    </form>
  );
}

function RuleStep({ product, blocker: b, onDone }: { product: string; blocker: Extract<TodayBlocker, { kind: "rules" }>; onDone: () => Promise<unknown> }) {
  const [quote, setQuote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = () => {
    if (quote.trim().length < 10) return setError("Paste the rule as they wrote it.");
    setBusy(true);
    api.recordRule(product, { community: b.community, quote: quote.trim(), source: b.rules }).then(
      () => (setBusy(false), toast.show(`${b.label}'s rule recorded.`), void onDone()),
      (e: Error) => (setBusy(false), setError(e.message)),
    );
  };
  return (
    <form
      aria-label={`${b.label}'s rule`}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="space-y-1.5"
    >
      <p className="text-sm">{b.label}'s rule on self-promotion</p>
      <div className="flex flex-wrap gap-1.5">
        <a href={b.rules} target="_blank" rel="noreferrer" className="flex h-9 shrink-0 items-center gap-1 rounded-full bg-muted px-3 text-sm outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-selection">
          Open rules <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
        <Input
          id={ruleField(b.community)}
          aria-label={`Paste ${b.label}'s rule`}
          value={quote}
          placeholder="Paste it here"
          className="min-w-32 flex-1"
          onChange={(e) => setQuote(e.target.value)}
          onPaste={(e) => {
            // A paste is usually the whole rule: keep it in one go.
            const t = e.clipboardData.getData("text");
            if (t.trim().length >= 10) {
              e.preventDefault();
              setQuote(t.trim().slice(0, 2000));
            }
          }}
        />
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="flex items-center justify-between">
        {frees(b.drafts)}
        {quote.trim() && (
          <Button aria-keyshortcuts="Enter" size="sm" variant="secondary" type="submit" disabled={busy}>
            Record it <Kbd>↵</Kbd>
          </Button>
        )}
      </div>
    </form>
  );
}
