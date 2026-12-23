// Words that go out (hero, pricing, a page, the changelog, a post, an email): edit them in
// place, take or leave Claude's version, approve the exact words, then publish them into a
// file in the repo or send them yourself (Gmail drafts, or copy and post). Tract never sends.
// The words live in the .tract file, so every change is a git diff. A swap or cut you make
// by hand can become a rule, so the next draft makes it too.

import { Check, Copy, ExternalLink, FileText, GitPullRequest, Trash2 } from "@/components/ui/icons";
import { useEffect, useRef, useState } from "react";
import { factsToConfirm, fixFirst, type Verdict } from "@core/checks.ts";
import type { ReplyBatch } from "@core/replies.ts";
import { proofOf } from "@core/things.ts";
import { removedPhrases, swappedPhrases } from "@core/edits.ts";
import type { AgentRequest, Asset, AssetItem, AssetKind, Claim } from "@core/types.ts";
import { gmailComposeUrl } from "@core/compose.ts";
import { isWebUrl, tagLinks } from "@core/ref.ts";
import { CHANNEL_DEFS, copyOut, type Delivery } from "@core/channels.ts";
import { placesNamed } from "@core/distribution.ts";
import { GUARDRAILS } from "@core/firsttouch.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { agoWords, api, ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { findWords } from "@/lib/words";
import { unquote } from "@core/claimtext.ts";
import { agentWord, slugify as slug } from "@core/text.ts";
import { Cost } from "@/views/AgentThread";

export const KIND_LABEL: Record<AssetKind, string> = { hero: "Homepage hero", pricing: "Pricing", page: "Page", post: "Post", email: "Email", changelog: "Changelog" };
const TITLE_LABEL: Record<AssetKind, string | null> = { hero: "Headline", pricing: "Heading", page: "Title", post: null, email: "Subject", changelog: null };
// Checks a person may vouch for with a second click; everything else hard must be fixed.
const VOUCH: Record<string, string> = { names_known: "the names in it", claims_reworded: "the reworded facts", claims_contradict: "it doesn't contradict a fact", facts_on_paper: "it's really built" };

// Posts and emails are sent by the person; everything else publishes into a repo file.
const SENT: ReadonlySet<AssetKind> = new Set(["post", "email"]);
// Checks whose value lists the words at fault (an unbacked "$5", an unknown "Caddy"): each gets a Change.
const NAMES_WORDS: ReadonlySet<string> = new Set(["claims_backed", "names_known"]);
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Where publishing writes it when no file is named yet: a value you can change.
export const defaultFile = (a: Pick<Asset, "kind" | "title" | "file">): string =>
  a.file ?? (a.kind === "changelog" ? "CHANGELOG.md" : a.kind === "page" ? `content/${slug(a.title) || "page"}.md` : `content/${a.kind}.md`);

// Where an asset stands, in one phrase. `untrue`: it's out, but a fact in it no longer holds.
export const assetState = (a: Asset, untrue = false): { text: string; tone: "quiet" | "warn" | "ok" } =>
  untrue && (a.delivered || a.published)
    ? { text: "Out, but a fact in it is no longer true", tone: "warn" }
    : a.outside && !a.delivered
    ? { text: "Approved outside Tract, needs your look", tone: "warn" }
    : a.lapsed.length
    ? { text: "Approved, but a value in it changed", tone: "warn" }
    : a.items.length
    ? { text: templateState(a.items), tone: a.items.some((i) => i.state === "held") ? "warn" : a.items.every((i) => i.state === "sent") ? "ok" : "quiet" }
    : a.delivered
    ? { text: a.delivered.via === "gmail" ? "Sent through Gmail drafts" : a.delivered.via === "seen" ? "Out: a result came back on its link" : a.kind === "post" ? "Posted" : "Sent", tone: "ok" }
    : a.suggested
    ? { text: `${agentWord(a.suggested.by)} suggests new words`, tone: "warn" }
    : a.published && (a.published.hash !== a.hash || (a.published.reads && a.published.reads !== a.reads))
      ? { text: "Changed since you published", tone: "warn" }
      : a.published
        ? { text: `Published to ${a.published.file}`, tone: "ok" }
        : a.approved
          ? { text: `Approved${a.approved.by ? ` by ${a.approved.by}` : ""}, ${a.kind === "post" ? "not posted" : SENT.has(a.kind) ? "not sent" : "not published"}`, tone: "ok" }
          : !a.body.trim()
            ? { text: "Empty", tone: "quiet" }
            : { text: "Draft", tone: "quiet" };

// A template in one phrase: how many of its items are out, approved, held back or waiting.
const templateState = (items: AssetItem[]): string => {
  const n = (s: AssetItem["state"]) => items.filter((i) => i.state === s).length;
  const parts = [n("sent") && `${n("sent")} sent`, n("approved") && `${n("approved")} approved`, n("held") && `${n("held")} held back`, n("waiting") && `${n("waiting")} waiting`].filter(Boolean);
  return `For ${items.length} · ${parts.join(", ")}`;
};

