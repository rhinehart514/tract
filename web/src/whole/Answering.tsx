// Answering somebody: their words first and large, then the answer, yours to change. One press says yes to
// exactly those words, copies them and opens where they go; Cofork sends nothing, so the last step is
// saying it went out.

import { useEffect, useRef, useState } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import type { Thing } from "@protocol/types.ts";
import { brandAt, brandName } from "@core/brands.ts";
import { shortDay } from "@core/dates.ts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/patterns/Skeleton";
import { useKeys } from "@/hooks/useKeys";
import { note } from "@/lab/shell/ctx";
import { useLookAt } from "@/lab/shell/data";
import { answer, askFor, askId, client, seeAgain } from "@/lib/protocol";
import { LogoTile } from "@/logos/Logo";
import { sayPosted } from "@/now/PostIt";
import { wordsOf, type Lead } from "./deck";
import type { Leads } from "./Lead";

type Card = Extract<Lead, { is: "answer" | "post" }>;
const web = (url: unknown): string | null => (typeof url === "string" && /^https?:\/\//i.test(url) ? url : null);
const flat = (s: string): string => s.replace(/\s+/g, " ").trim();
// Cofork adds a name to its own links so what comes back can be counted. Nothing else may differ.
const bare = (s: string): string => flat(s).replace(/([?&])(ref|client_reference_id)=f\d+/g, "$1").replace(/[?&]+(?=\s|$|[.,)])/g, "");
// The ask that stands for these words now: their address and the exact plan a yes would cover.
const askedNow = async (space: string, item: unknown): Promise<Thing | null> => {
  const s = await (await client()).look({ at: space, kind: "waiting", limit: 200 });
  return s.groups.flatMap((g) => g.things).find((t) => t.waits?.plan.act === "go-on" && t.waits.plan.input.item === item) ?? null;
};

// Cofork moves a step on a moment after a yes, so saying it went out may come first. It waits for that.
const posting = async (at: string): Promise<Thing | null> => {
  for (const end = Date.now() + 20_000; Date.now() < end; await new Promise((r) => setTimeout(r, 400))) {
    const t = (await (await client()).look({ at })).thing;
    if (t?.state?.id === "post") return t;
  }
  return null;
};

