// What waits on you, for one product: the only list in Tract that asks for a click. The
// server decides what's on it (a call to make, a bet to write, words to send or publish,
// a fact nothing proves, something someone said, a rule Claude proposes); each row has
// one obvious action. The first row's action is the screen's one solid button.

import { localDay } from "@core/dates.ts";
import { unquote } from "@core/claimtext.ts";
import { agentWork, branchOf } from "@core/decide.ts";
import { faceName } from "@core/shapes.ts";
import { useState } from "react";
import type { Bet, GateItem, Stage } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { holdDecision, saidOf } from "@/lib/held";
import { cn } from "@/lib/utils";

export type GateActions = {
  // Put the cursor in the prediction's first blank: the open branch's, or the named branch's, opened first.
  bet: (branch?: string) => void;
  openAsset: (id: string) => void;
  ask: (instruction: string, asked: string) => void;
  ship: () => void;
  // Show the bet's card, where it's counted by hand or from a tool and called: the open branch's, or the named one's.
  count: (branch?: string) => void;
  // Main and its branches side by side, where a branch merges.
  compare: () => void;
};

const todayIso = () => localDay();

// Claude writes a reply to what someone said, as copy waiting for your yes. It never sends.
const replyAsk = (id: number): string =>
  [
    `Write a reply to what someone said (signal ${id}). Read it with get_signals and the facts with get_offer.`,
    `Then call suggest_asset with a new asset_id "reply-${id}", kind post (or email, with their address as to, if they gave one), and replies [${id}]. Plain and short, in their words where they fit, facts as worded, one ask. Don't send or post anything.`,
  ].join(" ");

// Someone answered and waits on your word back: Claude reads their thread and drafts the reply, as
// copy waiting for your yes. It never sends.
const personAsk = (entity: number): string =>
  [
    `Someone is waiting on your answer (entity ${entity}). Read their thread with get_relationships: what they said, what went to them, and what came back last. Read the facts with get_offer.`,
    `Then call suggest_asset with a new asset_id "reply-person-${entity}", kind email with their address as to if they have one (else kind post). Plain and short, answer what came back last, facts as worded, one ask. Keep any promise you make dated. Don't send or post anything.`,
  ].join(" ");

// People asked for something and it shipped: Claude drafts one email filled in for each of them, as
// copy waiting for your yes (read a sample, approve the template). It never sends.
const askedAsk = (theme: string, signals: number[], asset: string): string =>
  [
    `People asked for "${theme}" (signals ${signals.join(", ")}) and it just shipped. Read what each said with get_signals, and who they are with get_relationships (stage asked).`,
    `Then call suggest_asset once with asset_id "${asset}", kind email, replies [${signals.join(", ")}], and items: one per person with an email address (to: their address, with: { name: their first name }). One short email that tells them it shipped, in their words where they fit, facts as worded, {item.name} where the name goes. Never put a name or an address in the title or body. Don't send anything.`,
  ].join(" ");

// Several people asked about one thing: Claude drafts a reply to each, as copy waiting for your yes.
const repliesAsk = (theme: string, signals: number[]): string =>
  [
    `${signals.length} people asked about "${theme}" (signals ${signals.join(", ")}). Read what each said with get_signals and the facts with get_offer.`,
    `Then write a reply to each: suggest_asset with a new asset_id "reply-<signal id>", kind post (or email, with their address as to, if they gave one), and replies [that signal id]. Plain and short, in their words where they fit, facts as worded, one ask. Don't send or post anything.`,
  ].join(" ");

// A fact whose proof left the code: Claude finds where the code does it now and proposes the fix,
// which comes back here as a proposal to accept or reject.
const proofAsk = (claim: string): string =>
  [
    `The fact "${claim}" (get_offer) has no proof in the code any more. Search the repo for where the code does this now.`,
    `Then call propose_fact_change for this fact with one of: a new proof (path#phrase, the phrase copied exactly from the code; pick words that name what the code does and survive small edits, like a function or constant name, a string the user sees, or a comment, never a slice of a regular expression), new wording if the code now does something a little different, or drop: true if the product no longer does this. Give a short rationale in plain words.`,
    `Don't change anything else.`,
  ].join(" ");

