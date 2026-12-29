// Everything's first screen: what needs a yes, answered where it is one after another; what got done
// with nobody asked; and what happened that nobody is on. All of it is what `look` answers at "", in
// the order it gave, so a terminal reads the same morning.

import { useEffect, useRef, useState } from "react";
import type { Address, Can, Group, Thing } from "@protocol/types.ts";
import { dayWords } from "@protocol/words.ts";
import { Say } from "@/components/patterns/Say";
import { Button } from "@/components/ui/button";
import { useKeys } from "@/hooks/useKeys";
import { modalOpen } from "@/lib/focus";
import { cn } from "@/lib/utils";
import { Answer, type Settled } from "./Answer";
import { Heard } from "./Heard";
import { LINK } from "./Detail";
import { postOf, PostIt, sayPosted, type Post } from "./PostIt";
import { Receipt } from "./Things";
import { hashOf, spaceOf } from "./where";

// Longer than this and it's opened before there's a Yes to press: nothing is ever cut beside one.
const LONG = { letters: 700, lines: 14 };
const isLong = (shows: string) => shows.length > LONG.letters || shows.split("\n").length > LONG.lines;
const FEW = 5;
const MOST_WAITING = 30;

const valueOf = (t: Thing | undefined, id: string): string | null => ((v) => (typeof v === "string" && v ? v : null))(t?.values?.find((x) => x.id === id)?.value);
// Said yes to and waiting to go out: the words and where, as the server has them.
export const toPost = (t: Thing) => t.state?.id === "post";
export const theirsIn = (things: Thing[]) => things.filter((t) => t.waits || toPost(t));

// What was done is shown since this device last left. Coming back within half an hour keeps the list:
// a trip to post something mustn't clear it.
const SEEN = "tract:seen";
const AWAY = 30 * 60_000;
const kept = (): string => {
  try {
    return localStorage.getItem(SEEN) ?? "";
  } catch {
    return "";
  }
};
let baseline = kept();
let newest = "";
let left = 0;
if (typeof document !== "undefined") {
  const leave = () => {
    left = Date.now();
    try {
      if (newest) localStorage.setItem(SEEN, newest);
    } catch {
      // A private window keeps nothing: it shows the week again next time.
    }
  };
  window.addEventListener("pagehide", leave);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") leave();
    else if (left && Date.now() - left > AWAY) baseline = kept();
  });
}
const whenOf = (t: Thing) => String(t.values?.find((v) => v.id === "at")?.value ?? "");

const ROW = "scroll-mt-4 border-b border-border py-3 outline-none last:border-0 focus-visible:rounded-item focus-visible:ring-2 focus-visible:ring-selection";
const Head = ({ id, label, n }: { id: string; label: string; n?: number }) => (
  <h2 id={id} tabIndex={-1} className="text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
    {label}
    {n !== undefined && <span className="ml-2 font-normal text-muted-foreground tabular-nums">{n}</span>}
  </h2>
);

interface Answered {
  s: Settled;
  post: Post | null;
  // Copied, or put away: the words fold to a line.
  posted: boolean;
}
// What a person said of words that were theirs to post: the step is where what comes back is said.
interface Sent {
  posted: boolean;
  step: Address | null;
  who: string | null;
  whose: string;
}

