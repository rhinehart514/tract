// Words that go out (hero, pricing, a page, the changelog, a post, an email): edit them in
// place, take or leave Claude's version, approve the exact words, then publish them into a file
// in the repo or send them yourself (Gmail drafts, or copy and post). Tract never sends. The
// words live in the .tract file, so every change is a git diff. A swap or cut you make by hand
// can become a rule, so the next draft makes it too.

import { Check, Copy, FileText, Trash2 } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { unquote } from "@core/claimtext.ts";
import { tagLinks } from "@core/channels.ts";
import { ASSET_KIND_LABEL as KIND_LABEL, type AgentRequest, type Asset, type AssetKind } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { agoWords, cn, freeId, messageOf } from "@/lib/utils";
import { Offers, useDraft, type Draft } from "./useDraft";

export { KIND_LABEL };
export const ADD_KINDS: AssetKind[] = ["hero", "page", "post", "pricing", "email", "changelog"];
export const newAssetId = (kind: AssetKind, card: string | null, taken: Set<string>): string => freeId(`${kind}${card ? `-${card}` : ""}`.slice(0, 50), taken);

const TITLE_LABEL: Record<AssetKind, string | null> = { hero: "Headline", pricing: "Heading", page: "Title", post: null, email: "Subject", changelog: null };
// Checks a person may vouch for with a second click; everything else hard must be fixed.
const VOUCH: Record<string, string | undefined> = { names_known: "the names in it", claims_reworded: "the reworded facts", claims_contradict: "it doesn't contradict a fact", facts_on_paper: "it's really built" };
// Posts and emails are sent by the person; everything else publishes into a repo file.
const sends = (k: AssetKind): boolean => k === "post" || k === "email";
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const GMAIL = "Put it in Gmail drafts";

// Where publishing writes it when no file is named yet: a value you can change.
const slug = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
const defaultFile = (a: Pick<Asset, "kind" | "title" | "file">): string => {
  if (a.file) return a.file;
  if (a.kind === "changelog") return "CHANGELOG.md";
  return a.kind === "page" ? `content/${slug(a.title) || "page"}.md` : `content/${a.kind}.md`;
};

type Tone = "quiet" | "warn" | "ok";
const TONE: Record<Tone, string> = { quiet: "text-muted-foreground", warn: "text-warning", ok: "text-success" };

// Where copy stands, in one phrase. `untrue`: it's out, but a fact in it no longer holds.
export const assetState = (a: Asset, untrue = false): { text: string; tone: Tone } => {
  if (untrue && (a.delivered || a.published)) return { text: "Out, but a fact in it is no longer true", tone: "warn" };
  if (a.delivered) return { text: a.delivered.via === "gmail" ? "Sent through Gmail drafts" : "Sent", tone: "ok" };
  if (a.suggested) return { text: "Claude suggests new words", tone: "warn" };
  if (a.published) return a.published.hash === a.hash ? { text: `Published to ${a.published.file}`, tone: "ok" } : { text: "Changed since you published", tone: "warn" };
  if (a.approved) return { text: sends(a.kind) ? "Approved, not sent" : "Approved, not published", tone: "ok" };
  return { text: a.body.trim() ? "Draft" : "Empty", tone: "quiet" };
};

// A piece of copy as it sits on the board, under its card.
export function AssetChip({ asset, open, untrue, results, onOpen }: { asset: Asset; open: boolean; untrue: boolean; results: string | null; onOpen: () => void }) {
  const st = assetState(asset, untrue);
  return (
    <button type="button" onClick={onOpen} aria-pressed={open} className={cn("flex w-full items-start gap-2.5 rounded-tile bg-background px-3 py-2 text-left ring-1 ring-border transition-colors duration-150 outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/60", open && "ring-2 ring-foreground")}>
      <FileText aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-foreground">{asset.title || asset.body.split("\n")[0] || KIND_LABEL[asset.kind]}</span>
        <span className={cn("block text-xs", untrue ? "line-clamp-2" : "truncate", TONE[st.tone])}>
          {KIND_LABEL[asset.kind]} · {st.text}
          {results && <span className="text-muted-foreground tabular-nums"> · {results}</span>}
        </span>
      </span>
    </button>
  );
}

export type AssetProps = {
  product: string;
  asset: Asset;
  // The card it belongs to, and what that card's live page says now: copy shouldn't promise past it.
  cardLabel: string | null;
  live: { url: string; title: string; description: string } | null;
  untrue: boolean;
  // What came back by ref for these words, in one line: "12 visits · 2 sign-ups · $295 since Dec 6".
  results: string | null;
  // This product's requests to Claude: its meaning check and the Gmail draft show from these.
  requests: AgentRequest[];
  onAsk: (instruction: string, asked: string) => void;
  onChanged: () => void;
  onDeleted: () => void;
};