// The one obvious action on an item, wherever it shows: the Inbox, the phone deck, the portfolio
// home. `run` acts right where you are, through the same person-only calls the Inbox makes; an
// action without it needs the product's board (the bet, the copy, Claude), so `open` takes it there.
// `hold`: a decision that waits a few seconds with Undo in the toast before it's sent (lib/held.ts);
// starting work or opening a page goes at once. An action with neither `run` nor `open` opens the item
// in its product's Inbox, where every way to settle it sits.
// `noAgent`: nothing can pick up an ask right now, so an action that only asks Claude would dead-end;
// it opens the item instead. Leave it out where the item is already open (the Inbox's own rows).
export type MainAction = { label: string; run?: () => Promise<unknown>; open?: (a: GateActions) => void; hold?: boolean };
export const mainOf = (t: GateItem, product: string, bet: Bet | null, noAgent = false): MainAction | null => {
  const claim = t.ref?.claim ?? "";
  switch (t.kind) {
    case "call": {
      if (t.id.startsWith("merge-")) return { label: "Compare, then merge", open: (a) => a.compare() };
      const branch = branchOf(t);
      if (branch) return { label: "Open the branch", open: (a) => a.count(branch) };
      return bet?.stage === "killed" ? { label: "Bring it back", open: (a) => a.count() } : { label: "Keep or kill", open: (a) => a.count() };
    }
    case "bet":
      return { label: t.title.startsWith("Finish") ? "Finish it" : "Write it", open: (a) => a.bet(branchOf(t) ?? undefined) };
    case "count": {
      // The change to the product's code that makes the bet countable stands in for the count.
      const change = t.ref?.change;
      return change !== undefined ? { label: "Prepare the PR", run: () => api.startChange(change) } : { label: "Count it", open: (a) => a.count(branchOf(t) ?? undefined) };
    }
    case "copy":
    case "alert": {
      const asset = t.ref?.asset;
      if (!asset) return null;
      return { label: t.kind === "alert" ? "Fix the words" : t.title.startsWith("Read") ? "Read" : "Open", open: (a) => a.openAsset(asset) };
    }
    case "fact":
      if (!claim) return null;
      if (t.id.startsWith("fact-lost-")) return noAgent ? { label: "Fix or drop it" } : { label: "Ask Claude to fix it", open: (a) => a.ask(proofAsk(claim), "Fix this fact") };
      return { label: "It's true", run: () => api.confirmClaim(product, claim), hold: true };
    case "ship":
      return { label: "Write it up", open: (a) => a.ship() };
    case "asked": {
      // Only words suggest it shipped: the person says so, and "it shipped" is drafted to those who asked.
      if (t.id.startsWith("maybe-shipped-")) {
        const theme = t.ref?.theme ?? "";
        return { label: "Yes, it shipped", run: () => api.settleShipped(product, theme, true), hold: true };
      }
      if (t.ref?.asset) {
        const asset = t.ref.asset;
        return { label: t.sub.startsWith("Approved") ? "Send them" : "Read the replies", open: (a) => a.openAsset(asset) };
      }
      const { theme = "", signals = [] } = t.ref ?? {};
      return { label: "Draft the replies", open: (a) => a.ask(askedAsk(theme, signals, t.id), "Draft the replies") };
    }
    case "find": {
      const { signal, signals, asset, theme = "" } = t.ref ?? {};
      if (signals) return asset ? { label: "Read the replies", open: (a) => a.openAsset(asset) } : { label: "Draft the replies", open: (a) => a.ask(repliesAsk(theme, signals), "Draft the replies") };
      return signal === undefined ? null : { label: "Write a reply", open: (a) => a.ask(replyAsk(signal), "Write a reply") };
    }
    case "person": {
      const { signal, entity } = t.ref ?? {};
      if (signal !== undefined) return { label: "Write a reply", open: (a) => a.ask(replyAsk(signal), "Write a reply") };
      return entity === undefined ? null : { label: "Write a reply", open: (a) => a.ask(personAsk(entity), "Write a reply") };
    }
    case "proposal": {
      // An agent's board changes, already in place: Keep settles the whole run.
      const work = agentWork(t);
      if (work) return { label: "Keep", run: () => ("run" in work ? api.keepRun(product, work.run) : api.keepChange(product, work.at)) };
      // Code proof for several facts: one yes accepts them all.
      const many = t.ref?.proposals;
      if (many?.length)
        return {
          label: "Accept all",
          run: async () => {
            for (const p of many) await api.decide(p, "accepted");
          },
          hold: true,
        };
      const proposal = t.ref?.proposal;
      return proposal === undefined ? null : { label: t.id.startsWith("contradiction-") ? "Use the code's words" : "Accept", run: () => api.decide(proposal, "accepted"), hold: true };
    }
    case "change": {
      const change = t.ref?.change;
      if (change === undefined) return null;
      // A pull request waiting on your merge opens on GitHub; anything else is a yes to prepare it.
      const url = t.ref?.url;
      if (url && t.title.startsWith("Waiting on your merge")) return { label: "Open the pull request", run: () => Promise.resolve(window.open(url, "_blank", "noopener")) };
      return { label: t.title.startsWith("Change the product") ? "Prepare the PR" : "Try again", run: () => api.startChange(change) };
    }
    case "setup":
      return { label: "Turn it on", run: () => api.commitCheck(product), hold: true };
    case "advice":
      return t.id === "advice-taken" ? { label: "Done", run: () => api.doneAdvice(product), hold: true } : { label: "Take it", run: () => api.adoptAdvice(product), hold: true };
  }
};