export function Morning({ groups, whose, onAct, onLeave }: { groups: Group[]; whose: (space: string) => string; onAct: (on: Address, can: Can) => void; onLeave: (to: string) => void }) {
  const waiting = groups.find((g) => g.kind === "waiting");
  const done = groups.find((g) => g.kind === "done");
  const happened = groups.find((g) => g.kind === "happened");
  // Only what has a yes is a row here; what's finished some other way is a tap further.
  const live = new Map((waiting?.things ?? []).flatMap((t) => (t.waits ? [[t.at, t] as const] : [])));
  const posts = (waiting?.things ?? []).filter(toPost);
  const other = (waiting?.things ?? []).length - theirsIn(waiting?.things ?? []).length;
  const sentGroup = groups.find((g) => g.kind === "sent");
  const unpaid = groups.find((g) => g.kind === "unpaid");
  const [answered, setAnswered] = useState(new Map<string, Answered>());
  const [opened, setOpened] = useState(new Set<string>());
  const [current, setCurrent] = useState("");
  const [said, setSaid] = useState("");
  const [allDone, setAllDone] = useState(false);
  const [allSent, setAllSent] = useState(false);
  const [allUnpaid, setAllUnpaid] = useState(false);
  const [sent, setSent] = useState(new Map<string, Sent>());
  // Rows keep the place they first had, and new ones join at the end: nothing moves under a thumb.
  const [order, setOrder] = useState<string[]>([]);
  const fresh = [...live.keys()].filter((at) => !order.includes(at));
  if (fresh.length) setOrder([...order, ...fresh]);
  const rows = [...order, ...fresh].filter((at) => live.has(at) || answered.has(at)).slice(0, MOST_WAITING + answered.size);
  const open = rows.filter((at) => !answered.has(at));
  // A card answered here carries its own words until the server has them as something to post.
  const postFor = (a: Answered | undefined) => (a?.post ? posts.find((p) => valueOf(p, "words") === a.post?.words) : undefined);
  const claimed = new Set(rows.map((at) => postFor(answered.get(at))?.at));
  const toSend = posts.filter((p) => !claimed.has(p.at) && !sent.has(p.at));
  const solid = open.includes(current) ? current : (open[0] ?? "");
  const root = useRef<HTMLDivElement>(null);

  const rowOf = (at: string) => root.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(at)}"]`);
  // Where to go once this one is settled: the next one still to answer, or failing that what came of it.
  const goTo = useRef<{ from: string; post: boolean } | null>(null);
  useEffect(() => {
    const to = goTo.current;
    if (!to) return;
    goTo.current = null;
    const i = rows.indexOf(to.from);
    const next = to.post ? undefined : [...rows.slice(i + 1), ...rows.slice(0, i)].find((at) => open.includes(at));
    const el = next ? rowOf(next) : rowOf(to.from)?.querySelector<HTMLElement>(to.post ? "[data-copy]" : "[data-receipt]");
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest" });
  });

  const settle = (at: string, s: Settled) => {
    const post = postOf(s);
    setAnswered((m) => new Map(m).set(at, { s, post, posted: false }));
    setSaid(`${s.yes ? "You said yes." : "You said no."} ${post ? "The words are yours to post." : s.says}`);
    goTo.current = { from: at, post: post !== null };
  };
  const posted = (at: string) => {
    setAnswered((m) => ((a) => (a ? new Map(m).set(at, { ...a, posted: true }) : m))(m.get(at)));
    goTo.current = { from: at, post: false };
  };
  // Whether it went out. "Posted" is said on the wake the words came back on.
  const send = async (t: Thing, yes: boolean, row: string) => {
    const r = await sayPosted(spaceOf(t.at), t, yes);
    if (!r.done) return setSaid(r.says);
    const step = t.links?.find((l) => l.as === "step")?.to ?? null;
    setSent((m) => new Map(m).set(row, { posted: yes, step, who: valueOf(t, "who"), whose: nameIn(t) }));
    setSaid(r.says);
    // Posted: stay, where what comes back is said. Not posted: on to the next one.
    if (yes) requestAnimationFrame(() => rowOf(row)?.querySelector<HTMLElement>("[data-receipt]")?.focus());
    else goTo.current = { from: row, post: false };
  };
  const read = (at: string) => {
    setOpened((o) => new Set(o).add(at));
    requestAnimationFrame(() => rowOf(at)?.querySelector<HTMLElement>("[role=group]")?.focus());
  };

  // j and k, or the arrows, go along the rows; y and n answer the one you're on. Nothing is said yes to
  // unread: on a long one, y opens it.
  useKeys((e) => {
    if (modalOpen() || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const on = e.target as HTMLElement;
    if (on !== document.body && !root.current?.contains(on)) return;
    if (on.closest("input,textarea,select,[role=slider],[contenteditable=true]")) return;
    const all = [...(root.current?.querySelectorAll<HTMLElement>("[data-key]") ?? [])];
    const row = on.closest<HTMLElement>("[data-key]");
    const by = e.key === "j" || e.key === "ArrowDown" ? 1 : e.key === "k" || e.key === "ArrowUp" ? -1 : 0;
    const press = (sel: string) => row?.querySelector<HTMLElement>(sel);
    if (by) {
      const i = row ? all.indexOf(row) : by > 0 ? -1 : all.length;
      const next = all[Math.max(0, Math.min(all.length - 1, i + by))];
      next?.focus({ preventScroll: true });
      next?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "y" || e.key === "n") {
      const button = press(`[data-answer="${e.key === "y" ? "yes" : "no"}"]`);
      // A key held down mustn't clear the list.
      if (e.repeat) return;
      if (button) button.click();
      else press("[data-read]")?.click();
    } else if (e.key === "Enter" && on === row) {
      // Never an answer: it opens, or goes to the button that answers.
      const read = press("[data-read]");
      if (read) read.click();
      else (press('[data-copy],[data-answer="yes"],[data-go]') ?? press("a"))?.focus();
    } else return;
    e.preventDefault();
  });

  const lines = (done?.things ?? []).filter((t) => whenOf(t) > baseline);
  const newestSeen = (done?.things ?? []).map(whenOf).sort().at(-1) ?? "";
  useEffect(() => {
    if (newestSeen > newest) newest = newestSeen;
  }, [newestSeen]);
  const nameIn = (t: Thing) => whose(spaceOf(t.at));
  const after = (s: Sent) => (
    <div className="space-y-2">
      <p data-receipt="" tabIndex={-1} className="text-sm text-foreground outline-none">{s.posted ? "Posted." : "Not posted."}</p>
      {s.posted && s.step && <Heard step={s.step} />}
    </div>
  );
  const openLink = (t: Thing, words: string) => (
    <a href={hashOf(t.at)} onClick={() => onLeave(t.at)} className={cn(LINK, "text-muted-foreground pointer-coarse:inline-block pointer-coarse:py-2")}>
      {words}
      <span className="sr-only">: {t.name}</span>
    </a>
  );

  return (
    <div ref={root} className="max-w-[68ch] space-y-8 empty:hidden" onFocus={(e) => setCurrent((e.target as HTMLElement).closest<HTMLElement>("[data-key]")?.dataset.key ?? "")}>
      {rows.length + posts.length + sent.size === 0 && other > 0 && (
        <p className="text-sm">
          <a href="#/waiting" onClick={() => onLeave("?waiting")} className={cn(LINK, "text-muted-foreground pointer-coarse:inline-block pointer-coarse:py-3")}>
            {other} to finish when you like
          </a>
        </p>
      )}
      {rows.length + posts.length + sent.size > 0 && (
        <section aria-labelledby="needs" data-kind="waiting">
          {/* One number: what's really theirs. What can be finished whenever is a quiet line under it. */}
          <Head id="needs" label={waiting?.label ?? "Waiting on you"} n={open.length + posts.filter((t) => !sent.has(t.at)).length} />
          <ul aria-labelledby="needs">
            {[...toSend.map((t) => t.at), ...[...sent.keys()].filter((k) => !answered.has(k))].map((key) => {
              const t = posts.find((p) => p.at === key);
              const done = sent.get(key);
              const who = done ? done.who : valueOf(t, "who");
              const url = valueOf(t, "url");
              return (
                <li key={key} data-key={key} data-at={key} tabIndex={-1} className={ROW}>
                  <p className="flex items-baseline gap-2 pb-1.5 text-xs text-muted-foreground">
                    <span className="min-w-0 flex-1 truncate">
                      {done ? done.whose : t ? nameIn(t) : ""}
                      {who ? ` · for ${who}` : ""}
                    </span>
                    {t && openLink({ ...t, name: who ?? "these words" }, "Open")}
                  </p>
                  {done ? after(done) : t && <PostIt words={valueOf(t, "words") ?? ""} url={url && /^https?:\/\//i.test(url) ? url : null} onSent={(yes) => void send(t, yes, key)} />}
                </li>
              );
            })}
            {rows.map((at) => {
              const a = answered.get(at);
              const t = a?.s.thing ?? live.get(at);
              if (!t) return null;
              const long = t.waits ? isLong(t.waits.plan.shows) : false;
              const mine = postFor(a);
              const who = a?.s.input.who ?? t.waits?.plan.input.who;
              return (
                <li key={at} data-key={at} data-at={at} tabIndex={-1} className={ROW}>
                  <p className="flex items-baseline gap-2 pb-1.5 text-xs text-muted-foreground">
                    {/* Once it's answered the words are gone, so who it was for says which one this was. */}
                    <span className="min-w-0 flex-1 truncate">
                      {nameIn(t)}
                      {typeof who === "string" ? ` · for ${who}` : ""}
                    </span>
                    {openLink(t, "Open")}
                  </p>
                  {a?.post && sent.has(at) ? (
                    after(sent.get(at) as Sent)
                  ) : a?.post && !a.posted ? (
                    mine ? (
                      <PostIt words={a.post.words} url={a.post.url} onSent={(yes) => void send(mine, yes, at)} />
                    ) : (
                      <PostIt words={a.post.words} url={a.post.url} onDismiss={() => posted(at)} />
                    )
                  ) : a ? (
                    <div className="space-y-1">
                      <p data-receipt="" tabIndex={-1} className="text-sm wrap-anywhere text-foreground outline-none">
                        {a.s.yes ? "You said yes. " : "You said no. "}
                        {/* Some answers open with what was just said. */}
                        <Receipt says={a.s.says.replace(/^(You said|Said) (yes|no)\.\s*/, "")} space={spaceOf(a.s.at)} />
                      </p>
                      {a.s.yes && <p className="text-xs text-muted-foreground">{a.s.undo ? `To undo: ${a.s.undo}` : "It can't be undone."}</p>}
                      {a.post && (
                        <Button size="sm" variant="ghost" className="-ml-3.5 pointer-coarse:min-h-11" onClick={() => setAnswered((m) => new Map(m).set(at, { ...a, posted: false }))}>
                          Show the words again
                        </Button>
                      )}
                    </div>
                  ) : long && !opened.has(at) ? (
                    <div className="flex items-center gap-3">
                      <p className="min-w-0 flex-1 text-sm wrap-anywhere text-foreground">{t.name}</p>
                      <Button data-read="" size="sm" variant="secondary" className="pointer-coarse:min-h-11" aria-label={`Read, then answer: ${t.name}`} onClick={() => read(at)}>
                        Read
                      </Button>
                    </div>
                  ) : (
                    <Answer thing={t} named quiet={at !== solid} onSettled={(s) => settle(at, s)} />
                  )}
                </li>
              );
            })}
          </ul>
          {other > 0 && (
            <p className="pt-2 text-xs">
              <a href="#/waiting" onClick={() => onLeave("?waiting")} className={cn(LINK, "text-muted-foreground pointer-coarse:inline-block pointer-coarse:py-3")}>
                {other} to finish when you like
              </a>
            </p>
          )}
        </section>
      )}
      <Say wait={100}>{said}</Say>

      {lines.length > 0 && (
        <section aria-labelledby="done">
          <Head id="done" label={done?.label ?? "Done without you"} n={lines.length} />
          <ul aria-labelledby="done">
            {(allDone ? lines : lines.slice(0, FEW)).map((t) => (
              <li key={t.at + whenOf(t)} data-key={`done ${t.at}`} tabIndex={-1} className={cn(ROW, "flex items-baseline gap-3 py-2")}>
                <p className="min-w-0 flex-1 text-sm wrap-anywhere text-foreground">
                  <span className="text-muted-foreground">{nameIn(t)} </span>
                  {t.state?.tone === "bad" && <span className="sr-only">{t.state.label}: </span>}
                  <span className={t.state?.tone === "bad" ? "text-destructive" : ""}>{t.name}</span>
                </p>
                <span className="shrink-0 text-xs">{openLink(t, "Open")}</span>
              </li>
            ))}
          </ul>
          {lines.length > FEW && (
            <Button size="sm" variant="ghost" aria-expanded={allDone} className="-ml-3.5 pointer-coarse:min-h-11" onClick={() => setAllDone(!allDone)}>
              {allDone ? "Fewer" : `${lines.length - FEW} more`}
            </Button>
          )}
        </section>
      )}

      {sentGroup && sentGroup.things.length > 0 && (
        <section aria-labelledby="sent">
          <Head id="sent" label={sentGroup.label} n={sentGroup.total} />
          <ul aria-labelledby="sent">
            {/* One just marked posted has its buttons above already. */}
            {(allSent ? sentGroup.things : sentGroup.things.slice(0, FEW)).filter((t) => ![...sent.values()].some((s) => s.step === t.at)).map((t) => (
              <li key={t.at} data-key={t.at} data-at={t.at} tabIndex={-1} className={cn(ROW, "flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4")}>
                <p className="min-w-0 flex-1 text-sm wrap-anywhere text-foreground">
                  <span className="text-muted-foreground">{nameIn(t)} </span>
                  {t.name}
                </p>
                <Heard step={t.at} />
              </li>
            ))}
          </ul>
          {sentGroup.things.length > FEW && (
            <Button size="sm" variant="ghost" aria-expanded={allSent} className="-ml-3.5 pointer-coarse:min-h-11" onClick={() => setAllSent(!allSent)}>
              {allSent ? "Fewer" : `${sentGroup.things.length - FEW} more`}
            </Button>
          )}
        </section>
      )}

      {unpaid && unpaid.things.length > 0 && (
        <section aria-labelledby="unpaid">
          <Head id="unpaid" label={unpaid.label} n={unpaid.total} />
          <ul aria-labelledby="unpaid">
            {(allUnpaid ? unpaid.things : unpaid.things.slice(0, FEW)).filter((t) => ![...sent.values()].some((s) => s.step === t.at)).map((t) => (
              <li key={t.at} data-key={t.at} data-at={t.at} tabIndex={-1} className={cn(ROW, "flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4")}>
                <p className="min-w-0 flex-1 text-sm wrap-anywhere text-foreground">
                  <span className="text-muted-foreground">{nameIn(t)} </span>
                  {t.name}
                </p>
                <Heard step={t.at} />
              </li>
            ))}
          </ul>
          {unpaid.things.length > FEW && (
            <Button size="sm" variant="ghost" aria-expanded={allUnpaid} className="-ml-3.5 pointer-coarse:min-h-11" onClick={() => setAllUnpaid(!allUnpaid)}>
              {allUnpaid ? "Fewer" : `${unpaid.things.length - FEW} more`}
            </Button>
          )}
        </section>
      )}

      {happened && happened.things.length > 0 && (
        <section aria-labelledby="happened">
          <Head id="happened" label={happened.label} n={happened.total} />
          <ul aria-labelledby="happened">
            {happened.things.map((t) => (
              <li key={t.at} data-key={t.at} data-at={t.at} tabIndex={-1} className={cn(ROW, "flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4")}>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">
                    {nameIn(t)} · {t.name}
                    {t.day ? ` · ${dayWords(t.day)}` : ""}
                  </p>
                  <p className="text-sm wrap-anywhere text-foreground">{t.says}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-xs">
                  {(t.can ?? []).map((c) => (
                    <Button key={c.act} data-go="" size="sm" variant="secondary" className="pointer-coarse:min-h-11" onClick={() => onAct(t.at, c)}>
                      {c.label}
                    </Button>
                  ))}
                  {openLink(t, "Open")}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