const writeAsk = (p: AssetProps): string =>
  [
    `Write the ${KIND_LABEL[p.asset.kind].toLowerCase()} "${p.asset.id}"${p.cardLabel ? ` for the card "${p.cardLabel}"` : ""}.`,
    `Call get_assets to read what's there now, get_offer for the facts as worded, and get_signals for what buyers actually said.`,
    p.live ? `The live page (${p.live.url}) says right now: "${p.live.title}" / "${p.live.description}". Don't promise anything it and the facts don't back.` : "",
    `Every price must match a fact or the offer exactly; if a Stripe connector is available, check the live price there and say if they differ.`,
    `Then call suggest_asset with asset_id "${p.asset.id}" and the finished words: plain, specific, true to the facts, in the buyers' words where they fit. Say in why what you changed and what it's grounded in.`,
  ]
    .filter(Boolean)
    .join(" ");

export function AssetPanel(p: AssetProps) {
  const d = useDraft(p.product, p.asset, p.onChanged);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const sent = Boolean(d.saved.delivered);
  const st = assetState(d.saved, p.untrue);
  const asking = p.requests.some((r) => (r.status === "running" || r.status === "open") && r.instruction.includes(`"${p.asset.id}"`));
  return (
    <div className="space-y-6 pb-2">
      <p className="text-sm text-muted-foreground">
        {KIND_LABEL[p.asset.kind]}
        {p.cardLabel ? ` for “${unquote(p.cardLabel)}”` : ""} · <span className={TONE[st.tone]}>{d.dirty ? "Saving…" : st.text}</span>
        {d.saved.published && <span> · {agoWords(d.saved.published.on)}</span>}
      </p>
      {p.results && <p className="-mt-4 text-sm text-foreground tabular-nums">{p.results}</p>}
      <Suggestion d={d} />
      <Words d={d} kind={p.asset.kind} sent={sent} asking={asking} onWrite={() => p.onAsk(writeAsk(p), `Write the ${KIND_LABEL[p.asset.kind].toLowerCase()} for me`)} />
      <Offers d={d} product={p.product} />
      <section aria-label="Checks" className="space-y-2">
        <h3 className="text-sm font-medium">Before it goes out</h3>
        <Failing d={d} />
      </section>
      {sent ? (
        <p className="flex items-center gap-1.5 text-sm text-success">
          <Check className="size-4" /> {st.text} {d.saved.delivered && agoWords(d.saved.delivered.on)}.
        </p>
      ) : (
        <section aria-label={sends(p.asset.kind) ? "Approve and send" : "Approve and publish"} className="space-y-3">
          <Approve d={d} product={p.product} kind={p.asset.kind} />
          {sends(p.asset.kind) ? <Send d={d} p={p} /> : <Publish d={d} product={p.product} />}
        </section>
      )}
      {d.error && (
        <p role="alert" className="text-sm text-destructive">
          {d.error}
        </p>
      )}
      {!sent && (
        <Button variant="ghost" size="sm" className="-ml-3 text-destructive hover:text-destructive" onBlur={() => setConfirmDelete(false)} onClick={() => (confirmDelete ? void api.deleteAsset(p.product, p.asset.id).then(p.onDeleted, (e: unknown) => d.setError(messageOf(e))) : setConfirmDelete(true))}>
          <Trash2 /> {confirmDelete ? "Yes, delete this copy" : "Delete this copy"}
        </Button>
      )}
    </div>
  );
}