// An action that vouches for exact words (a fact is true, the code's words replace a fact, a proposal
// is accepted) shows those words in full before the click: a short name can drop the qualifier that matters.
export const vouches = (t: GateItem): boolean => (t.kind === "fact" && !t.id.startsWith("fact-lost-")) || (t.kind === "proposal" && !agentWork(t));
export const fullOf = (t: GateItem): string => [t.title, t.sub].filter((x) => x?.trim()).join(" · ");

// Who an item is about, when it's one person: they get their face instead of an icon.
export const whoOf = (t: GateItem): string | null => (t.kind === "person" ? t.title.replace(/ is waiting on you$/, "") : null);

// The item in a few words, for a widget row: the full title stays in the Inbox and its detail.
export const shortOf = (t: GateItem): string => {
  const after = (prefix: string) => (t.title.startsWith(prefix) ? t.title.slice(prefix.length) : null);
  switch (t.kind) {
    case "call":
      return branchOf(t) || t.title.startsWith("Keep or kill") ? t.title : "Keep or kill the bet";
    case "count":
      return t.ref?.change !== undefined ? (after("Change the product: ") ?? t.title) : t.title;
    case "copy":
      return t.title.replace(/^Read .+?'s words for /, "Read ");
    case "fact":
      return after("Is this true? ") ? `True? ${faceName(after("Is this true? ") ?? "")}` : t.title;
    case "proposal": {
      if (t.ref?.proposals?.length) return `${t.ref.proposals.length} facts proven by code`;
      const mine = /^Your fact says (.+?)\. The code says/.exec(t.title)?.[1];
      return mine ? `Code disagrees: ${faceName(unquote(mine))}` : t.title;
    }
    case "change":
      return after("Change the product: ") ?? t.title;
    case "ship":
      return t.title.replace("Tell people what you shipped: ", "Announce ");
    case "setup":
      return "Check facts on every commit";
    case "person":
      return t.title.replace(/ is waiting on you$/, " waits on you");
    case "advice":
    case "alert":
    case "asked":
    case "bet":
    case "find":
      return t.title;
  }
};

// What accepting a proposal changes, read before the click: each line as it is and as it would be,
// and the code a new proof points at, its named lines marked.
export function Proposed({ item }: { item: GateItem }) {
  if (!item.diff?.length && !item.code?.length) return null;
  return (
    <div className="space-y-2.5">
      {item.diff?.map((d) => (
        <dl key={d.label} className="space-y-0.5 text-[13px]">
          <dt className="text-xs text-muted-foreground">{d.label}</dt>
          {d.was.trim() ? (
            <dd className="break-words text-muted-foreground line-through decoration-muted-foreground/50">{d.was}</dd>
          ) : (
            <dd className="text-xs text-muted-foreground">Nothing yet</dd>
          )}
          <dd className="break-words text-foreground">{d.now}</dd>
        </dl>
      ))}
      {item.code?.map((c) => (
        <figure key={`${c.path}:${c.from}`} className="overflow-hidden rounded-tile ring-1 ring-border">
          <figcaption className="truncate border-b border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
            {c.path}:{c.at[0] ?? c.from}
          </figcaption>
          <pre className="overflow-x-auto py-1 font-mono text-[11.5px] leading-[1.55]">
            {c.lines.map((l, i) => {
              const n = c.from + i;
              const hit = c.at.includes(n);
              return (
                <div key={n} className={cn("flex gap-2.5 px-2.5", hit ? "bg-muted text-foreground" : "text-muted-foreground")}>
                  <span className="w-6 shrink-0 text-right tabular-nums opacity-60 select-none">{n}</span>
                  <span className="whitespace-pre">{l || " "}</span>
                </div>
              );
            })}
          </pre>
        </figure>
      ))}
    </div>
  );
}

// flat: one item inside the bar's queue, without its own frame. `label` names the list when it isn't
// what waits on you (setup).
export function Gate({ product, items, bet, actions, onChanged, flat = false, label = "Waiting on you, most pressing first" }: { label?: string; product: string; items: GateItem[]; bet: Bet | null; actions: GateActions; onChanged: () => void; flat?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [killing, setKilling] = useState(false);
  const [why, setWhy] = useState("");

  // `said`: a decision, held a few seconds with Undo in the toast before it's sent.
  const run = (id: string, work: () => Promise<unknown>, said?: string) => {
    setError(null);
    if (said) return holdDecision(product, id, said, work, onChanged, (e) => setError(e.message));
    setBusy(id);
    work()
      .then(onChanged, (e: Error) => setError(e.message))
      .finally(() => setBusy(null));
  };
  // A call on the bet, kept in its log with the date and why.
  const call = (stage: Stage, reason: string, said: string) => {
    const b: Bet = bet ?? { stage, says: "", test: null, primary: "", log: [] };
    run("call", () => api.setBet(product, { ...b, count: undefined, stage, log: [...b.log, { on: todayIso(), stage, why: reason }] }), said);
  };
  const before = [...(bet?.log ?? [])].reverse().find((e, i) => i > 0 && e.stage !== "killed")?.stage ?? "holding";

  if (items.length === 0)
    return (
      <p className="rounded-panel px-4 py-5 text-sm text-muted-foreground ring-1 ring-border">
        All clear.
      </p>
    );

  return (
    <div className="space-y-2">
      <ol className={flat ? "" : "divide-y divide-border rounded-panel ring-1 ring-border"} aria-label={label}>
        {items.map((t, i) => {
          const main = i === 0 && t.kind !== "setup" ? "default" : "outline";
          const work = agentWork(t);
          const off = busy === t.id;
          const act = mainOf(t, product, bet);
          return (
            <li key={t.id} className={flat ? "space-y-3" : "space-y-2 px-3.5 py-3"}>
              <div className="min-w-0">
                <p className={flat ? "text-base font-medium break-words text-foreground" : "text-sm font-medium break-words text-foreground"}>{t.title}</p>
                {t.sub && <p className="line-clamp-2 text-xs text-muted-foreground">{t.sub}</p>}
              </div>
              <Proposed item={t} />
              <div className="flex flex-wrap gap-1.5">
                {t.id === "call" ? (
                  bet?.stage === "killed" ? (
                    <Button size="sm" variant={main} disabled={off} onClick={() => call(before, "Brought back.", "Brought back")}>
                      Bring it back
                    </Button>
                  ) : killing ? (
                    <form
                      className="flex w-full flex-wrap gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (why.trim()) call("killed", why.trim(), "Killed the bet");
                      }}
                    >
                      <Input autoFocus aria-label="Why kill it" className="h-8 min-w-40 flex-1" value={why} placeholder="No one asked for it" onChange={(e) => setWhy(e.target.value)} />
                      <Button size="sm" type="submit" variant="destructive" disabled={!why.trim() || off}>
                        Kill it
                      </Button>
                      <Button size="sm" type="button" variant="ghost" onClick={() => setKilling(false)}>
                        Cancel
                      </Button>
                    </form>
                  ) : (
                    <>
                      <Button size="sm" variant={main} disabled={off} onClick={() => call("scaling", "Kept it: scale it.", "Kept and scaling")}>
                        Keep and scale
                      </Button>
                      <Button size="sm" variant="ghost" disabled={off} onClick={() => actions.bet()}>
                        Test longer
                      </Button>
                      <Button size="sm" variant="ghost" disabled={off} onClick={() => setKilling(true)}>
                        Kill it
                      </Button>
                    </>
                  )
                ) : (
                  act && (
                    <Button size="sm" variant={main} disabled={off} onClick={() => (act.run ? run(t.id, act.run, act.hold ? saidOf(act.label) : undefined) : act.open?.(actions))}>
                      {act.label}
                    </Button>
                  )
                )}
                {t.kind === "fact" && t.ref?.claim && (
                  <Button size="sm" variant="ghost" disabled={off} onClick={() => run(t.id, () => api.dropClaim(product, t.ref?.claim ?? ""), saidOf("Drop it"))}>
                    Drop it
                  </Button>
                )}
                {work && (
                  <Button size="sm" variant="ghost" disabled={off} onClick={() => run(t.id, () => ("run" in work ? api.undoRun(product, work.run) : api.undo(product, work.at)))}>
                    Undo
                  </Button>
                )}
                {t.kind === "asked" && t.id.startsWith("maybe-shipped-") && (
                  <Button size="sm" variant="ghost" disabled={off} onClick={() => run(t.id, () => api.settleShipped(product, t.ref?.theme ?? "", false), saidOf("Not yet"))}>
                    Not yet
                  </Button>
                )}
                {t.kind === "find" && t.ref?.theme && t.ref.change === undefined && (
                  // Build what they asked for: its merge drafts "it shipped" to exactly these people.
                  <Button size="sm" variant="ghost" disabled={off} onClick={() => run(t.id, () => api.buildAsk(product, t.ref?.theme ?? ""))}>
                    Build it
                  </Button>
                )}
                {t.kind === "find" && (t.ref?.signal !== undefined || t.ref?.signals) && (
                  <Button size="sm" variant="ghost" disabled={off} onClick={() => run(t.id, () => api.dismiss(t.ref?.signals ?? [t.ref?.signal ?? 0], "Not for us"), saidOf("Not for us"))}>
                    Not for us
                  </Button>
                )}
                {t.kind === "proposal" && t.ref?.proposal !== undefined && (
                  <Button size="sm" variant="ghost" disabled={off} onClick={() => run(t.id, () => api.decide(t.ref?.proposal ?? 0, "rejected"), saidOf(t.id.startsWith("contradiction-") ? "Keep mine" : "Reject"))}>
                    {t.id.startsWith("contradiction-") ? "Keep mine" : "Reject"}
                  </Button>
                )}
                {t.kind === "proposal" && !!t.ref?.proposals?.length && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={off}
                    onClick={() =>
                      run(
                        t.id,
                        async () => {
                          for (const p of t.ref?.proposals ?? []) await api.decide(p, "rejected");
                        },
                        saidOf("Reject all"),
                      )
                    }
                  >
                    Reject all
                  </Button>
                )}
                {t.kind === "count" && t.ref?.change !== undefined && (
                  <Button size="sm" variant="ghost" disabled={off} onClick={() => actions.count(branchOf(t) ?? undefined)}>
                    By hand
                  </Button>
                )}
                {(t.kind === "change" || t.kind === "count") && t.ref?.change !== undefined && !t.title.startsWith("Waiting on your merge") && (
                  <Button size="sm" variant="ghost" disabled={off} onClick={() => run(t.id, () => api.dropChange(t.ref?.change ?? 0), saidOf("Let it go"))}>
                    Let it go
                  </Button>
                )}
                {t.kind === "advice" && t.id !== "advice-taken" && (
                  <Button size="sm" variant="ghost" disabled={off} onClick={() => run(t.id, () => api.doneAdvice(product), saidOf("Dismiss"))}>
                    Dismiss
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
