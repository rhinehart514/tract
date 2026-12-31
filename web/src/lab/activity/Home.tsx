// What else is going on, from the same look everyone gets at everything: words that are yours to post,
// who you're waiting to hear from, what got done with nobody asked, and what happened that nobody is on.

import { useMemo, useState } from "react";
import { partsOfAddress } from "@protocol/client.ts";
import type { Group, Thing } from "@protocol/types.ts";
import { placeQuery, useLook } from "@/lib/protocol";
import { Heard } from "@/now/Heard";
import { PostIt, sayPosted } from "@/now/PostIt";
import { hashOf } from "@/now/where";
import { ActButtons } from "../acts/ActButtons.tsx";
import { useBusinesses } from "../shell/data";

const FEW = 5;
const HEAD = "text-sm text-muted-foreground";
const LINKED = "rounded-item underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60";

export function Home({ onClose }: { onClose: () => void }) {
  const { seen, error } = useLook(useMemo(() => placeQuery(""), []));
  const businesses = useBusinesses();
  const nameOf = (t: Thing) => businesses.find((b) => b.space === partsOfAddress(t.at).space)?.name ?? "";
  const [said, setSaid] = useState("");
  const of = (kind: string): Group | undefined => seen?.groups.find((g) => g.kind === kind);
  const posts = (of("waiting")?.things ?? []).filter((t) => t.state?.id === "post");
  const value = (t: Thing, id: string) => String(t.values?.find((v) => v.id === id)?.value ?? "");
  const open = (t: Thing) => <a href={hashOf(t.at)} onClick={onClose} className={`${LINKED} shrink-0 text-muted-foreground`}>Open<span className="sr-only">: {t.name}</span></a>;
  return (
    <>
      {error && <p role="alert" className="text-sm text-destructive">What happened couldn't be read. {error.message}</p>}
      <p role="status" className="text-sm text-muted-foreground empty:hidden">{said}</p>
      {((seen?.thing?.more?.length ?? 0) > 0 || (seen?.thing?.links?.length ?? 0) > 0) && (
        <section aria-label="On by itself">
          <h3 className={HEAD}>On by itself</h3>
          <ul>
            {seen?.thing?.more?.map((line) => <li key={line} className="py-1 text-sm wrap-anywhere">{line}</li>)}
          </ul>
          {seen?.thing?.links?.map((l) => (
            <a key={l.to} href={hashOf(`${l.to}/flow/new`)} onClick={onClose} className={`${LINKED} text-sm`}>
              Say what should happen
            </a>
          ))}
        </section>
      )}
      {posts.length > 0 && (
        <section aria-label="Yours to post" className="space-y-3">
          <h3 className={HEAD}>Yours to post</h3>
          {posts.map((t) => (
            <div key={t.at} data-at={t.at}>
              <p className="pb-1 text-sm text-muted-foreground">{[nameOf(t), value(t, "who") && `for ${value(t, "who")}`].filter(Boolean).join(" · ")}</p>
              <PostIt words={value(t, "words")} url={/^https?:\/\//i.test(value(t, "url")) ? value(t, "url") : null} onSent={(yes) => void sayPosted(partsOfAddress(t.at).space, t, yes).then((r) => setSaid(r.says))} />
            </div>
          ))}
        </section>
      )}
      {(["sent", "unpaid"] as const).map((kind) => {
        const g = of(kind);
        return (
          g && g.things.length > 0 && (
            <Few key={kind} group={g}>
              {(t) => (
                <li key={t.at} className="space-y-1.5 py-2 text-sm">
                  <p className="wrap-anywhere">
                    <span className="text-muted-foreground">{nameOf(t)} </span>
                    {t.name}
                  </p>
                  <Heard step={t.at} />
                </li>
              )}
            </Few>
          )
        );
      })}
      {of("done") && (of("done")?.things.length ?? 0) > 0 && (
        <Few group={of("done") as Group}>
          {(t) => (
            <li key={t.at + String(t.values?.[0]?.value ?? "")} className="flex items-baseline gap-3 py-2 text-sm">
              <p className={t.state?.tone === "bad" ? "min-w-0 flex-1 text-destructive wrap-anywhere" : "min-w-0 flex-1 wrap-anywhere"}>
                <span className="text-muted-foreground">{nameOf(t)} </span>
                {t.name}
              </p>
              {open(t)}
            </li>
          )}
        </Few>
      )}
      {of("happened") && (of("happened")?.things.length ?? 0) > 0 && (
        <Few group={of("happened") as Group}>
          {(t) => (
            <li key={t.at} className="space-y-1.5 py-2 text-sm">
              <p className="flex items-baseline gap-3 text-muted-foreground">
                <span className="min-w-0 flex-1 wrap-anywhere">{[nameOf(t), t.name].filter(Boolean).join(" · ")}</span>
                {open(t)}
              </p>
              <p className="wrap-anywhere">{t.says}</p>
              <ActButtons on={t.at} can={t.can} name={t.name} small />
            </li>
          )}
        </Few>
      )}
    </>
  );
}

function Few({ group, children }: { group: Group; children: (t: Thing) => React.ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <section aria-label={group.label}>
      <h3 className={HEAD}>{group.label}</h3>
      <ul>{(all ? group.things : group.things.slice(0, FEW)).map(children)}</ul>
      {group.things.length > FEW && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={`${LINKED} text-sm text-muted-foreground`}>
          {all ? "Fewer" : `${group.things.length - FEW} more`}
        </button>
      )}
    </section>
  );
}
