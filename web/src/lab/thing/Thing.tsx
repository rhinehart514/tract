// One thing by its address, read in place: its sentence, its numbers, its words, what it's tied to, and
// what can be done. What waits on a yes is answered over its own words. Asking about it goes in the
// input, which knows it's what you're looking at.

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import type { Address, Thing } from "@protocol/types.ts";
import { valueText } from "@protocol/words.ts";
import { addDays, shortDay } from "@core/dates.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { useKeys } from "@/hooks/useKeys";
import { modalOpen } from "@/lib/focus";
import { sayMine } from "@/lib/protocol";
import { Answer } from "@/now/Answer";
import { Chart, Days } from "@/now/Chart";
import { Heard } from "@/now/Heard";
import type { Span } from "@/now/Line";
import { Fields, linksBeside, RecordParts } from "@/environment/records";
import { postOf, PostIt, sayPosted, type Post } from "@/now/PostIt";
import { hashOf } from "@/now/where";
import { ActButtons } from "../acts/ActButtons.tsx";
import { setHere, useHere } from "../shell/ctx";
import { receiptWords, useLookAt } from "../shell/data";
import { Records } from "./Records.tsx";
import { isSum, Worth } from "./Worth.tsx";

const link = "rounded-item underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/60";
// Drawn here in a form of their own, so they aren't offered twice.
const OWN = new Set(["predict", "assume", "heard", "posted", "not-posted"]);
const same = (a: string, b: string) => a.toLowerCase().replace(/\W+/g, "") === b.toLowerCase().replace(/\W+/g, "");

// The one thing missing before anyone hears from you, filled in where it's asked for. Pressing Save is
// the yes, over the words in the three fields.
function Predict({ space, at, onSaved }: { space: string; at: Address; onSaved: (says: string) => void }) {
  const [says, setSays] = useState("");
  const [pass, setPass] = useState("");
  const [by, setBy] = useState("");
  const [out, setOut] = useState<{ says: string; bad: boolean } | null>(null);
  const field = "w-full min-w-0 rounded-tile bg-surface px-3 py-2 text-sm ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:text-base";
  const save = async () => {
    const r = await sayMine({ space, act: "predict", on: at, input: { says: says.trim(), pass: pass.trim(), by } }).then(receiptWords, (e: Error) => ({ says: e.message, bad: true }));
    setOut(r);
    // Written, it can leave this address: what came of it is said by the page.
    if (!r.bad) onSaved(r.says);
  };
  return (
    <form
      aria-label="Write what you expect back"
      className="mt-5 space-y-3 rounded-panel bg-background p-5 text-sm shadow-card"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="font-medium">Write what you expect back, before anyone hears from you</p>
      <label className="block">What you expect<input required value={says} onChange={(e) => setSays(e.target.value)} className={field} /></label>
      <label className="block">What has to happen<input required placeholder="3 reply" value={pass} onChange={(e) => setPass(e.target.value)} className={field} /></label>
      <label className="block">By when<input required type="date" value={by} onChange={(e) => setBy(e.target.value)} className={field} /></label>
      {out && <p role="status" className={out.bad ? "text-destructive" : "text-muted-foreground"}>{out.says}</p>}
      <button type="submit" className="rounded-full bg-primary px-4 py-2 text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60">Save the prediction</button>
    </form>
  );
}

