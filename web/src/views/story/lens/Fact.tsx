import type { FactCard } from "@core/cards.ts";
import type { Anchor } from "@core/types.ts";
import { holdDecision, saidOf } from "@/lib/held";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

// A fact's status in plain words. A changed proof says what changed: the code, the page or the price.
export const factStatusWord = (c: Pick<FactCard, "status" | "proof">): string =>
  c.status === "verified" ? "Backed" : c.status === "removed" ? (c.proof?.kind === "event" ? "Not sent any more" : "Proof gone") : c.status === "unverified" ? "Not checked yet" : c.proof?.kind === "stripe" ? "Price changed" : c.proof?.kind === "url" ? "Page changed" : "Code changed";

// The proof, short: a file and line, a route and the file it resolved to, a page's address, or the Stripe price.
export const proofShort = (a: Anchor): string => {
  const tail = (p: string) => p.split("/").slice(-2).join("/");
  switch (a.kind) {
    case "route":
      return a.file ? `${a.route} · ${tail(a.file)}` : a.route;
    case "stripe":
      return `Stripe · ${a.price}`;
    case "url":
      return a.url.replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/$/, "");
    case "lines":
      return `${tail(a.path)}:${a.from}${a.to !== a.from ? `-${a.to}` : ""}`;
    case "event":
      return a.file ? `${a.event} · sent in ${tail(a.file)}` : `${a.event} · not sent`;
    default:
      return tail(a.path);
  }
};

// Why it couldn't be checked, as a sentence: "Stripe isn't connected" rather than a raw reason.
const uncheckedWords = (c: FactCard): string | null => {
  if (!c.unchecked) return null;
  if (c.proof?.kind === "stripe" && /hasn't been read|isn't read/.test(c.unchecked)) return "Stripe isn't connected: grant it in Settings";
  return c.unchecked.charAt(0).toUpperCase() + c.unchecked.slice(1);
};

const DOT: Record<FactCard["status"], string> = { verified: "bg-success", stale: "bg-warning", removed: "bg-destructive", unverified: "bg-muted-foreground/40" };

// An excerpt as plain words: markdown, tags and code marks stripped, whitespace collapsed. The panel shows
// all of it this way.
export const plainText = (text: string): string =>
  text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+•]|\d+[.)])\s+/gm, "")
    .replace(/(\*\*|__|\*|_|`|~~)(?=\S)([^]*?\S)\1/g, "$2")
    .replace(/[`*]/g, "")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Whether a proof reads as prose (a doc, a page, a price) or as code: prose is shown as plain words, code
// as the line itself.
export const isProse = (a: FactCard["proof"]): boolean => !a || a.kind === "url" || a.kind === "stripe" || ("path" in a && /\.(md|mdx|markdown|txt|rst)$/i.test(a.path)) || ("path" in a && !/\.[a-z0-9]+$/i.test(a.path));
// An excerpt as the card shows it: prose as one plain sentence, code as its first line, collapsed.
export const excerptLine = (text: string, a: FactCard["proof"], max = 110): string => {
  if (isProse(a)) return plainLine(text, max);
  const line = text.trim().split("\n")[0]?.replace(/\s+/g, " ").trim() ?? "";
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
};

// One plain sentence of an excerpt, the first, cut at `max` characters: what the card shows.
export const plainLine = (text: string, max = 110): string => {
  const plain = plainText(text);
  const sentence = plain.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? plain;
  return sentence.length > max ? `${sentence.slice(0, max - 1).trimEnd()}…` : sentence;
};