export function Answering({ card: c, of, close }: { card: Card; of: Leads; close: () => void }) {
  const t = c.theirs;
  const asked = useLookAt(c.is === "answer" ? c.at : null);
  const wake = useLookAt(c.wake ?? null).seen?.thing ?? null;
  const plan = asked.seen?.thing?.waits ?? null;
  const agreed = wake?.state?.id === "post";
  const given = agreed ? wordsOf(wake, "words") : typeof plan?.plan.input.words === "string" ? plan.plan.input.words : "";
  const url = web(agreed ? wordsOf(wake, "url") : plan?.plan.input.url) ?? web(t?.url);
  const [text, setText] = useState<string | null>(null);
  const [step, setStep] = useState<"write" | "busy" | "sent">(c.is === "post" ? "sent" : "write");
  const [sent, setSent] = useState("");
  const [wrong, setWrong] = useState("");
  const [copied, setCopied] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const words = text ?? given;
  const place = url ? brandAt(url) : null;
  const where = place ? brandName(place) : url ? "their page" : null;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, 360)}px`;
  }, [words, step]);
  const copy = (w: string) => {
    if (url) window.open(url, "_blank", "noopener,noreferrer");
    navigator.clipboard.writeText(w).then(() => setCopied(url ? `Copied, and ${where} opened in another tab. Paste it there.` : "Copied. Paste it where you’re talking."), () => setCopied("Couldn’t copy here. Select the words above instead."));
  };
  const yes = async () => {
    if (step !== "write" || !plan || !flat(words)) return;
    setStep("busy");
    setWrong("");
    try {
      let at = c.at;
      let digest = plan.digest;
      let final = given;
      if (flat(words) !== flat(given)) {
        const can = wake?.can?.find((k) => k.act === "hand-back");
        if (!can || !c.wake) throw new Error("These words can’t be changed here any more.");
        const r = await askFor({ id: askId(), space: c.space, can, on: c.wake, input: { says: "In your own words.", words, ...(url ? { url } : {}) } });
        if (r.was !== "done") throw new Error("says" in r ? r.says : "That changed. Read it again.");
        const now = await askedNow(partsOfAddress(c.wake).space, plan.plan.input.item);
        final = typeof now?.waits?.plan.input.words === "string" ? now.waits.plan.input.words : "";
        if (!now?.waits || bare(final) !== bare(words)) throw new Error("Your words are kept, and they read differently there. Read them again before you say yes.");
        at = now.at;
        digest = now.waits.digest;
      }
      const r = await answer(at, digest, true);
      if (r.was !== "done") throw new Error("says" in r ? r.says : "It wasn’t taken. Try again.");
      setSent(final);
      setStep("sent");
      copy(final);
      seeAgain();
    } catch (e) {
      setWrong(`${(e as Error).message} Nothing was sent.`);
      setStep("write");
    }
  };
  const no = () => {
    if (!plan) return;
    of.done(c.key, () => answer(c.at, plan.digest, false).then((r) => (r.was === "done" ? { says: "You said no. Nothing was sent.", bad: false } : { says: ("says" in r && r.says) || "It wasn’t taken.", bad: true })));
    close();
  };
  // Said on the step itself, once Cofork has moved it there.
  const went = (out: boolean) => {
    const at = c.wake;
    if (!at) return note("That can’t be said here any more.", true);
    of.done(c.key, async () => {
      const t = await posting(at);
      if (!t) return { says: "Your yes is still being written down. Say it went out again in a moment.", bad: true };
      const r = await sayPosted(c.space, t, out);
      return { says: r.says, bad: !r.done };
    });
    close();
  };
  useKeys((e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && step === "write") {
      e.preventDefault();
      void yes();
    }
  }, { capture: true });
  const final = sent || given;
  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 md:p-6">
      {t && (
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">{place && <LogoTile brand={place} size="sm" />}<span className="font-medium text-foreground">{t.who}</span>{t.day && shortDay(t.day)}{url && <a href={url} target="_blank" rel="noreferrer" className="rounded-item underline decoration-border underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60">See it there</a>}</p>
          {t.words ? <blockquote className="max-w-[34ch] text-2xl leading-snug tracking-tight text-pretty wrap-anywhere whitespace-pre-wrap md:max-w-[40ch]">“{t.words}”</blockquote> : <p className="text-sm text-muted-foreground">Nothing they said is on record. This is the first they’d hear from you.</p>}
        </div>
      )}
      {!given && step !== "sent" ? (asked.error || (asked.seen && !plan) ? <p className="text-sm">{asked.error?.message ?? "This was answered already."}</p> : <Skeleton className="h-32 rounded-tile" />) : step === "sent" ? (
        <div className="space-y-3 border-t border-border pt-4">
          <p className="text-sm text-muted-foreground">Your answer. You said yes to it, and sending it is yours.</p>
          <p className="max-w-[60ch] text-base wrap-anywhere whitespace-pre-wrap select-text">{final}</p>
          <p role="status" className="text-sm text-muted-foreground empty:hidden">{copied}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant={copied || sent ? "secondary" : "default"} className="pointer-coarse:min-h-11" onClick={() => copy(final)}>{url ? `Copy and open ${where}` : "Copy"}</Button>
            <span className="pl-1 text-sm">Did it go out?</span>
            <Button variant={copied || sent ? "default" : "secondary"} className="pointer-coarse:min-h-11" onClick={() => went(true)}>Yes, it’s sent</Button>
            <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={() => went(false)}>I won’t send it</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3 border-t border-border pt-4">
          <label className="block space-y-1.5"><span className="flex justify-between text-sm text-muted-foreground"><span>Your answer{plan?.plan.by.name && plan.plan.by.name !== "Tract" ? `, drafted by ${plan.plan.by.name}` : ", drafted for you"}</span>{text !== null && flat(text) !== flat(given) && <span>Changed by you</span>}</span>
            <textarea ref={box} value={words} onChange={(e) => setText(e.target.value)} rows={4} className="w-full resize-none rounded-tile bg-background px-3 py-2.5 text-base leading-relaxed ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-selection" />
          </label>
          <p role="alert" className="text-sm text-destructive empty:hidden">{wrong}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button data-answer="yes" aria-disabled={step === "busy" || !plan} className="aria-disabled:opacity-50 pointer-coarse:min-h-11" onClick={() => void yes()}>{url ? `Yes, copy it and open ${where}` : "Yes, copy it"}<kbd className="font-sans text-xs text-primary-foreground/60 pointer-coarse:hidden">⌘↵</kbd></Button>
            <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={close}>Not now</Button>
            <Button data-answer="no" variant="ghost" className="pointer-coarse:min-h-11" onClick={no}>Don’t answer</Button>
          </div>
          <p className="text-xs text-muted-foreground">It goes to {t?.who ?? "them"} only when you send it. Cofork sends nothing.</p>
        </div>
      )}
    </div>
  );
}
