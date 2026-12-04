// What waits on you, for one product: the only list in Tract that asks for a click. The
// server decides what's on it (a call to make, a bet to write, words to send or publish,
// a fact nothing proves, something someone said, a rule Claude proposes); each row has
// one obvious action. The first row's action is the screen's one solid button.

import { useState } from "react";
import type { Bet, GateItem, Stage } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";

export type GateActions = {
  // Put the cursor in the bet's first blank.
  bet: () => void;
  openAsset: (id: string) => void;
  ask: (instruction: string, asked: string) => void;
  ship: () => void;
};

const todayIso = () => new Date().toLocaleDateString("en-CA");

// Claude writes a reply to what someone said, as copy waiting for your yes. It never sends.
const replyAsk = (id: number): string =>
  [
    `Write a reply to what someone said (signal ${id}). Read it with get_signals and the facts with get_offer.`,
    `Then call suggest_asset with a new asset_id "reply-${id}", kind post (or email, with their address as to, if they gave one), and replies [${id}]. Plain and short, in their words where they fit, facts as worded, one ask. Don't send or post anything.`,
  ].join(" ");

// A fact whose proof left the code: Claude finds where the code does it now and proposes the fix,
// which comes back here as a proposal to accept or reject.
const proofAsk = (claim: string): string =>
  [
    `The fact "${claim}" (get_offer) has no proof in the code any more. Search the repo for where the code does this now.`,
    `Then call propose_fact_change for this fact with one of: a new proof (path#phrase, the phrase copied exactly from the code; pick words that name what the code does and survive small edits, like a function or constant name, a string the user sees, or a comment, never a slice of a regular expression), new wording if the code now does something a little different, or drop: true if the product no longer does this. Give a short rationale in plain words.`,
    `Don't change anything else.`,
  ].join(" ");

// flat: one item inside the bar's queue, without its own frame.
export function Gate({ product, items, bet, actions, onChanged, flat = false }: { product: string; items: GateItem[]; bet: Bet | null; actions: GateActions; onChanged: () => void; flat?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [killing, setKilling] = useState(false);
  const [why, setWhy] = useState("");

  const run = (id: string, work: () => Promise<unknown>) => {
    setBusy(id);
    setError(null);
    work()
      .then(onChanged, (e: Error) => setError(e.message))
      .finally(() => setBusy(null));
  };
  // A call on the bet, kept in its log with the date and why.
  const call = (stage: Stage, reason: string) => {
    const b: Bet = bet ?? { stage, says: "", test: null, primary: "", log: [] };
    run("call", () => api.setBet(product, { ...b, count: undefined, stage, log: [...b.log, { on: todayIso(), stage, why: reason }] }));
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
          return (
            <li key={t.id} className={flat ? "space-y-3" : "space-y-2 px-3.5 py-3"}>
              <div className="min-w-0">
                <p className={flat ? "text-base font-medium break-words text-foreground" : "text-sm font-medium break-words text-foreground"}>{t.title}</p>
                {t.sub && <p className="line-clamp-2 text-xs text-muted-foreground">{t.sub}</p>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {t.kind === "call" &&
                  (bet?.stage === "killed" ? (
                    <Button size="sm" variant={main} disabled={off} onClick={() => call(before, "Brought back.")}>
                      Bring it back
                    </Button>
                  ) : killing ? (
                    <form
                      className="flex w-full flex-wrap gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (why.trim()) call("killed", why.trim());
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
                      <Button size="sm" variant={main} disabled={off} onClick={() => call("scaling", "Kept it: scale it.")}>
                        Keep and scale
                      </Button>
                      <Button size="sm" variant="ghost" disabled={off} onClick={actions.bet}>
                        Test longer
                      </Button>
                      <Button size="sm" variant="ghost" disabled={off} onClick={() => setKilling(true)}>
                        Kill it
                      </Button>
                    </>
                  ))}
                {t.kind === "bet" && (
                  <Button size="sm" variant={main} onClick={actions.bet}>
                    Write it
                  </Button>
                )}
                {(t.kind === "copy" || t.kind === "alert") && t.ref?.asset && (
                  <Button size="sm" variant={main} onClick={() => actions.openAsset(t.ref?.asset ?? "")}>
                    {t.kind === "alert" ? "Fix the words" : t.title.startsWith("Read") ? "Read" : "Open"}
                  </Button>
                )}
                {t.kind === "fact" &&
                  t.ref?.claim &&
                  (t.id.startsWith("fact-lost-") ? (
                    <>
                      <Button size="sm" variant={main} onClick={() => actions.ask(proofAsk(t.ref?.claim ?? ""), "Fix this fact")}>
                        Ask Claude to fix it
                      </Button>
                      <Button size="sm" variant="ghost" disabled={off} onClick={() => run(t.id, () => api.dropClaim(product, t.ref?.claim ?? ""))}>
                        Drop it
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button size="sm" variant={main} disabled={off} onClick={() => run(t.id, () => api.confirmClaim(product, t.ref?.claim ?? ""))}>
                        It's true
                      </Button>
                      <Button size="sm" variant="ghost" disabled={off} onClick={() => run(t.id, () => api.dropClaim(product, t.ref?.claim ?? ""))}>
                        Drop it
                      </Button>
                    </>
                  ))}
                {t.kind === "ship" && (
                  <Button size="sm" variant={main} onClick={actions.ship}>
                    Write it up
                  </Button>
                )}
                {t.kind === "find" && t.ref?.signal !== undefined && (
                  <>
                    <Button size="sm" variant={main} onClick={() => actions.ask(replyAsk(t.ref?.signal ?? 0), "Write a reply")}>
                      Write a reply
                    </Button>
                    <Button size="sm" variant="ghost" disabled={off} onClick={() => run(t.id, () => api.dismiss([t.ref?.signal ?? 0], "Not for us"))}>
                      Not for us
                    </Button>
                  </>
                )}
                {t.kind === "proposal" && t.ref?.proposal !== undefined && (
                  <>
                    <Button size="sm" variant={main} disabled={off} onClick={() => run(t.id, () => api.decide(t.ref?.proposal ?? 0, "accepted"))}>
                      Accept
                    </Button>
                    <Button size="sm" variant="ghost" disabled={off} onClick={() => run(t.id, () => api.decide(t.ref?.proposal ?? 0, "rejected"))}>
                      Reject
                    </Button>
                  </>
                )}
                {t.kind === "setup" && (
                  <Button size="sm" variant={main} disabled={off} onClick={() => run(t.id, () => api.commitCheck(product))}>
                    Turn it on
                  </Button>
                )}
                {t.kind === "advice" &&
                  (t.id === "advice-taken" ? (
                    <Button size="sm" variant={main} disabled={off} onClick={() => run(t.id, () => api.doneAdvice(product))}>
                      Done
                    </Button>
                  ) : (
                    <>
                      <Button size="sm" variant={main} disabled={off} onClick={() => run(t.id, () => api.adoptAdvice(product))}>
                        Take it
                      </Button>
                      <Button size="sm" variant="ghost" disabled={off} onClick={() => run(t.id, () => api.doneAdvice(product))}>
                        Dismiss
                      </Button>
                    </>
                  ))}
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