export function ThingScreen({ at }: { at: Address }) {
  const { seen, error, tick } = useLookAt(at);
  const t = seen?.thing;
  const space = partsOfAddress(at).space;
  const [said, setSaid] = useState("");
  // Words just said yes to are theirs to post.
  const [post, setPost] = useState<Post | null>(null);
  const name = t?.name;
  useLayoutEffect(() => {
    if (name) document.title = `${name} · Tract`;
  }, [name]);
  useEffect(() => {
    if (name) setHere({ selection: [{ at, name }] });
    return () => setHere({ selection: [] });
  }, [at, name]);
  if (!t)
    // Answered, a thing can leave its address: what came of it is said, not that it couldn't be read.
    return error && said ? (
      <div className="mx-auto max-w-2xl p-8">
        <p role="status" className="text-base">{said}</p>
        <a href={hashOf(space)} className={`${link} mt-4 inline-block text-sm`}>Back to the business</a>
      </div>
    ) : error ? (
      <div className="mx-auto max-w-2xl p-8">
        <p className="text-base">That isn't here.</p>
        {/* How the record names its kinds is nobody's business on screen. */}
        <p className="mt-1 text-sm text-muted-foreground">{/no kind called|^Which one\?/.test(error.message) ? "There's nothing at that address." : error.message}</p>
        <a href={hashOf(space)} className={`${link} mt-4 inline-block text-sm`}>Back to the business</a>
      </div>
    ) : (
      <div className="mx-auto w-full max-w-2xl space-y-3 p-8" aria-busy="true" aria-label="Loading"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-40 w-full rounded-panel" /></div>
    );
  // What's on the card to be said yes to isn't printed again around it.
  const asked = t.waits?.plan.shows ?? "";
  const lines = (t.more ?? []).filter((m) => (!t.says || !same(m, t.says)) && !asked.includes(m.trim()));
  // A long answer is cut short at the top and given whole below: once is enough.
  const whole = lines.some((m) => m.startsWith((t.says ?? "").replace(/(…|\.\.\.)$/, "")));
  const can = (t.can ?? []).filter((c) => !OWN.has(c.act));
  const assume = t.can?.find((c) => c.act === "assume");
  const heard = t.can?.some((c) => c.act === "heard");
  const toPost = t.state?.id === "post" ? t.values?.find((v) => v.id === "words")?.value : undefined;
  const url = String(t.values?.find((v) => v.id === "url")?.value ?? "");
  const values = (t.values ?? []).filter((v) => (!assume || !isSum(v)) && !(toPost && (v.id === "words" || v.id === "url")));
  const predict = !t.waits && (t.can ?? []).some((c) => c.act === "predict");
  const links = linksBeside(t.links ?? [], values).filter((l) => l.to !== at);
  // A kind this business was taught to keep.
  const own = partsOfAddress(at).kind.includes("/");
  return (
    <article className="mx-auto w-full max-w-2xl px-4 pt-4 pb-8 sm:px-6">
      <p className="text-sm text-muted-foreground">
        {[t.state?.label, t.day ? shortDay(t.day) : "", t.by?.name].filter(Boolean).join(" · ")}
      </p>
      <h1 className="mt-1 text-2xl font-medium tracking-tight text-balance wrap-anywhere">{t.name}</h1>
      {t.says && !whole && !same(t.says, t.name) && !asked.includes(t.says) && <p className="mt-3 text-base leading-relaxed whitespace-pre-wrap wrap-anywhere">{t.says}</p>}
      {t.waits && (
        <div className="mt-5 rounded-panel bg-background p-5 shadow-card">
          <Answer thing={t} onSettled={(s) => (setSaid(`${s.yes ? "You said yes." : "You said no."} ${s.says}`), setPost(postOf(s)))} />
        </div>
      )}
      {typeof toPost === "string" ? (
        <div className="mt-5">
          <PostIt words={toPost} url={/^https?:\/\//i.test(url) ? url : null} onSent={(yes) => void sayPosted(space, t, yes).then((r) => setSaid(r.says))} />
        </div>
      ) : (
        post && (
          <div className="mt-5">
            <PostIt {...post} onDismiss={() => setPost(null)} />
          </div>
        )
      )}
      {heard && <div className="mt-5"><Heard step={at} /></div>}
      {predict && <Predict space={space} at={at} onSaved={setSaid} />}
      {said && <p role="status" className="mt-3 text-sm text-muted-foreground">{said}</p>}
      {assume && <div className="mt-5"><Worth key={at} at={at} can={assume} values={t.values ?? []} /></div>}
      {t.series?.some((x) => x.days.length) && <Numbers thing={t} />}
      {own && (
        <div className="mt-5 space-y-4 text-sm">
          {values.length > 0 && <Fields values={values} links={t.links ?? []} own />}
          {/* What names it is listed with everything else in it, below. */}
          <RecordParts key={at} t={t} groups={[]} />
        </div>
      )}
      {!own && values.length > 0 && (
        <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3">
          {values.slice(0, 12).map((v) => (
            <div key={v.id}>
              <dt className="text-sm text-muted-foreground">{v.label}</dt>
              <dd className="text-2xl font-medium tracking-tight tabular-nums">{v.value === null ? <span className="text-muted-foreground">not known</span> : typeof v.value === "number" ? valueText(v) : v.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {lines.length > 0 && (
        <div className="mt-5 space-y-2 rounded-panel bg-background p-5 text-sm leading-relaxed shadow-card">
          {lines.slice(0, 40).map((m, i) => <p key={`${i}-${m}`} className="whitespace-pre-wrap wrap-anywhere">{m}</p>)}
        </div>
      )}
      {links.length > 0 && (
        <ul className="mt-5 divide-y divide-foreground/10 text-sm">
          {links.slice(0, 12).map((l) => (
            <li key={`${l.as}-${l.to}`} className="flex items-baseline gap-3 py-2">
              <span className="w-24 shrink-0 text-muted-foreground">{l.as}</span>
              <a href={hashOf(l.to)} className="min-w-0 truncate outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60">{l.name ?? l.to}</a>
            </li>
          ))}
        </ul>
      )}
      {t.open && (
        <p className="mt-5 text-sm">
          <a href={t.open.url} target="_blank" rel="noreferrer" className={link}>{t.open.label}<span className="sr-only">, in a new tab</span></a>
        </p>
      )}
      {(seen?.groups.some((g) => g.total > 0) ?? false) && <div className="mt-6"><Records at={at} groups={seen?.groups ?? []} tick={tick} open={["idea", "evidence"]} /></div>}
      <ActButtons on={at} can={can} className="mt-6" />
    </article>
  );
}

// Its numbers through time, with days that can be picked: what's asked next is about those days.
export function Numbers({ thing }: { thing: Thing }) {
  const [point, setPoint] = useState<string | null>(null);
  // Kept where the input can read them, and put them down.
  const span: Span | null = useHere().days;
  const setSpan = (days: Span | null) => setHere({ days });
  const [from, to] = useMemo(() => {
    const days = (thing.series ?? []).flatMap((x) => x.days.map((d) => d[0])).sort();
    const first = days[0] ?? "";
    const last = days.at(-1) ?? "";
    return [first, last > first ? last : addDays(first, 1)];
  }, [thing.series]);
  const time = { from, to, point, span, onPoint: setPoint, onSpan: setSpan };
  useEffect(() => () => setHere({ days: null }), []);
  useKeys((e) => {
    if (e.key !== "Escape" || e.defaultPrevented || modalOpen() || !(point || span)) return;
    e.preventDefault();
    if (point) setPoint(null);
    else setSpan(null);
  }, { capture: true });
  return (
    <div className="mt-5 rounded-panel bg-background p-4 shadow-card">
      <Days time={time} seen={[]} />
      <Chart thing={thing} time={time} marks={[]} />
    </div>
  );
}
