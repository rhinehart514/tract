// What waits on you, for one product: the only list in Tract that asks for a click. The
// server decides what's on it (a call to make, a bet to write, words to send or publish,
// a fact nothing proves, something someone said, a rule Claude proposes); each row has
// one obvious action. The first row's action is the screen's one solid button.

import { localDay } from "@core/dates.ts";
import { unquote } from "@core/claimtext.ts";
import { faceName } from "@core/facename.ts";
import { useState } from "react";
import type { Bet, GateItem, Stage } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { holdDecision, saidOf } from "@/lib/held";

export type GateActions = {
  // Put the cursor in the bet's first blank.
  bet: () => void;
  openAsset: (id: string) => void;
  ask: (instruction: string, asked: string) => void;
  ship: () => void;
  // Show the bet's card, where it's counted by hand or from a tool.
  count: () => void;
};

const todayIso = () => localDay();

// Claude writes a reply to what someone said, as copy waiting for your yes. It never sends.
const replyAsk = (id: number): string =>
  [
    `Write a reply to what someone said (signal ${id}). Read it with get_signals and the facts with get_offer.`,
    `Then call suggest_asset with a new asset_id "reply-${id}", kind post (or email, with their address as to, if they gave one), and replies [${id}]. Plain and short, in their words where they fit, facts as worded, one ask. Don't send or post anything.`,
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
// starting work or opening a page goes at once.
export type MainAction = { label: string; run?: () => Promise<unknown>; open?: (a: GateActions) => void; hold?: boolean };
export const mainOf = (t: GateItem, product: string, bet: Bet | null): MainAction | null => {
  const claim = t.ref?.claim ?? "";
  switch (t.kind) {
    case "keep": {
      // A race that's been called: keep the winner. Every version is live by design, so the others' copy
      // stays where it went out.
      const { race, arm } = t.ref ?? {};
      if (!race || !arm || !isArm(arm)) return null;
      return { label: `Keep ${arm}`, run: () => api.keepArm(product, race, arm, true), hold: true };
    }
    case "call":
      return bet?.stage === "killed" ? { label: "Bring it back", open: (a) => a.count() } : { label: "Keep or kill", open: (a) => a.count() };
    case "bet":
      return { label: "Write it", open: (a) => a.bet() };
    case "count": {
      // The change to the product's code that makes the bet countable stands in for the count.
      const change = t.ref?.change;
      return change !== undefined ? { label: "Prepare the PR", run: () => api.startChange(change) } : { label: "Count it", open: (a) => a.count() };
    }
    case "copy":
    case "alert": {
      const asset = t.ref?.asset;
      if (!asset) return null;
      return { label: t.kind === "alert" ? "Fix the words" : t.title.startsWith("Read") ? "Read" : "Open", open: (a) => a.openAsset(asset) };
    }
    case "fact":
      if (!claim) return null;
      return t.id.startsWith("fact-lost-") ? { label: "Ask Claude to fix it", open: (a) => a.ask(proofAsk(claim), "Fix this fact") } : { label: "It's true", run: () => api.confirmClaim(product, claim), hold: true };
    case "ship":
      return { label: "Write it up", open: (a) => a.ship() };
    case "asked": {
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
    case "proposal": {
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

const isArm = (a: string): a is "A" | "B" | "C" | "D" => a === "A" || a === "B" || a === "C" || a === "D";

// The second action on a race's call: "Not yet" puts it away for a week. Null on anything else.
export const laterOf = (t: GateItem, product: string): MainAction | null => (t.kind === "keep" && t.ref?.race ? { label: "Not yet", run: () => api.keepLater(product, t.ref?.race ?? ""), hold: true } : null);

// An action that vouches for exact words (a fact is true, the code's words replace a fact, a proposal
// is accepted) shows those words in full before the click: a short name can drop the qualifier that matters.
// A race's call shows its numbers in full too: a keep rests on them.
export const vouches = (t: GateItem): boolean => (t.kind === "fact" && !t.id.startsWith("fact-lost-")) || t.kind === "proposal" || t.kind === "keep";
// A race's call: the title says it, the detail is its numbers.
export const fullOf = (t: GateItem): string => (t.kind === "keep" ? t.sub : [t.title, t.sub].filter((x) => x?.trim()).join(" · "));

// The item in a few words, for a widget row: the full title stays in the Inbox and its detail.
export const shortOf = (t: GateItem, bet: Bet | null): string => {
  const after = (prefix: string) => (t.title.startsWith(prefix) ? t.title.slice(prefix.length) : null);
  switch (t.kind) {
    case "call":
      return "Keep or kill the bet";
    case "count":
      return t.ref?.change !== undefined ? (after("Change the product: ") ?? t.title) : bet?.primary ? `Count ${bet.primary.toLowerCase()}` : "Count the bet";
    case "copy":
      return t.title.replace("Read Claude's words for ", "Read ");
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
      return "Check facts on commit";
    default:
      return t.title;
  }
};

// flat: one item inside the bar's queue, without its own frame.
export function Gate({ product, items, bet, actions, onChanged, flat = false }: { product: string; items: GateItem[]; bet: Bet | null; actions: GateActions; onChanged: () => void; flat?: boolean }) {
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
      <ol className={flat ? "" : "divide-y divide-border rounded-panel ring-1 ring-border"} aria-label="Waiting on you, most pressing first">
        {items.map((t, i) => {
          const main = i === 0 ? "default" : "outline";
          const off = busy === t.id;
          const act = mainOf(t, product, bet);
          return (
            <li key={t.id} className={flat ? "space-y-3" : "space-y-2 px-3.5 py-3"}>
              <div className="min-w-0">
                <p className={flat ? "text-base font-medium break-words text-foreground" : "text-sm font-medium break-words text-foreground"}>{t.title}</p>
                {t.sub && <p className="line-clamp-2 text-xs text-muted-foreground">{t.sub}</p>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {t.kind === "call" ? (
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
                      <Button size="sm" variant="ghost" disabled={off} onClick={actions.bet}>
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
                {t.kind === "keep" && (
                  <Button size="sm" variant="ghost" disabled={off} onClick={() => run(t.id, () => api.keepLater(product, t.ref?.race ?? ""), saidOf("Not yet"))}>
                    Not yet
                  </Button>
                )}
                {t.kind === "fact" && t.ref?.claim && (
                  <Button size="sm" variant="ghost" disabled={off} onClick={() => run(t.id, () => api.dropClaim(product, t.ref?.claim ?? ""), saidOf("Drop it"))}>
                    Drop it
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
                  <Button size="sm" variant="ghost" disabled={off} onClick={actions.count}>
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
