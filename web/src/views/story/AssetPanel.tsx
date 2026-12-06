// Words that go out (hero, pricing, a page, the changelog, a post, an email): edit them in
// place, take or leave Claude's version, approve the exact words, then publish them into a
// file in the repo or send them yourself (Gmail drafts, or copy and post). Tract never sends.
// The words live in the .tract file, so every change is a git diff. A swap or cut you make
// by hand can become a rule, so the next draft makes it too.

import { Check, Copy, ExternalLink, FileText, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Verdict } from "@core/checks.ts";
import { removedPhrases, swappedPhrases } from "@core/edits.ts";
import type { AgentRequest, Asset, AssetKind } from "@core/types.ts";
import { gmailComposeUrl } from "@core/compose.ts";
import { tagLinks } from "@core/ref.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { agoWords, api, ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { unquote } from "@core/claimtext.ts";
import { Cost } from "@/views/AgentThread";

export const KIND_LABEL: Record<AssetKind, string> = { hero: "Homepage hero", pricing: "Pricing", page: "Page", post: "Post", email: "Email", changelog: "Changelog" };
const TITLE_LABEL: Record<AssetKind, string | null> = { hero: "Headline", pricing: "Heading", page: "Title", post: null, email: "Subject", changelog: null };
// Checks a person may vouch for with a second click; everything else hard must be fixed.
const VOUCH: Record<string, string> = { names_known: "the names in it", claims_reworded: "the reworded facts", claims_contradict: "it doesn't contradict a fact", facts_on_paper: "it's really built" };

// Posts and emails are sent by the person; everything else publishes into a repo file.
const SENT: ReadonlySet<AssetKind> = new Set(["post", "email"]);
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Where publishing writes it when no file is named yet: a value you can change.
const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
export const defaultFile = (a: Pick<Asset, "kind" | "title" | "file">): string =>
  a.file ?? (a.kind === "changelog" ? "CHANGELOG.md" : a.kind === "page" ? `content/${slug(a.title) || "page"}.md` : `content/${a.kind}.md`);

// Where an asset stands, in one phrase. `untrue`: it's out, but a fact in it no longer holds.
export const assetState = (a: Asset, untrue = false): { text: string; tone: "quiet" | "warn" | "ok" } =>
  untrue && (a.delivered || a.published)
    ? { text: "Out, but a fact in it is no longer true", tone: "warn" }
    : a.delivered
    ? { text: a.delivered.via === "gmail" ? "Sent through Gmail drafts" : "Sent", tone: "ok" }
    : a.suggested
    ? { text: "Claude suggests new words", tone: "warn" }
    : a.published && a.published.hash !== a.hash
      ? { text: "Changed since you published", tone: "warn" }
      : a.published
        ? { text: `Published to ${a.published.file}`, tone: "ok" }
        : a.approved
          ? { text: SENT.has(a.kind) ? "Approved, not sent" : "Approved, not published", tone: "ok" }
          : !a.body.trim()
            ? { text: "Empty", tone: "quiet" }
            : { text: "Draft", tone: "quiet" };

// A piece of copy as it sits on the board, under its card.
// untrue: an open alert says a fact in these words is no longer true.
// results: what came back by ref, in one quiet line ("31 visits · $98"); nothing when nothing did.
export function AssetChip({ asset, open, untrue = false, results = null, onOpen }: { asset: Asset; open: boolean; untrue?: boolean; results?: string | null; onOpen: () => void }) {
  const st = assetState(asset, untrue);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-pressed={open}
      className={cn("flex w-full items-start gap-2.5 rounded-tile bg-background px-3 py-2 text-left ring-1 ring-border transition-colors duration-150 outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/60", open && "ring-2 ring-foreground")}
    >
      <FileText aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-foreground">{asset.title || asset.body.split("\n")[0] || KIND_LABEL[asset.kind]}</span>
        <span className={cn("block text-xs", untrue ? "line-clamp-2" : "truncate", st.tone === "warn" ? "text-warning" : st.tone === "ok" ? "text-success" : "text-muted-foreground")}>
          {KIND_LABEL[asset.kind]} · {st.text}
          {results && <span className="text-muted-foreground tabular-nums"> · {results}</span>}
        </span>
      </span>
    </button>
  );
}