// The fields a template fills in for each item ({item.name}), in the order the words name them.
const fieldsIn = (text: string): string[] => [...new Set([...text.matchAll(/\{item\.([a-z0-9_-]+)\}/gi)].map((m) => (m[1] ?? "").toLowerCase()))].filter((f) => f && f !== "to");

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
  thread = null,
  threads = {},
  facts = [],
  requests,
  runner,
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
  // A reply's thread: where the person said it, so the reply goes there.
  thread?: string | null;
  // Every reply's thread, by copy id: a batch of replies opens each one where its person said it.
  threads?: Record<string, string>;
  // The product's facts: one this copy uses that waits for a person's yes is confirmed right here.
  facts?: Claim[];
  // This product's requests to Claude: its meaning check and the Gmail draft show from these.
  requests: AgentRequest[];
  // The agent that would put an email in Gmail drafts. With none, opening Gmail yourself comes first.
  runner: string | null;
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
  // A check that names words ("$5") can take you straight to them, selected, to change or cut.
  const titleField = useRef<HTMLInputElement>(null);
  const bodyField = useRef<HTMLTextAreaElement>(null);
  const goTo = (what: string) => {
    const at = findWords({ title, body }, what);
    const el = at?.field === "title" ? titleField.current : at ? bodyField.current : null;
    if (!el || !at) return;
    el.focus();
    el.setSelectionRange(at.from, at.to);
    el.scrollIntoView({ block: "center", behavior: "smooth" });
  };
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

  // Every piece of copy (a batch of replies reads its sample from them) and the replies waiting for a yes.
  const [all, setAll] = useState<Asset[]>([]);
  const [batch, setBatch] = useState<(ReplyBatch & { items: Record<string, string[]> }) | null>(null);
  const loadVerdict = () =>
    Promise.all([api.assets(product), api.replies(product)]).then(
      ([list, b]) => {
        setAll(list);
        setBatch(b);
        const me = list.find((a) => a.id === asset.id);
        setVerdict(me?.verdict ?? null);
        // Approved in a batch: same words, now with their yes.
        if (me) setSaved((was) => (was.hash === me.hash && (Boolean(was.approved) !== Boolean(me.approved) || Boolean(was.delivered) !== Boolean(me.delivered)) ? me : was));
      },
      (e: Error) => setError(e.message),
    );
  useEffect(() => {
    let live = true;
    Promise.all([api.assets(product), api.replies(product)]).then(
      ([list, b]) => {
        if (!live) return;
        setAll(list);
        setBatch(b);
        setVerdict(list.find((a) => a.id === asset.id)?.verdict ?? null);
      },
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
      window.clearTimeout(timer.current);
    };
  }, [product, asset.id]);

  // Edits in quick succession (headline, then body) go out as one save, never dropping one.
  type Patch = { title?: string; body?: string; file?: string | null; to?: string | null; items?: ItemRow[] | null };
  const pending = useRef<Patch>({});
  const save = (change: Patch, now = false) => {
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
  // A fact the code doesn't back, or a first touch's guardrail, can't be approved past; a word or length
  // limit can, with a reason.
  const factsBlock = hard.some((c) => fixFirst(c.id));
  // A first touch into a community shows that community's rule, as read, even when it passes.
  const communityRule = verdict?.checks.find((c) => c.id === "community_rules" && c.ok);
  const resume = (community: string) =>
    api.resumeCommunity(product, community).then(
      () => {
        onChanged();
        void loadVerdict();
      },
      (e: Error) => setError(e.message),
    );
  const needsReason = hard.length > 0 && !factsBlock && body.trim() !== "";
  // Facts these words use that wait only on your yes: confirmed right here, the check goes green.
  const toConfirm = !dirty && verdict ? factsToConfirm(verdict.claims, facts) : [];
  const [confirming, setConfirming] = useState<string | null>(null);
  const confirmFact = (id: string) => {
    setConfirming(id);
    api
      .confirmClaim(product, id)
      .then(
        () => {
          setError(null);
          onChanged();
          return loadVerdict();
        },
        (e: Error) => setError(e.message),
      )
      .finally(() => setConfirming(null));
  };
  // This reply is one of several to people already in a conversation: they can be approved together.
  // What the batch's yes did stays here, so each approved reply can still be opened once the batch moves on.
  const [batchDone, setBatchDone] = useState<{ approved: string[]; held: { id: string; why: string[] }[] } | null>(null);
  const inBatch = Boolean(batch && batch.ids.length >= 2 && batch.ids.includes(asset.id) && !dirty);
  const [meaning, setMeaning] = useState<{ backed: boolean; for: string } | null>(null);
  const backedNow = meaning?.backed && meaning.for === body.slice(0, 1600);
  const vouch = failing.filter((c) => !c.hard && VOUCH[c.id]).map((c) => VOUCH[c.id] ?? "");
  const st = assetState(saved, untrue);
  const cardLabel = cards.find((c) => c.id === saved.card)?.label;
  // A post for Hacker News goes out with its title as the headline, so the title is one of its fields.
  const titleLabel = TITLE_LABEL[asset.kind] ?? (asset.kind === "post" && placesNamed("post", [asset.id, title, cardLabel ?? ""]).includes("Hacker News") ? "Title" : null);

  const approve = () => {
    // A fresh "All backed." from Claude covers what the word checks can't read.
    if (vouch.length && !backedNow && confirm !== "approve") return setConfirm("approve");
    setConfirm(null);
    void act(api.approveAsset(product, asset.id, saved.hash, needsReason ? reason.trim() : undefined, saved.reads));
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
  // Publishing as a pull request: Tract writes the file on a new branch through your own gh. Merging
  // it is your yes, so it doesn't wait on Approve; a fact the code doesn't back still stops it.
  const [prConfirm, setPrConfirm] = useState(false);
  const [prBusy, setPrBusy] = useState(false);
  const pullRequest = () => {
    if (!prConfirm) return setPrConfirm(true);
    setPrConfirm(false);
    setPrBusy(true);
    (target === (saved.file ?? "") ? Promise.resolve(saved) : api.saveAsset(product, asset.id, { file: target }))
      .then(() => api.pullRequestAsset(product, asset.id))
      .then(
        (a) => {
          setSaved(a);
          setError(null);
          onChanged();
        },
        (e: Error) => setError(e.message),
      )
      .finally(() => setPrBusy(false));
  };
  // Open or merged for these words: there's nothing to open again. Closed without merging: open a new one.
  const prCurrent = saved.pr && saved.pr.hash === saved.reads && saved.pr.state !== "closed";
  const remove = () => {
    if (confirm !== "delete") return setConfirm("delete");
    api.deleteAsset(product, asset.id).then(onDeleted, (e: Error) => setError(e.message));
  };
  // Words leave with their ref on every link, approved or not, so what comes back lands here.
  const out = (text: string) => tagLinks(text, asset.id);
  // The words as they read: every named value ({price}) filled in from this copy's GTM.
  const reads = dirty ? { title, body } : saved.shown;
  const copy = () =>
    navigator.clipboard.writeText(copyOut(reads, asset.id)).then(
      () => setCopied(true),
      (e: Error) => setError(`Couldn't copy: ${e.message}`),
    );
  // A post leaves in one click: approve these exact words and open X, Bluesky or the thread with them
  // in, links carrying the ref (src/core/channels.ts). The window opens inside the click, before the
  // approval lands, so no popup blocker stops it; if the approval fails it closes again. The person
  // still presses Post there: Tract never sends.
  // Where it's meant for comes from what it's called, as the server's checks read it: a "Show HN" opens
  // Hacker News with its headline, a Facebook group post opens your groups, a text is copied.
  const meant = placesNamed("post", [asset.id, reads.title, cardLabel ?? ""]);
  const deliveries: Delivery[] = asset.kind === "post" && !sent ? CHANNEL_DEFS.post.deliveries({ to: "", subject: "", title: reads.title, body: tagLinks(reads.body, asset.id) }, thread, meant) : [];
  const [posting, setPosting] = useState<string | null>(null);
  const canApprove = !dirty && Boolean(body.trim()) && !factsBlock && !(needsReason && !reason.trim()) && Boolean(verdict);
  const openTo = (d: Delivery) => {
    if (!d.url || !isWebUrl(d.url)) return setError("That link isn't a web address, so Tract won't open it.");
    // An approval doesn't outlast the guardrails: a pause or today's cap since it was approved stops it here too.
    const held = verdict?.checks.find((c) => GUARDRAILS.has(c.id) && !c.ok);
    if (held) return setError(held.value);
    if (!approved && vouch.length && !backedNow && confirm !== "approve") return setConfirm("approve");
    setConfirm(null);
    const text = tagLinks(reads.body, asset.id);
    // A reply, a group post or a story's text is pasted there: the words go on the clipboard in the same click.
    if (d.paste) void navigator.clipboard?.writeText(text).catch(() => undefined);
    const w = window.open("", "_blank");
    const go = () => {
      if (w) {
        w.opener = null;
        w.location.href = d.url ?? "";
      }
      setPosting(d.label.replace(/^Open (the )?/, "").replace(/ to reply$/, ""));
    };
    if (approved) return go();
    api.approveAsset(product, asset.id, saved.hash, needsReason ? reason.trim() : undefined, saved.reads).then(
      (a) => {
        setSaved(a);
        setError(null);
        onChanged();
        go();
      },
      (e: Error) => {
        w?.close();
        setError(e.message);
      },
    );
  };
  const posted = () => void act(api.deliverAsset(product, asset.id, "copied"), () => setPosting(null));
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
        <section aria-label={`${agentWord(saved.suggested.by)}'s suggestion`} className="space-y-3 rounded-panel bg-surface p-4 ring-1 ring-border">
          <p className="text-sm font-medium text-foreground">Suggested edit</p>
          {saved.suggested.why && <p className="max-w-[65ch] text-sm text-muted-foreground">{saved.suggested.why}</p>}
          {saved.suggested.stale && <p className="text-sm text-warning">Written before your last edit. Accepting replaces your newer words.</p>}
          <div className="space-y-1 border-l-2 border-border pl-3 text-sm whitespace-pre-wrap text-foreground">
            {(saved.suggested.shown?.title ?? saved.suggested.title) && <p className="font-medium">{saved.suggested.shown?.title ?? saved.suggested.title}</p>}
            <p>{saved.suggested.shown?.body ?? saved.suggested.body}</p>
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
        {asset.kind === "email" && saved.items.length === 0 && (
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
              ref={titleField}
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
            ref={bodyField}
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

      {saved.values.length > 0 && !dirty && (
        <section aria-label="As it reads" className="space-y-2 rounded-panel bg-muted/60 p-3 text-sm">
          <p className="text-muted-foreground">As it reads</p>
          <div className="space-y-1 whitespace-pre-wrap text-foreground">
            {saved.shown.title && <p className="font-medium">{saved.shown.title}</p>}
            <p>{saved.shown.body}</p>
          </div>
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {saved.values.map((v) => (
              <li key={v.id}>
                <span className="font-mono">{`{${v.id}}`}</span> is “{v.text.length > 60 ? `${v.text.slice(0, 59)}…` : v.text}”
              </li>
            ))}
          </ul>
        </section>
      )}

      {sends && !sent && <ItemsEditor key={saved.items.map((i) => i.key).join(",")} kind={asset.kind} body={`${title}\n${body}`} items={saved.items} onSave={(items) => save({ items }, true)} />}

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
        {!body.trim() ? (
          // Empty words aren't too short for X: nothing is wrong yet, there's just nothing to check.
          <p className="text-sm text-muted-foreground">Nothing written yet, so nothing to check.</p>
        ) : !verdict ? (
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
                {!sent && c.id === "claims_verified" && toConfirm.length > 0 && (
                  <span className="mt-2 block space-y-2">
                    {toConfirm.map((f) => (
                      <FactToConfirm key={f.id} fact={f} busy={confirming !== null} onConfirm={() => confirmFact(f.id)} />
                    ))}
                  </span>
                )}
                {/* The way out is in the words: take the person to each one, selected, so a tap and a
                    keystroke change or cut it (on a phone the field may be far above). */}
                {/* Resuming is the person's call, here or with tract communities resume: never an agent's. */}
                {!sent && c.id === "community_paused" && c.community && (
                  <span className="mt-1 flex">
                    <Button size="sm" variant="outline" className="h-7" onClick={() => void resume(c.community ?? "")}>
                      Resume first touches there
                    </Button>
                  </span>
                )}
                {!sent && NAMES_WORDS.has(c.id) && (
                  <span className="mt-1 flex flex-wrap gap-1">
                    {c.value
                      .split(", ")
                      .filter((w) => findWords({ title, body }, w))
                      .map((w) => (
                        <Button key={w} size="sm" variant="outline" className="h-7" onClick={() => goTo(w)}>
                          Change {w}
                        </Button>
                      ))}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {communityRule && (
          <p className="text-xs text-muted-foreground">
            {communityRule.label}, {communityRule.value}{" "}
            <a href={communityRule.hint} target="_blank" rel="noreferrer" className="underline underline-offset-2">
              Source
            </a>
          </p>
        )}
        {!sent && body.trim() && <ClaudeCheck id={asset.id} text={body} requests={requests} onAsk={onAsk} onVerdict={setMeaning} />}
      </section>

      {saved.outside && !saved.delivered && (
        <p role="status" className="text-sm text-warning">
          The file says this was approved, but not in Tract: someone or something edited it by hand. Nothing goes out until you read it and approve it here.
        </p>
      )}

      {saved.lapsed.length > 0 && (
        <p role="status" className="text-sm text-warning">
          {saved.lapsed.map((l) => `{${l.id}} changed from “${l.was}” to “${l.now || "nothing"}”`).join("; ")} since you approved it. Read it as it reads now, then approve again.
        </p>
      )}

      {(inBatch || batchDone) && batch && <RepliesBatch product={product} batch={batch} all={all} threads={threads} result={batchDone} onResult={setBatchDone} onDone={() => { onChanged(); void loadVerdict(); }} onError={setError} />}

      {saved.items.length > 0 ? (
        <TemplatePanel product={product} asset={saved} blocked={dirty || factsBlock} own={batch?.items[asset.id] ?? []} onDone={(a) => { setSaved(a); onChanged(); void loadVerdict(); }} onError={setError} />
      ) : sent ? (
        <p className="flex items-center gap-1.5 text-sm text-success">
          <Check className="size-4" /> {st.text} {saved.delivered && agoWords(saved.delivered.on)}.
        </p>
      ) : (
      <section aria-label={sends ? "Approve and send" : "Approve and publish"} className="space-y-3">
        {deliveries.length > 0 ? (
          <div className="space-y-2">
            {needsReason && !approved && (
              <label className="block space-y-1.5">
                <span className="text-sm text-muted-foreground">Approve past the limit because…</span>
                <Input value={reason} maxLength={300} placeholder="It's long on purpose" onChange={(e) => setReason(e.target.value)} />
              </label>
            )}
            {posting !== null ? (
              <div role="group" aria-label="Did it go out" className="flex flex-wrap items-center gap-2">
                <p className="text-sm text-foreground">{posting ? `Posted it on ${posting}?` : "Posted it?"}</p>
                <Button onClick={posted}>Yes, it's out</Button>
                <Button variant="ghost" onClick={() => setPosting(null)}>
                  Not yet
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {deliveries.map((d, i) => {
                  const where = d.label.replace(/^Open /, "open ");
                  return (
                    <Button key={d.label} variant={i === 0 && !inBatch ? "default" : "outline"} disabled={!approved && !canApprove} onClick={() => openTo(d)} onBlur={() => confirm === "approve" && setConfirm(null)}>
                      <ExternalLink /> {approved ? d.label : confirm === "approve" ? `Yes, approve and ${where}` : `Approve and ${where}`}
                    </Button>
                  );
                })}
                <Button variant="ghost" disabled={!body.trim()} onClick={() => void copy()} onBlur={() => setCopied(false)}>
                  <Copy /> {copied ? "Copied" : "Copy text"}
                </Button>
                {approved && (
                  <Button variant="ghost" onClick={() => setPosting("")}>
                    I posted it
                  </Button>
                )}
              </div>
            )}
            {factsBlock && <p className="text-sm text-muted-foreground">{toConfirm.length ? "Confirm the fact above, or cut it from the words." : "Fix the facts in red first."}</p>}
            {confirm === "approve" && <p className="text-sm text-muted-foreground">You're saying you checked: {vouch.join("; ")}.</p>}
          </div>
        ) : !approved ? (
          <div className="space-y-2">
            {needsReason && (
              <label className="block space-y-1.5">
                <span className="text-sm text-muted-foreground">Approve past the limit because…</span>
                <Input value={reason} maxLength={300} placeholder="It's long on purpose" onChange={(e) => setReason(e.target.value)} />
              </label>
            )}
            <Button
              variant={inBatch ? "outline" : "default"}
              disabled={dirty || !body.trim() || factsBlock || (needsReason && !reason.trim()) || !verdict || (asset.kind === "email" && !EMAIL.test(to.trim()))}
              onClick={approve}
              onBlur={() => confirm === "approve" && setConfirm(null)}
            >
              {confirm === "approve" ? "Yes, approve these words" : needsReason ? "Approve anyway" : "Approve"}
            </Button>
            {factsBlock && <p className="text-sm text-muted-foreground">{toConfirm.length ? "Confirm the fact above, or cut it from the words." : "Fix the facts in red first."}</p>}
            {asset.kind === "email" && !EMAIL.test(to.trim()) && <p className="text-sm text-muted-foreground">Add who it goes to.</p>}
            {confirm === "approve" && <p className="text-sm text-muted-foreground">You're saying you checked: {vouch.join("; ")}.</p>}
          </div>
        ) : (
          <p className="flex items-center gap-1.5 text-sm text-success">
            <Check className="size-4" /> Approved. Changing a word takes it back.
          </p>
        )}
        {deliveries.length > 0 ? null : sends ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              {asset.kind === "email" && (
                <Button variant={runner ? "default" : "outline"} disabled={!approved || Boolean(gmail)} onClick={() => void toGmail()}>
                  {gmail ? "Putting it in Gmail…" : failed ? "Try Gmail again" : "Put it in Gmail drafts"}
                </Button>
              )}
              <Button variant="outline" disabled={!body.trim()} onClick={() => void copy()} onBlur={() => setCopied(false)}>
                <Copy /> {copied ? "Copied" : "Copy text"}
              </Button>
              {asset.kind === "email" && approved && (
                <Button variant={runner ? "ghost" : "default"} className={cn(!runner && "-order-1")} render={<a href={gmailComposeUrl(to, reads.title, out(reads.body))} target="_blank" rel="noreferrer" />}>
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
            onBlur={() => {
              if (!target || target === (saved.file ?? "")) return;
              void api.saveAsset(product, asset.id, { file: target }).then(
                (a) => {
                  setSaved(a);
                  setError(null);
                },
                (e: Error) => setError(e.message),
              );
            }}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button variant={confirm === "publish" ? "default" : "outline"} disabled={!approved || !target || dirty} onClick={() => publish()} onBlur={() => confirm === "publish" && setConfirm(null)}>
            {confirm === "publish" ? `Yes, write it to ${target}` : "Publish"}
          </Button>
          <Button variant={prConfirm ? "default" : "outline"} disabled={!target || dirty || !body.trim() || factsBlock || prBusy || Boolean(prCurrent)} onClick={pullRequest} onBlur={() => setPrConfirm(false)}>
            <GitPullRequest /> {prBusy ? "Opening…" : prConfirm ? "Yes, open it" : "Open a pull request"}
          </Button>
          <Button variant="outline" disabled={!body.trim()} onClick={() => void copy()} onBlur={() => setCopied(false)}>
            <Copy /> {copied ? "Copied" : "Copy text"}
          </Button>
        </div>
        {prConfirm && <p className="text-sm text-muted-foreground">Tract writes {target} on a new branch and opens a pull request with your own gh. Merging it is your yes. Tract never merges and never touches your default branch.</p>}
        {saved.pr && (
          <p className="flex flex-wrap items-center gap-1.5 text-sm">
            <GitPullRequest className="size-4 text-muted-foreground" />
            <a className="text-foreground underline underline-offset-2" href={saved.pr.url} target="_blank" rel="noreferrer">
              Pull request for {saved.pr.file}
            </a>
            <span className="text-muted-foreground">
              · {saved.pr.state === "merged" ? `merged ${agoWords(saved.pr.ended ?? saved.pr.on)}${prCurrent ? "" : "; the words changed since"}` : saved.pr.state === "closed" ? `closed without merging ${agoWords(saved.pr.ended ?? saved.pr.on)}, so these words didn't go out` : `${prCurrent ? "merge it to publish" : "the words changed since; open a new one"} · ${agoWords(saved.pr.on)}`}
            </span>
          </p>
        )}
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

type ItemRow = { key?: string; to?: string | null; with?: Record<string, string> };

// One post or email filled in for many: one line per item, the recipient first for an email, then the
// words for each {item.field} the copy names, separated by commas.
function ItemsEditor({ kind, body, items, onSave }: { kind: AssetKind; body: string; items: AssetItem[]; onSave: (items: ItemRow[] | null) => void }) {
  const fields = fieldsIn(body);
  const email = kind === "email";
  const columns = [...(email ? ["email"] : []), ...fields];
  const lineOf = (i: AssetItem) => [...(email ? [i.to ?? ""] : []), ...fields.map((f) => i.with[f] ?? "")].join(", ");
  const [text, setText] = useState(items.filter((i) => i.state !== "sent").map(lineOf).join("\n"));
  const [open, setOpen] = useState(items.length > 0);
  if (!fields.length && !items.length)
    return <p className="text-xs text-muted-foreground">To send it to many, write {"{item.name}"} where each one's own words go.</p>;
  const parse = (): ItemRow[] =>
    text
      .split("\n")
      .map((l) => l.split(",").map((c) => c.trim()))
      .filter((cells) => cells.some(Boolean))
      .map((cells) => {
        const to = email ? cells[0] : undefined;
        const rest = email ? cells.slice(1) : cells;
        return { ...(to ? { to } : {}), with: Object.fromEntries(fields.map((f, n) => [f, n === fields.length - 1 ? rest.slice(n).join(", ") : (rest[n] ?? "")])) };
      });
  if (!open)
    return (
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Fill it in for many
      </Button>
    );
  return (
    <label className="block space-y-1.5">
      <span className="text-sm text-muted-foreground">
        Fill it in for, one per line: {columns.join(", ")}
      </span>
      <Textarea
        value={text}
        className="min-h-24 font-mono text-xs"
        placeholder={email ? "ana@agency.com, Ana" : "Ana"}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const rows = parse();
          onSave(rows.length ? rows : null);
        }}
      />
    </label>
  );
}

// A template's yes (docs/adr/0010): read a sample first, see what the yes touches, then approve it once.
// Every item is still checked, and any that fails comes back on its own. Each item goes out on its own.
// `own`: the items that are first touches. The template's yes leaves them out; each has its own.
function TemplatePanel({ product, asset, blocked, own, onDone, onError }: { product: string; asset: Asset; blocked: boolean; own: string[]; onDone: (a: Asset) => void; onError: (m: string) => void }) {
  const [sure, setSure] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const t = asset.template;
  if (!t) return null;
  const sample = t.sample.map((k) => asset.items.find((i) => i.key === k)).filter((i): i is AssetItem => Boolean(i));
  const waiting = asset.items.filter((i) => i.state === "waiting" && !own.includes(i.key)).length;
  const firsts = asset.items.filter((i) => own.includes(i.key) && (i.state === "waiting" || i.state === "held"));
  const approveOne = (i: AssetItem) => api.approveItem(product, asset.id, i.key, i.hash).then(onDone, (e: Error) => onError(e.message));
  const held = asset.items.filter((i) => i.state === "held" && !own.includes(i.key)).length;
  const approve = () => {
    if (!sure) return setSure(true);
    setSure(false);
    api.approveTemplate(product, asset.id, { hash: asset.hash, sample: t.sample, touches: t.touches }).then((r) => onDone(r.asset), (e: Error) => onError(e.message));
  };
  const sentIt = (key: string) => api.deliverAsset(product, asset.id, "copied", key).then(onDone, (e: Error) => onError(e.message));
  const copy = (i: AssetItem) =>
    navigator.clipboard.writeText(tagLinks([i.title, i.body].filter((x) => x.trim()).join("\n\n"), asset.id)).then(
      () => setCopied(i.key),
      (e: Error) => onError(`Couldn't copy: ${e.message}`),
    );
  return (
    <section aria-label="Approve the template" className="space-y-4">
      {waiting === 0 && held > 0 && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">Fix what's held back, then approve the template again. The ones already approved stay approved.</p>
          <Button variant="outline" disabled={blocked} onClick={approve} onBlur={() => setSure(false)}>
            {sure ? "Yes, approve again" : "Approve again"}
          </Button>
        </div>
      )}
      {waiting > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-medium">
            Read {sample.length === asset.items.length ? (sample.length === 1 ? "it" : `all ${sample.length}`) : `these ${sample.length} of ${asset.items.length}`} first
          </h3>
          <ol className="space-y-2">
            {sample.map((i) => (
              <li key={i.key} className="space-y-1 rounded-panel bg-surface p-3 text-sm ring-1 ring-border">
                {i.to && <p className="text-xs text-muted-foreground">To {i.to}</p>}
                {i.title && <p className="font-medium text-foreground">{i.title}</p>}
                <p className="whitespace-pre-wrap text-foreground">{i.body}</p>
              </li>
            ))}
          </ol>
          <p className="text-sm text-foreground">{t.touches}</p>
          <p className="text-sm text-muted-foreground">
            Every one is still checked. Any that fails a check comes back here on its own.
            {firsts.length > 0 && ` ${firsts.length === 1 ? "1 is a first touch" : `${firsts.length} are first touches`}: each gets its own yes below.`}
          </p>
          <Button disabled={blocked} onClick={approve} onBlur={() => setSure(false)}>
            {sure ? `Yes, approve ${waiting === 1 ? "it" : `all ${waiting}`}` : "Approve the template"}
          </Button>
          {blocked && <p className="text-sm text-muted-foreground">Fix the facts in red first.</p>}
        </div>
      )}
      <ul aria-label="Each one" className="divide-y divide-border rounded-panel ring-1 ring-border">
        {asset.items.map((i) => (
          <li key={i.key} className="space-y-1 px-3 py-2 text-sm">
            <div className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate text-foreground">{i.to ?? Object.values(i.with)[0] ?? i.key}</span>
              <span className={cn("shrink-0 text-xs", i.state === "approved" || i.state === "sent" ? "text-success" : "text-muted-foreground")}>{i.state === "held" ? "Held back" : i.state === "approved" ? "Approved" : i.state === "sent" ? "Sent" : "Waiting"}</span>
            </div>
            {i.state === "held" && !own.includes(i.key) && <p className="text-xs text-destructive">{i.why.join("; ")}</p>}
            {own.includes(i.key) && (i.state === "waiting" || i.state === "held") && (
              <div className="space-y-1.5 pt-1">
                <p className="text-xs text-muted-foreground">A first touch: read it, then approve it on its own.</p>
                <p className="whitespace-pre-wrap text-foreground">{i.body}</p>
                <Button size="sm" variant="outline" className="h-7" disabled={blocked} onClick={() => void approveOne(i)}>
                  Approve this one
                </Button>
              </div>
            )}
            {i.state === "approved" && (
              <span className="-ml-2.5 flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => void copy(i)} onBlur={() => setCopied(null)}>
                  <Copy /> {copied === i.key ? "Copied" : "Copy"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void sentIt(i.key)}>
                  I sent it
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// A fact these words use that waits only on your yes (docs/done.md step 2): its words, the line that
// proves it, and one click that confirms it. The same yes the Inbox and a page's facts give; only a
// person gives it (docs/adr/0001).
function FactToConfirm({ fact, busy, onConfirm }: { fact: Claim; busy: boolean; onConfirm: () => void }) {
  const p = proofOf(fact);
  const excerpt = fact.currentExcerpt ?? fact.confirmedExcerpt;
  return (
    <span role="group" aria-label={`Fact: ${fact.text}`} className="block space-y-1.5 rounded-tile bg-surface p-3 ring-1 ring-border">
      <span className="block text-sm text-foreground">{fact.text}</span>
      {excerpt && <span className="block border-l-2 border-border pl-2.5 text-xs text-muted-foreground">“{excerpt}”</span>}
      <span className="block text-xs text-muted-foreground">
        {p.says}
        {p.where && <span className="font-mono break-all"> · {p.where}</span>}
      </span>
      <span className="flex pt-0.5">
        <Button size="sm" variant="outline" className="h-7" disabled={busy} onClick={onConfirm}>
          <Check /> {p.state === "stale" ? "Confirm new proof" : "It's true"}
        </Button>
      </span>
    </span>
  );
}

// Where a reply goes: the thread its person said it in, or an email's composer, with the words in.
const replyDelivery = (a: Asset, thread: string | null): Delivery | null => {
  const text = { to: a.to ?? "", subject: a.kind === "email" ? a.shown.title : "", title: a.kind === "email" ? "" : a.shown.title, body: tagLinks(a.shown.body, a.id) };
  const d = a.kind === "email" ? CHANNEL_DEFS.email.deliveries(text, null)[0] : CHANNEL_DEFS.post.deliveries(text, thread, placesNamed("post", [a.id, a.title]))[0];
  return d?.url && isWebUrl(d.url) ? d : null;
};
// Who a reply is for, in a few words: their address, else where they said it, else how it starts.
const whoOf = (a: Asset, thread: string | null): string => {
  if (a.to) return a.to;
  const start = a.shown.body.replace(/\s+/g, " ").trim();
  const words = start.length > 48 ? `“${start.slice(0, 47)}…”` : `“${start}”`;
  try {
    return thread ? `${new URL(thread).hostname.replace(/^www\./, "")} · ${words}` : words;
  } catch {
    return words;
  }
};

// Replies to people already in a conversation, approved together (docs/done.md step 6, docs/adr/0010):
// read a sample first, see what the yes touches, then one yes. Every reply is still checked, and any
// that fails comes back on its own. First touches never join: each keeps its own yes. Then each opens
// in its own thread or composer, words in, one click each. Tract never sends.
type BatchResult = { approved: string[]; held: { id: string; why: string[] }[] };
function RepliesBatch({ product, batch, all, threads, result, onResult, onDone, onError }: { product: string; batch: ReplyBatch; all: Asset[]; threads: Record<string, string>; result: BatchResult | null; onResult: (r: BatchResult) => void; onDone: () => void; onError: (m: string) => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const byId = new Map(all.map((a) => [a.id, a]));
  const sample = batch.sample.map((id) => byId.get(id)).filter((a): a is Asset => Boolean(a));
  const n = batch.ids.length;
  const approve = () => {
    if (!sure) return setSure(true);
    setSure(false);
    setBusy(true);
    const hashes = Object.fromEntries(batch.ids.flatMap((id) => (byId.get(id) ? [[id, byId.get(id)?.hash ?? ""]] : [])));
    api
      .approveReplies(product, { ids: batch.ids, sample: batch.sample, touches: batch.touches, hashes, reads: Object.fromEntries(batch.ids.flatMap((id) => (byId.get(id) ? [[id, byId.get(id)?.reads ?? ""]] : []))) })
      .then(
        (r) => {
          onResult(r);
          onDone();
        },
        (e: Error) => onError(e.message),
      )
      .finally(() => setBusy(false));
  };
  const open = (a: Asset) => {
    if (!a.approved && !a.delivered) return onError("Its words changed since you approved it: approve it again first.");
    const d = replyDelivery(a, threads[a.id] ?? null);
    if (!d?.url) return onError("That reply has no thread or address to open.");
    if (d.paste) void navigator.clipboard?.writeText(tagLinks(a.shown.body, a.id)).catch(() => undefined);
    const w = window.open(d.url, "_blank", "noopener");
    if (w) w.opener = null;
    setOpened((s) => new Set(s).add(a.id));
  };
  const sentIt = (a: Asset) => api.deliverAsset(product, a.id, "copied").then(onDone, (e: Error) => onError(e.message));
  if (result) {
    const done = result.approved.map((id) => byId.get(id)).filter((a): a is Asset => Boolean(a));
    return (
      <section aria-label="Replies approved together" className="space-y-3">
        <h3 className="text-sm font-medium">
          Approved {done.length === 1 ? "1 reply" : `${done.length} replies`}
          {result.held.length > 0 && <span className="font-normal text-muted-foreground"> · {result.held.length} came back on {result.held.length === 1 ? "its" : "their"} own</span>}
        </h3>
        <ul aria-label="Open each" className="divide-y divide-border rounded-panel ring-1 ring-border">
          {done.map((a) => (
            <li key={a.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate text-foreground">{whoOf(a, threads[a.id] ?? null)}</span>
              {/* Changed since the batch's yes: it isn't approved any more, so it can't open from here. */}
              {a.approved || a.delivered ? (
                <Button size="sm" variant="ghost" onClick={() => open(a)}>
                  <ExternalLink /> {opened.has(a.id) ? "Open again" : "Open"}
                </Button>
              ) : (
                <span className="text-xs text-warning">Changed: approve it again</span>
              )}
              {a.delivered ? (
                <span className="text-xs text-success">Sent</span>
              ) : opened.has(a.id) && (
                <Button size="sm" variant="ghost" onClick={() => void sentIt(a)}>
                  I sent it
                </Button>
              )}
            </li>
          ))}
          {result.held.map((h) => (
            <li key={h.id} className="space-y-0.5 px-3 py-2 text-sm">
              <span className="block truncate text-foreground">{byId.get(h.id) ? whoOf(byId.get(h.id) as Asset, threads[h.id] ?? null) : h.id}</span>
              <span className="block text-xs text-destructive">{h.why.join("; ")}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">Each opens where its person said it, the words in. You press send there.</p>
      </section>
    );
  }
  return (
    <section aria-label="Approve replies together" className="space-y-3">
      <h3 className="text-sm font-medium">{n} replies to people you're already talking to</h3>
      <p className="text-sm text-muted-foreground">Read {sample.length === n ? `all ${n}` : `these ${sample.length} of ${n}`} first</p>
      <ol className="space-y-2">
        {sample.map((a) => (
          <li key={a.id} className="space-y-1 rounded-panel bg-surface p-3 text-sm ring-1 ring-border">
            <p className="text-xs text-muted-foreground">{whoOf(a, threads[a.id] ?? null)}</p>
            {a.shown.title && <p className="font-medium text-foreground">{a.shown.title}</p>}
            <p className="whitespace-pre-wrap text-foreground">{a.shown.body}</p>
          </li>
        ))}
      </ol>
      <p className="text-sm text-foreground">{batch.touches}</p>
      <p className="text-sm text-muted-foreground">
        Every one is still checked. Any that fails a check comes back on its own.
        {batch.own.length > 0 && ` ${batch.own.length === 1 ? "1 first touch waits" : `${batch.own.length} first touches wait`} for ${batch.own.length === 1 ? "its" : "their"} own yes.`}
      </p>
      <Button disabled={busy} onClick={approve} onBlur={() => setSure(false)}>
        {busy ? "Approving…" : sure ? `Yes, approve all ${n}` : `Approve ${n} replies`}
      </Button>
    </section>
  );
}
