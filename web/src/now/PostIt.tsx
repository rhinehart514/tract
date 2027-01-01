// Words a person has said yes to are theirs to post: Tract sends nothing. So they stay in front of them,
// whole, with one press to copy them and go where they're posted, until they put it away.

import { X } from "lucide-react";
import { useState } from "react";
import type { Thing } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { brandAt, brandName } from "@core/brands.ts";
import { askFor, askId } from "@/lib/protocol";
import { cn } from "@/lib/utils";
import { LogoTile } from "@/logos/Logo";
import type { Settled } from "./Answer";

export interface Post {
  words: string;
  url: string | null;
}
// What a yes left to be posted, if it left anything.
export const postOf = (s: Settled): Post | null => {
  if (!s.yes || typeof s.input.words !== "string") return null;
  const url = s.input.url;
  // Only a page on the web is opened: what's in `url` came from outside.
  return { words: s.input.words, url: typeof url === "string" && /^https?:\/\//i.test(url) ? url : null };
};

// Said on the thing that waits to be posted: that it went out, or that it didn't. What to tell the person.
export const sayPosted = async (space: string, t: Thing, posted: boolean): Promise<{ done: boolean; says: string }> => {
  const can = t.can?.find((c) => c.act === (posted ? "posted" : "not-posted"));
  if (!can) return { done: false, says: "That can't be done here right now." };
  try {
    const r = await askFor({ id: askId(), space, can, on: t.at, input: {} });
    if (r.was !== "done") return { done: false, says: "says" in r ? r.says : "That changed. Press it again." };
    return { done: true, says: posted ? "Posted." : "Stopped. Nothing was posted." };
  } catch (e) {
    return { done: false, says: `${(e as Error).message} Nothing was said.` };
  }
};

// `onSent`: where a person can say whether it went out, asked once they've had the words to hand.
export function PostIt({ words, url, onDismiss, onSent, flat = false }: Post & { flat?: boolean; onDismiss?: () => void; onSent?: (posted: boolean) => void }) {
  const [said, setSaid] = useState("");
  // Kept, because posting means leaving this page, and often a reload on the way back.
  const key = `tract:copied:${words}`;
  const [copied, setCopied] = useState(() => {
    try {
      return sessionStorage.getItem(key) !== null;
    } catch {
      return false;
    }
  });
  const go = () => {
    // Both start inside the press, or a browser refuses the second.
    const clip = navigator.clipboard.writeText(words);
    if (url) window.open(url, "_blank", "noopener,noreferrer");
    clip.then(
      () => {
        setSaid("Copied.");
        setCopied(true);
        try {
          sessionStorage.setItem(key, "1");
        } catch {
          // A private window keeps nothing: it's asked again after the next copy.
        }
      },
      () => setSaid("Couldn't copy. Select the words above."),
    );
  };
  const there = url ? brandAt(url) : null;
  return (
    <section aria-label="Yours to post" className={cn("w-full space-y-2 text-left", flat ? "px-1" : "rounded-panel bg-background p-4 shadow-float ring-1 ring-border")}>
      <div className="flex items-start gap-2">
        <p data-scroll className="max-h-40 min-w-0 flex-1 overflow-y-auto text-lg leading-snug wrap-anywhere whitespace-pre-wrap text-foreground select-text">
          {words}
        </p>
        {onDismiss && (
          <Button variant="ghost" size="icon" className="-mt-1 -mr-1 size-8 shrink-0 pointer-coarse:size-11" aria-label="Done with these words" onClick={onDismiss}>
            <X />
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button data-copy="" variant={copied && onSent ? "secondary" : "default"} className="pointer-coarse:min-h-11" onClick={go}>
          {there && <LogoTile brand={there} size="sm" className="-ml-1" />}
          {url ? `Copy and open${there ? ` ${brandName(there)}` : ""}` : "Copy"}
        </Button>
        <p role="status" className="text-xs text-muted-foreground">
          {said}
        </p>
      </div>
      {onSent && copied && (
        <div role="group" aria-label="Posted?" className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-foreground">Posted?</span>
          <Button className="pointer-coarse:min-h-11" onClick={() => onSent(true)}>Yes, posted</Button>
          <Button variant="secondary" className="pointer-coarse:min-h-11" onClick={() => onSent(false)}>Didn't</Button>
        </div>
      )}
    </section>
  );
}