// A fact and the proof behind it, as it reads now: the status and where the proof is, the claim, and one
// plain line of what the proof says. Stale, that line is what it said when you last checked it against
// what it says now. The panel holds the whole excerpt.
export function FactFace({ card }: { card: FactCard }) {
  const changed = card.status === "stale" && card.was && card.excerpt && card.was !== card.excerpt;
  const note = uncheckedWords(card);
  const line = "mt-1.5 block truncate text-[11px] leading-snug";
  const prose = isProse(card.proof);
  return (
    <span className="block px-3.5 py-3">
      <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className={cn("size-1.5 shrink-0 rounded-full", DOT[card.status])} aria-hidden="true" />
        <span className="shrink-0">{factStatusWord(card)}</span>
        {card.proof && <span className="min-w-0 truncate font-mono text-[10.5px]">· {proofShort(card.proof)}</span>}
      </span>
      <span className="mt-1 line-clamp-3 block text-[13px] leading-snug text-foreground">{card.text}</span>
      {changed && card.was && card.excerpt ? (
        <span className="mt-2 block space-y-0.5 border-l-2 border-warning/60 pl-2 text-[11px] leading-snug" aria-label="Before and after">
          <span className={cn("block truncate text-muted-foreground line-through decoration-muted-foreground/50", !prose && "font-mono")}>{excerptLine(card.was, card.proof, 80)}</span>
          <span className={cn("block truncate text-foreground", !prose && "font-mono")}>{excerptLine(card.excerpt, card.proof, 80)}</span>
        </span>
      ) : card.status === "removed" ? (
        card.was && <span className={cn(line, "text-muted-foreground line-through decoration-muted-foreground/50", !prose && "font-mono")}>{excerptLine(card.was, card.proof)}</span>
      ) : (
        card.excerpt && <span className={cn(line, "text-muted-foreground", !prose && "font-mono")}>{prose ? `“${excerptLine(card.excerpt, card.proof)}”` : excerptLine(card.excerpt, card.proof)}</span>
      )}
      {note && <span className="mt-1.5 block text-[11px] text-muted-foreground">{note}</span>}
    </span>
  );
}

// What Claude is asked when you'd rather fix the words than vouch for the change.
export const fixWordingAsk = (c: FactCard): string =>
  c.status === "removed"
    ? `The fact "${c.claim}" (“${c.text}”) has no proof any more: ${c.proof?.raw ?? "its proof"} is gone. Search the repo for where the product does this now, then call propose_claim_change for this fact with a new proof (path#phrase, route:/path, stripe:price_… or event:<name>), new wording if it now does something a little different, or drop: true if it no longer does this. Don't change anything else.`
    : `The fact "${c.claim}" says “${c.text}”. Its proof (${c.proof?.raw ?? "none"}) said “${c.was ?? "?"}” when it was last checked and now says “${c.excerpt ?? "?"}”. Fix the wording: call propose_claim_change with words that say only what the proof backs now, in the product's own voice. Don't change anything else.`;

// The person's own actions on a fact that changed or lost its proof: the same three the Inbox and the
// card panel give (It's true, Fix the wording, Drop it), held with Undo in the toast like the Inbox's.
export function FactActions({ card, product, onFix, onChanged }: { card: FactCard; product: string; onFix: (instruction: string, asked: string) => void; onChanged: () => void }) {
  if (card.status !== "stale" && card.status !== "removed") return null;
  const id = `fact-${card.status === "stale" ? "again" : "lost"}-${card.claim}`;
  const hold = (label: string, work: () => Promise<unknown>) => holdDecision(product, id, saidOf(label), work, onChanged, () => onChanged());
  const btn = "rounded-md px-2 py-1 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-selection";
  return (
    <span role="group" aria-label={`What to do about “${card.text}”`} className="flex flex-wrap items-center gap-1 px-3 pb-2.5">
      {card.status === "stale" && (
        <button type="button" onClick={() => hold("It's true", () => api.confirmClaim(product, card.claim))} className={cn(btn, "bg-foreground font-medium text-background hover:bg-foreground/85")}>
          It's true
        </button>
      )}
      <button type="button" onClick={() => onFix(fixWordingAsk(card), "Fix the wording")} className={cn(btn, "text-foreground ring-1 ring-border hover:bg-muted")}>
        Fix the wording
      </button>
      <button type="button" onClick={() => hold("Drop it", () => api.dropClaim(product, card.claim))} className={cn(btn, "text-muted-foreground hover:text-foreground")}>
        Drop it
      </button>
    </span>
  );
}