function Suggestion({ d }: { d: Draft }) {
  const s = d.saved.suggested;
  if (!s) return null;
  return (
    <section aria-label="Claude's suggestion" className="space-y-3 rounded-panel bg-surface p-4 ring-1 ring-border">
      <p className="text-sm font-medium text-foreground">Suggested edit</p>
      {s.why && <p className="max-w-[65ch] text-sm text-muted-foreground">{s.why}</p>}
      {s.stale && <p className="text-sm text-warning">Written before your last edit. Accepting replaces your newer words.</p>}
      <div className="space-y-1 border-l-2 border-border pl-3 text-sm whitespace-pre-wrap text-foreground">
        {s.title && <p className="font-medium">{s.title}</p>}
        <p>{s.body}</p>
      </div>
      <div className="flex gap-1.5">
        <Button size="sm" variant="outline" onClick={() => d.decide(true)}>
          Accept
        </Button>
        <Button size="sm" variant="ghost" onClick={() => d.decide(false)}>
          Reject
        </Button>
      </div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function Words({ d, kind, sent, asking, onWrite }: { d: Draft; kind: AssetKind; sent: boolean; asking: boolean; onWrite: () => void }) {
  const titleLabel = TITLE_LABEL[kind];
  const writeLabel = d.body.trim() ? "Ask Claude to rewrite it" : "Ask Claude to write it";
  return (
    <section aria-label="The words" className="space-y-3">
      {kind === "email" && (
        <Field label="To">
          <Input type="email" value={d.to} disabled={sent} placeholder="name@company.com" aria-invalid={d.to.trim() !== "" && !EMAIL.test(d.to.trim()) ? true : undefined} onChange={(e) => d.edit({ to: e.target.value })} />
        </Field>
      )}
      {titleLabel && (
        <Field label={titleLabel}>
          <Input value={d.title} maxLength={300} disabled={sent} onChange={(e) => d.edit({ title: e.target.value })} />
        </Field>
      )}
      <Field label={kind === "email" ? "Body" : "Words"}>
        <Textarea value={d.body} disabled={sent} className="min-h-48" placeholder={asking ? "Claude is writing…" : "Write it here, or ask Claude for a first version."} onChange={(e) => d.edit({ body: e.target.value })} />
      </Field>
      {!sent && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={asking} onClick={onWrite}>
            {asking ? "Claude is writing…" : writeLabel}
          </Button>
          <span className="text-sm text-muted-foreground" aria-live="polite">
            {d.status === "saved" ? "Saved to the .tract file" : ""}
          </span>
        </div>
      )}
    </section>
  );
}

function Failing({ d }: { d: Draft }) {
  if (!d.verdict) return <p className="text-sm text-muted-foreground">Checking…</p>;
  if (d.failing.length === 0) return <p className="text-sm text-muted-foreground">Passes the word checks.</p>;
  return (
    <ul className="space-y-2">
      {d.failing.map((c) => (
        <li key={c.id} className="text-sm">
          <span className={c.hard ? "text-destructive" : "text-warning"}>{c.label}</span>
          <span className="text-muted-foreground">
            {" "}
            · {c.value}. {c.hint}
          </span>
        </li>
      ))}
    </ul>
  );
}

// Approve binds to the exact words (and an email's recipient). Soft checks take a second click
// naming what you vouch for; a word or length limit takes a reason; a fact the code doesn't back never.
// What stands between the words and an approval.
const gates = (d: Draft, kind: AssetKind) => {
  const hard = d.failing.filter((c) => c.hard);
  // A fact the code doesn't back can't be approved past; a word or length limit can, with a reason.
  const factsBlock = hard.some((c) => c.id.startsWith("claims_"));
  const vouch = d.failing.flatMap((c) => (!c.hard && VOUCH[c.id] ? [VOUCH[c.id] ?? ""] : []));
  return { factsBlock, needsReason: hard.length > 0 && !factsBlock && d.body.trim() !== "", vouch, noTo: kind === "email" && !EMAIL.test(d.to.trim()) };
};

function Approve({ d, product, kind }: { d: Draft; product: string; kind: AssetKind }) {
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  if (d.approved)
    return (
      <p className="flex items-center gap-1.5 text-sm text-success">
        <Check className="size-4" /> Approved. Changing a word takes it back.
      </p>
    );
  const { factsBlock, needsReason, vouch, noTo } = gates(d, kind);
  const approve = () => {
    setConfirming(vouch.length > 0 && !confirming);
    if (vouch.length > 0 && !confirming) return;
    d.act(api.approveAsset(product, d.saved.id, d.saved.hash, needsReason ? reason.trim() : undefined));
  };
  const label = needsReason ? "Approve anyway" : "Approve";
  return (
    <div className="space-y-2">
      {needsReason && (
        <Field label="Approve past the limit because…">
          <Input value={reason} maxLength={300} placeholder="It's long on purpose" onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}
      <Button disabled={d.dirty || !d.body.trim() || factsBlock || (needsReason && !reason.trim()) || !d.verdict || noTo} onClick={approve} onBlur={() => setConfirming(false)}>
        {confirming ? "Yes, approve these words" : label}
      </Button>
      {factsBlock && <p className="text-sm text-muted-foreground">Fix the facts in red first.</p>}
      {noTo && <p className="text-sm text-muted-foreground">Add who it goes to.</p>}
      {confirming && <p className="text-sm text-muted-foreground">You're saying you checked: {vouch.join("; ")}.</p>}
    </div>
  );
}

const tagged = (d: Draft, text: string): string => (d.approved ? tagLinks(text, d.saved.id) : text);

function CopyText({ d }: { d: Draft }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    // Approved words leave with their ref on every link, so what comes back lands here.
    navigator.clipboard.writeText(tagged(d, [d.title, d.body].filter((x) => x.trim()).join("\n\n"))).then(
      () => setCopied(true),
      (e: unknown) => d.setError(`Couldn't copy: ${messageOf(e)}`),
    );
  return (
    <Button variant="outline" disabled={!d.body.trim()} onClick={() => void copy()} onBlur={() => setCopied(false)}>
      <Copy /> {copied ? "Copied" : "Copy text"}
    </Button>
  );
}

// Posts and emails: Claude puts an approved email into your Gmail drafts (once Gmail confirms
// it's marked sent), or you copy the words, post them, and say so.
// The request that puts an email in Gmail drafts: in flight, failed, or confirmed by Gmail.
const gmailOf = (requests: AgentRequest[], id: string) => {
  const mine = requests.filter((r) => r.asked === GMAIL && r.selection.includes(`asset:${id}`));
  return { pending: mine.some((r) => r.status === "open" || r.status === "running"), failed: mine.find((r) => r.status === "failed"), confirmed: mine.some((r) => r.status === "done" && r.steps.includes("Draft saved in Gmail")) };
};

// Gmail confirmed the draft: mark the email sent.
function useGmailConfirmed(d: Draft, product: string, confirmed: boolean) {
  const deliver = useEffectEvent(() => d.act(api.deliverAsset(product, d.saved.id, "gmail")));
  const ready = confirmed && !d.saved.delivered && Boolean(d.saved.approved);
  useEffect(() => {
    if (ready) deliver();
  }, [ready]);
}

function Send({ d, p }: { d: Draft; p: AssetProps }) {
  const [sure, setSure] = useState(false);
  const { pending, failed, confirmed } = gmailOf(p.requests, p.asset.id);
  const email = p.asset.kind === "email";
  const { saved } = d;
  useGmailConfirmed(d, p.product, confirmed);
  const did = email ? "I sent it" : "I posted it";
  const gmailLabel = failed ? "Try Gmail again" : GMAIL;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {email && (
          <Button disabled={!d.approved || pending} onClick={() => d.act(api.gmailAsset(p.product, saved.id).then(() => saved))}>
            {pending ? "Putting it in Gmail…" : gmailLabel}
          </Button>
        )}
        <CopyText d={d} />
        <Button variant={sure ? "default" : "ghost"} disabled={!d.approved} onClick={() => (sure ? d.act(api.deliverAsset(p.product, saved.id, "copied")) : setSure(true))} onBlur={() => setSure(false)}>
          {sure ? `Yes, ${did}` : did}
        </Button>
      </div>
      {failed && !pending && <p className="text-sm text-destructive">{failed.response || "Claude couldn't put it in Gmail."}</p>}
      {!d.approved && <p className="text-sm text-muted-foreground">Approve it first.</p>}
    </div>
  );
}

// Hero, pricing, pages and the changelog publish into a repo file: the path as typed, saved in the
// same click. A file that holds words Tract didn't write takes a separate, explicit yes to replace.
function Publish({ d, product }: { d: Draft; product: string }) {
  const [file, setFile] = useState(defaultFile(d.saved));
  const [sure, setSure] = useState(false);
  const [clash, setClash] = useState<string | null>(null);
  const target = file.trim();
  const keepFile = () => (target === (d.saved.file ?? "") ? Promise.resolve(d.saved) : api.saveAsset(product, d.saved.id, { file: target }));
  const publish = (replace: boolean) => {
    setSure(false);
    keepFile()
      .then(() => api.publishAsset(product, d.saved.id, replace))
      .then(
        (a) => {
          setClash(null);
          d.act(Promise.resolve(a));
        },
        (e: unknown) => (e instanceof ApiError && e.code === "file_changed" ? setClash(e.message) : d.setError(messageOf(e))),
      );
  };
  return (
    <>
      <Field label="Publish to this file in the repo">
        <Input value={file} placeholder={defaultFile({ ...d.saved, file: null })} onChange={(e) => setFile(e.target.value)} onBlur={() => target && target !== (d.saved.file ?? "") && d.act(keepFile())} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button variant={sure ? "default" : "outline"} disabled={!d.approved || !target || d.dirty} onClick={() => (sure ? publish(false) : setSure(true))} onBlur={() => setSure(false)}>
          {sure ? `Yes, write it to ${target}` : "Publish"}
        </Button>
        <CopyText d={d} />
      </div>
      {!target && d.approved && <p className="text-sm text-muted-foreground">Name the file to publish to.</p>}
      {clash && (
        <div role="alert" className="space-y-2 rounded-panel bg-warning/10 p-3 text-sm">
          <p className="text-foreground">{clash}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => publish(true)}>
              Replace {d.saved.file}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setClash(null)}>
              Keep the file as it is
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