export function AssetPanel({
  product,
  asset,
  cards,
  asking,
  live,
  untrue = false,
  results = null,
  requests,
  onAsk,
  onChanged,
  onDeleted,
}: {
  product: string;
  asset: Asset;
  cards: { id: string; label: string }[];
  // Claude is working on a request about this copy.
  asking: boolean;
  // What the card's live page says now, if it has one: copy shouldn't promise past it.
  live: { url: string; title: string; description: string } | null;
  // An open alert says a fact in these words is no longer true.
  untrue?: boolean;
  // What came back by ref for these words, in one line: "12 visits · 2 sign-ups · $295 since Dec 6".
  results?: string | null;
  // This product's requests to Claude: its meaning check and the Gmail draft show from these.
  requests: AgentRequest[];
  onAsk: (instruction: string, asked: string) => void;
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const [title, setTitle] = useState(asset.title);
  const [body, setBody] = useState(asset.body);
  const [file, setFile] = useState(SENT.has(asset.kind) ? "" : defaultFile(asset));
  const [to, setTo] = useState(asset.to ?? "");
  const [reason, setReason] = useState("");
  const [saved, setSaved] = useState<Asset>(asset);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const [offers, setOffers] = useState<{ cuts: string[]; swaps: { from: string; to: string }[] }>({ cuts: [], swaps: [] });
  const [confirm, setConfirm] = useState<"approve" | "publish" | "delete" | null>(null);
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  // The words as last saved, to see what you cut or swapped since.
  const [baseline, setBaseline] = useState(asset.body);

  // A suggestion Claude adds while this is open, or one you accept, shows here without a reload.
  const [seen, setSeen] = useState(asset);
  if (asset !== seen) {
    setSeen(asset);
    if (status !== "saving" && (asset.hash !== saved.hash || JSON.stringify(asset.suggested) !== JSON.stringify(saved.suggested))) {
      setSaved(asset);
      if (asset.hash !== saved.hash) {
        setTitle(asset.title);
        setBody(asset.body);
        setBaseline(asset.body);
      }
    }
  }

  const loadVerdict = () =>
    api.assets(product).then(
      (all) => setVerdict(all.find((a) => a.id === asset.id)?.verdict ?? null),
      (e: Error) => setError(e.message),
    );
  useEffect(() => {
    let live = true;
    api.assets(product).then(
      (all) => live && setVerdict(all.find((a) => a.id === asset.id)?.verdict ?? null),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
      window.clearTimeout(timer.current);
    };
  }, [product, asset.id]);

  // Edits in quick succession (headline, then body) go out as one save, never dropping one.
  const pending = useRef<{ title?: string; body?: string; file?: string | null; to?: string | null }>({});
  const save = (change: { title?: string; body?: string; file?: string | null; to?: string | null }, now = false) => {
    window.clearTimeout(timer.current);
    pending.current = { ...pending.current, ...change };
    setStatus("saving");
    const run = () => {
      const patch = pending.current;
      pending.current = {};
      return api.saveAsset(product, asset.id, patch).then(
        (a) => {
          setSaved(a);
          setStatus("saved");
          setError(null);
          // What you cut or swapped by hand, offered as a rule for next time.
          if (patch.body !== undefined) {
            const swaps = swappedPhrases(baseline, patch.body);
            const cuts = removedPhrases(baseline, patch.body).filter((c) => c.split(/\s+/).length >= 2 && !swaps.some((s) => s.from === c));
            setBaseline(patch.body);
            if (swaps.length || cuts.length) setOffers((o) => ({ cuts: [...new Set([...cuts, ...o.cuts])].slice(0, 3), swaps: [...swaps, ...o.swaps].slice(0, 3) }));
          }
          onChanged();
          void loadVerdict();
        },
        (e: Error) => {
          setStatus("idle");
          setError(e.message);
        },
      );
    };
    if (now) void run();
    else timer.current = window.setTimeout(() => void run(), 600);
  };

  const act = (work: Promise<Asset>, after?: (a: Asset) => void) =>
    work.then(
      (a) => {
        setSaved(a);
        setError(null);
        after?.(a);
        onChanged();
        void loadVerdict();
      },
      (e: Error) => setError(e.message),
    );

  const decide = (accept: boolean) =>
    act(api.decideAsset(product, asset.id, accept), (a) => {
      setTitle(a.title);
      setBody(a.body);
      setBaseline(a.body);
    });

  const rule = (value: string, kind: "avoid" | "replace", drop: () => void) =>
    api.commitRule(product, { scope: "global", kind, value }).then(drop, (e: Error) => setError(e.message));

  const dirty = status === "saving" || title !== saved.title || body !== saved.body || to !== (saved.to ?? "");
  const approved = Boolean(saved.approved) && !dirty;
  const sent = Boolean(saved.delivered);
  const sends = SENT.has(asset.kind);
  const failing = verdict?.checks.filter((c) => !c.ok) ?? [];
  const hard = failing.filter((c) => c.hard);
  // A fact the code doesn't back can't be approved past; a word or length limit can, with a reason.
  const factsBlock = hard.some((c) => c.id.startsWith("claims_"));
  const needsReason = hard.length > 0 && !factsBlock && body.trim() !== "";
  const [meaning, setMeaning] = useState<{ backed: boolean; for: string } | null>(null);
  const backedNow = meaning?.backed && meaning.for === body.slice(0, 1600);
  const vouch = failing.filter((c) => !c.hard && VOUCH[c.id]).map((c) => VOUCH[c.id] ?? "");
  const st = assetState(saved, untrue);
  const titleLabel = TITLE_LABEL[asset.kind];
  const cardLabel = cards.find((c) => c.id === saved.card)?.label;

  const approve = () => {
    // A fresh "All backed." from Claude covers what the word checks can't read.
    if (vouch.length && !backedNow && confirm !== "approve") return setConfirm("approve");
    setConfirm(null);
    void act(api.approveAsset(product, asset.id, saved.hash, needsReason ? reason.trim() : undefined));
  };

  // Sending: Claude puts an approved email into your Gmail drafts (once Gmail confirms, it's sent),
  // or you copy the words, post them, and say so.
  const gmail = requests.find((r) => r.asked === "Put it in Gmail drafts" && r.selection.includes(`asset:${asset.id}`) && (r.status === "open" || r.status === "running"));
  const toGmail = () => act(api.gmailAsset(product, asset.id).then(() => saved));
  const [sentConfirm, setSentConfirm] = useState(false);
  const markSent = () => (sentConfirm ? void act(api.deliverAsset(product, asset.id, "copied")) : setSentConfirm(true));
  // Gmail confirmed the draft: mark it sent.
  const confirmed = requests.find((r) => r.asked === "Put it in Gmail drafts" && r.selection.includes(`asset:${asset.id}`) && r.status === "done" && r.steps.includes("Draft saved in Gmail"));
  const failed = requests.find((r) => r.asked === "Put it in Gmail drafts" && r.selection.includes(`asset:${asset.id}`) && r.status === "failed");
  useEffect(() => {
    if (!confirmed || saved.delivered || !saved.approved) return;
    api.deliverAsset(product, asset.id, "gmail").then(
      (a) => {
        setSaved(a);
        onChanged();
      },
      (e: Error) => setError(e.message),
    );
  }, [confirmed, saved.delivered, saved.approved, product, asset.id, onChanged]);
  // The file holds words Tract didn't write: replacing it is a separate, explicit yes.
  const [clash, setClash] = useState<string | null>(null);
  // Publishing writes to the path as typed: it's saved first when it differs, in the same click.
  const target = file.trim();
  const publish = (replace = false) => {
    if (!replace && confirm !== "publish") return setConfirm("publish");
    setConfirm(null);
    (target === (saved.file ?? "") ? Promise.resolve(saved) : api.saveAsset(product, asset.id, { file: target }))
      .then((a) => {
        setSaved(a);
        return api.publishAsset(product, asset.id, replace);
      })
      .then(
      (a) => {
        setSaved(a);
        setClash(null);
        setError(null);
        onChanged();
      },
      (e: Error) => (e instanceof ApiError && e.code === "file_changed" ? setClash(e.message) : setError(e.message)),
    );
  };
  const remove = () => {
    if (confirm !== "delete") return setConfirm("delete");
    api.deleteAsset(product, asset.id).then(onDeleted, (e: Error) => setError(e.message));
  };
  // Approved words leave with their ref on every link, so what comes back lands here.
  const out = (text: string) => (approved ? tagLinks(text, asset.id) : text);
  const copy = () =>
    navigator.clipboard.writeText(out([title, body].filter((x) => x.trim()).join("\n\n"))).then(
      () => setCopied(true),
      (e: Error) => setError(`Couldn't copy: ${e.message}`),
    );
  const askClaude = () =>
    onAsk(
      [
        `Write the ${KIND_LABEL[asset.kind].toLowerCase()} "${asset.id}"${cardLabel ? ` for the card "${cardLabel}"` : ""}.`,
        `Call get_assets to read what's there now, get_offer for the facts as worded, and get_signals for what buyers actually said.`,
        live ? `The live page (${live.url}) says right now: "${live.title}" / "${live.description}". Don't promise anything it and the facts don't back.` : "",
        `Every price must match a fact or the offer exactly; if a Stripe connector is available, check the live price there and say if they differ.`,
        `Then call suggest_asset with asset_id "${asset.id}" and the finished words: plain, specific, true to the facts, in the buyers' words where they fit. Say in why what you changed and what it's grounded in.`,
      ]
        .filter(Boolean)
        .join(" "),
      `Write the ${KIND_LABEL[asset.kind].toLowerCase()} for me`,
    );

  return (
    <div className="space-y-6 pb-2">
      <p className="text-sm text-muted-foreground">
        {KIND_LABEL[asset.kind]}
        {cardLabel ? ` for “${unquote(cardLabel)}”` : ""} ·{" "}
        <span className={cn(st.tone === "warn" ? "text-warning" : st.tone === "ok" ? "text-success" : undefined)}>{dirty ? "Saving…" : st.text}</span>
        {saved.published && <span> · {agoWords(saved.published.on)}</span>}
      </p>
      {results && <p className="-mt-4 text-sm text-foreground tabular-nums">{results}</p>}

      {saved.suggested && (
        <section aria-label="Claude's suggestion" className="space-y-3 rounded-panel bg-surface p-4 ring-1 ring-border">
          <p className="text-sm font-medium text-foreground">Suggested edit</p>
          {saved.suggested.why && <p className="max-w-[65ch] text-sm text-muted-foreground">{saved.suggested.why}</p>}
          {saved.suggested.stale && <p className="text-sm text-warning">Written before your last edit. Accepting replaces your newer words.</p>}
          <div className="space-y-1 border-l-2 border-border pl-3 text-sm whitespace-pre-wrap text-foreground">
            {saved.suggested.title && <p className="font-medium">{saved.suggested.title}</p>}
            <p>{saved.suggested.body}</p>
          </div>
          <div className="flex gap-1.5">
            <Button size="sm" variant="outline" onClick={() => void decide(true)}>
              Accept
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void decide(false)}>
              Reject
            </Button>
          </div>
        </section>
      )}

      <section aria-label="The words" className="space-y-3">
        {asset.kind === "email" && (
          <label className="block space-y-1.5">
            <span className="text-sm text-muted-foreground">To</span>
            <Input
              type="email"
              value={to}
              disabled={sent}
              placeholder="name@company.com"
              aria-invalid={to.trim() !== "" && !EMAIL.test(to.trim()) ? true : undefined}
              onChange={(e) => {
                setTo(e.target.value);
                save({ to: e.target.value.trim() || null });
              }}
            />
          </label>
        )}
        {titleLabel && (
          <label className="block space-y-1.5">
            <span className="text-sm text-muted-foreground">{titleLabel}</span>
            <Input
              value={title}
              maxLength={300}
              disabled={sent}
              onChange={(e) => {
                setTitle(e.target.value);
                save({ title: e.target.value });
              }}
            />
          </label>
        )}
        <label className="block space-y-1.5">
          <span className="text-sm text-muted-foreground">{asset.kind === "email" ? "Body" : "Words"}</span>
          <Textarea
            value={body}
            disabled={sent}
            className="min-h-48"
            placeholder={asking ? "Claude is writing…" : "Write it here, or ask Claude for a first version."}
            onChange={(e) => {
              setBody(e.target.value);
              save({ body: e.target.value });
            }}
          />
        </label>
        <div className={cn("flex flex-wrap items-center gap-2", sent && "hidden")}>
          <Button size="sm" variant="outline" disabled={asking} onClick={askClaude}>
            {asking ? "Claude is writing…" : body.trim() ? "Ask Claude to rewrite it" : "Ask Claude to write it"}
          </Button>
          <span className="text-sm text-muted-foreground" aria-live="polite">
            {status === "saving" ? "Saving…" : status === "saved" ? "Saved to the .tract file" : ""}
          </span>
        </div>
      </section>

      {(offers.swaps.length > 0 || offers.cuts.length > 0) && (
        <section aria-label="Make it a rule" className="space-y-2 rounded-panel bg-muted/60 p-3 text-sm">
          <p className="text-muted-foreground">Keep doing this in future drafts?</p>
          {offers.swaps.map((s) => (
            <div key={`${s.from}>${s.to}`} className="flex flex-wrap items-center gap-2">
              <span className="text-foreground">
                Say “{s.to}”, not “{s.from}”
              </span>
              <Button size="sm" variant="secondary" onClick={() => void rule(`${s.from} -> ${s.to}`, "replace", () => setOffers((o) => ({ ...o, swaps: o.swaps.filter((x) => x !== s) })))}>
                Always
              </Button>
            </div>
          ))}
          {offers.cuts.map((c) => (
            <div key={c} className="flex flex-wrap items-center gap-2">
              <span className="text-foreground">Never say “{c}”</span>
              <Button size="sm" variant="secondary" onClick={() => void rule(c, "avoid", () => setOffers((o) => ({ ...o, cuts: o.cuts.filter((x) => x !== c) })))}>
                Always
              </Button>
            </div>
          ))}
          <Button size="sm" variant="ghost" onClick={() => setOffers({ cuts: [], swaps: [] })}>
            Not now
          </Button>
        </section>
      )}

      <section aria-label="Checks" className="space-y-2">
        <h3 className="text-sm font-medium">Before it goes out</h3>
        {!verdict ? (
          <p className="text-sm text-muted-foreground">Checking…</p>
        ) : failing.length === 0 ? (
          <p className="text-sm text-muted-foreground">Passes the word checks.</p>
        ) : (
          <ul className="space-y-2">
            {failing.map((c) => (
              <li key={c.id} className="text-sm">
                <span className={c.hard ? "text-destructive" : "text-warning"}>{c.label}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {c.value}. {c.hint}
                </span>
              </li>
            ))}
          </ul>
        )}
        {!sent && body.trim() && <ClaudeCheck id={asset.id} text={body} requests={requests} onAsk={onAsk} onVerdict={setMeaning} />}
      </section>

      {sent ? (
        <p className="flex items-center gap-1.5 text-sm text-success">
          <Check className="size-4" /> {st.text} {saved.delivered && agoWords(saved.delivered.on)}.
        </p>
      ) : (
      <section aria-label={sends ? "Approve and send" : "Approve and publish"} className="space-y-3">
        {!approved ? (
          <div className="space-y-2">
            {needsReason && (
              <label className="block space-y-1.5">
                <span className="text-sm text-muted-foreground">Approve past the limit because…</span>
                <Input value={reason} maxLength={300} placeholder="It's long on purpose" onChange={(e) => setReason(e.target.value)} />
              </label>
            )}
            <Button
              disabled={dirty || !body.trim() || factsBlock || (needsReason && !reason.trim()) || !verdict || (asset.kind === "email" && !EMAIL.test(to.trim()))}
              onClick={approve}
              onBlur={() => confirm === "approve" && setConfirm(null)}
            >
              {confirm === "approve" ? "Yes, approve these words" : needsReason ? "Approve anyway" : "Approve"}
            </Button>
            {factsBlock && <p className="text-sm text-muted-foreground">Fix the facts in red first.</p>}
            {asset.kind === "email" && !EMAIL.test(to.trim()) && <p className="text-sm text-muted-foreground">Add who it goes to.</p>}
            {confirm === "approve" && <p className="text-sm text-muted-foreground">You're saying you checked: {vouch.join("; ")}.</p>}
          </div>
        ) : (
          <p className="flex items-center gap-1.5 text-sm text-success">
            <Check className="size-4" /> Approved. Changing a word takes it back.
          </p>
        )}
        {sends ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              {asset.kind === "email" && (
                <Button disabled={!approved || Boolean(gmail)} onClick={() => void toGmail()}>
                  {gmail ? "Putting it in Gmail…" : failed ? "Try Gmail again" : "Put it in Gmail drafts"}
                </Button>
              )}
              <Button variant="outline" disabled={!body.trim()} onClick={() => void copy()} onBlur={() => setCopied(false)}>
                <Copy /> {copied ? "Copied" : "Copy text"}
              </Button>
              {asset.kind === "email" && approved && (
                <Button variant="ghost" render={<a href={gmailComposeUrl(to, title, out(body))} target="_blank" rel="noreferrer" />}>
                  <ExternalLink /> Open in Gmail
                </Button>
              )}
              <Button variant={sentConfirm ? "default" : "ghost"} disabled={!approved} onClick={markSent} onBlur={() => setSentConfirm(false)}>
                {sentConfirm ? (asset.kind === "email" ? "Yes, I sent it" : "Yes, I posted it") : asset.kind === "email" ? "I sent it" : "I posted it"}
              </Button>
            </div>
            {failed && !gmail && <p className="text-sm text-destructive">{failed.response || "Claude couldn't put it in Gmail."}</p>}
            {!approved && <p className="text-sm text-muted-foreground">Approve it first.</p>}
          </div>
        ) : (
        <>
        <label className="block space-y-1.5">
          <span className="text-sm text-muted-foreground">Publish to this file in the repo</span>
          <Input
            value={file}
            placeholder={defaultFile({ ...asset, file: null })}
            onChange={(e) => setFile(e.target.value)}
            onBlur={() =>
              target &&
              target !== (saved.file ?? "") &&
              api.saveAsset(product, asset.id, { file: target }).then(
                (a) => {
                  setSaved(a);
                  setError(null);
                },
                (e: Error) => setError(e.message),
              )
            }
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button variant={confirm === "publish" ? "default" : "outline"} disabled={!approved || !target || dirty} onClick={() => publish()} onBlur={() => confirm === "publish" && setConfirm(null)}>
            {confirm === "publish" ? `Yes, write it to ${target}` : "Publish"}
          </Button>
          <Button variant="outline" disabled={!body.trim()} onClick={() => void copy()} onBlur={() => setCopied(false)}>
            <Copy /> {copied ? "Copied" : "Copy text"}
          </Button>
        </div>
        {!target && approved && <p className="text-sm text-muted-foreground">Name the file to publish to.</p>}
        {clash && (
          <div role="alert" className="space-y-2 rounded-panel bg-warning/10 p-3 text-sm">
            <p className="text-foreground">{clash}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => publish(true)}>
                Replace {saved.file}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setClash(null)}>
                Keep the file as it is
              </Button>
            </div>
          </div>
        )}
        </>
        )}
      </section>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <Button variant="ghost" size="sm" className={cn("-ml-3 text-destructive hover:text-destructive", sent && "hidden")} onClick={remove} onBlur={() => confirm === "delete" && setConfirm(null)}>
        <Trash2 /> {confirm === "delete" ? "Yes, delete this copy" : "Delete this copy"}
      </Button>
    </div>
  );
}

// Starting new copy: pick what it is. Attached to a card when it belongs to one.
export const ADD_KINDS: AssetKind[] = ["hero", "page", "post", "pricing", "email", "changelog"];
export const newAssetId = (kind: AssetKind, card: string | null, taken: Set<string>): string => {
  const base = `${kind}${card ? `-${card}` : ""}`.slice(0, 50);
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  return id;
};

// The word checks match words; only reading can tell what a sentence means. Claude reads the
// words against your facts and says which sentences go beyond or against them. Its last
// answer about this copy comes back from the product's requests.
const CHECK_ASKED = "Check this against my facts";
const ALL_BACKED = "All backed.";
const wordsIn = (instruction: string): string => instruction.split("Words:\n")[1] ?? "";

function ClaudeCheck({ id, text, requests, onAsk, onVerdict }: { id: string; text: string; requests: AgentRequest[]; onAsk: (instruction: string, asked: string) => void; onVerdict: (v: { backed: boolean; for: string } | null) => void }) {
  const tag = `(copy ${id})`;
  const last = requests.find((r) => r.asked === CHECK_ASKED && r.instruction.includes(tag));
  const words = text.slice(0, 1600);
  const done = last?.status === "done" ? last : null;
  useEffect(() => {
    onVerdict(done ? { backed: done.response.trim().startsWith(ALL_BACKED), for: wordsIn(done.instruction) } : null);
  }, [done, onVerdict]);
  const asking = last?.status === "open" || last?.status === "running";
  const ask = () =>
    onAsk(
      [
        `Check this copy ${tag} against the product's facts (get_offer). Don't change the board or the copy. A fact proven only by a README or other doc is a promise, not proof the product works: check the code, and if nothing in it does what the sentence says, it's not backed. Greetings, opinions and agreeing with someone aren't claims; only check what it says about the product, its price, its customers and what it does.`,
        `Answer with resolve_agent_request. If every sentence is backed by a fact, answer exactly "${ALL_BACKED}" and nothing else. Otherwise start with "Not backed:" and quote each sentence that says something no fact backs, or that contradicts one, with the fact.`,
        `Words:\n${words}`,
      ].join("\n"),
      CHECK_ASKED,
    );
  return (
    <div className="space-y-2 pt-1" aria-live="polite">
      {done && (
        <div className="rounded-panel bg-surface p-3.5 text-sm ring-1 ring-border">
          <p className="text-muted-foreground">{wordsIn(done.instruction) !== words ? "Claude read an earlier version:" : "Claude read it against your facts:"}</p>
          <p className="mt-1 whitespace-pre-wrap text-foreground">{done.response}</p>
          <Cost r={done} />
        </div>
      )}
      {last?.status === "failed" && <p className="text-sm text-destructive">{last.response || "Claude couldn't check it."}</p>}
      <Button variant="outline" size="sm" disabled={asking} onClick={ask}>
        {asking ? "Claude is reading it…" : done ? "Check again with Claude" : "Check it with Claude"}
      </Button>
    </div>
  );
}
