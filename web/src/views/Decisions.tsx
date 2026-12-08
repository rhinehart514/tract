// What waits on you, as one list in two densities (docs/adr/0024). The server decides what's on it
// (core/decide.ts: a call on the bet, a bet to write, words to read, a fact nothing proves, something
// someone said, a change Claude proposes); every place that lists it draws it here: a product's Inbox
// and Start here, the phone, the item opened in the right panel, and the portfolio home.
//
// - `wide`: rows side by side with their answers, on the home and wide lists.
// - `narrow`: a few words a row with its one answer inline, the first row opened up when it leads
//   (the screen's one solid button), for the right panel, the Inbox popover and the phone.
//
// Everything about a kind of item (its icon, its few words, its one answer and the others) lives in
// KINDS below: a new kind of decision is one entry there and its name in core/types.ts GATE_KINDS.

import {
  CircleDot,
  CircleHelp,
  FileText,
  GitBranch,
  GitPullRequest,
  Hash,
  Lightbulb,
  MessageSquareQuote,
  PenLine,
  Rocket,
  Scissors,
  Settings2,
  Split,
  TriangleAlert,
  Users,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type { CountProposal } from "@core/binding.ts";
import { unquote } from "@core/claimtext.ts";
import { localDay } from "@core/dates.ts";
import { faceName } from "@core/facename.ts";
import type { Bet, GateItem, GateKind, Stage } from "@core/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { holdDecision, saidOf } from "@/lib/held";
import { cn } from "@/lib/utils";

// What an answer can do on a product's board: the bet's first blank, a piece of copy, Claude, the
// changelog, the bet's card.
export type GateActions = {
  bet: () => void;
  openAsset: (id: string) => void;
  ask: (instruction: string, asked: string) => void;
  ship: () => void;
  count: () => void;
};

// One answer. `run` acts right where you are, through the person-only calls; `open` needs the product's
// board (the bet, the copy, Claude), so off the board it opens the item there. `hold`: a decision that
// waits a few seconds with Undo in the toast before it's sent (lib/held.ts). `ask`: it needs a reason
// in a line first (killing the bet). `quiet`: shown only where an item shows all its answers.
export type MainAction = {
  label: string;
  run?: () => Promise<unknown>;
  open?: (a: GateActions) => void;
  hold?: boolean;
  ask?: {
    label: string;
    placeholder: string;
    run: (why: string) => Promise<unknown>;
  };
  danger?: boolean;
};

type Ctx = {
  product: string;
  bet: Bet | null;
  proposal?: CountProposal | null;
};

interface Kind {
  icon: typeof CircleDot;
  // Its colour in a row: a red is something out that's wrong, an amber something to vouch for.
  tone?: (t: GateItem) => "destructive" | "warning" | null;
  // The item in a few words: the full title stays for when it's opened.
  short?: (t: GateItem, c: Ctx) => string;
  // The one obvious answer, and the others.
  main: (t: GateItem, c: Ctx) => MainAction | null;
  more?: (t: GateItem, c: Ctx) => MainAction[];
  // Its other answers show inline in a short list too, not only once it's opened: a call whose
  // "Not yet" is as likely as its yes.
  inline?: true;
}

const todayIso = () => localDay();
const after = (t: GateItem, prefix: string) =>
  t.title.startsWith(prefix) ? t.title.slice(prefix.length) : null;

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
    `Then call propose_claim_change for this fact with one of: a new proof (path#phrase, the phrase copied exactly from the code; pick words that name what the code does and survive small edits, like a function or constant name, a string the user sees, or a comment, never a slice of a regular expression), new wording if the code now does something a little different, or drop: true if the product no longer does this. Give a short rationale in plain words.`,
    `Don't change anything else.`,
  ].join(" ");

// A call on the bet, kept in its log with the date and why.
const callOn = (c: Ctx, stage: Stage, why: string) => {
  const b: Bet = c.bet ?? { stage, says: "", test: null, primary: "", log: [] };
  return api.setBet(c.product, {
    ...b,
    count: undefined,
    stage,
    log: [...b.log, { on: todayIso(), stage, why }],
  });
};
const isArm = (a: string): a is "A" | "B" | "C" | "D" =>
  a === "A" || a === "B" || a === "C" || a === "D";
const before = (bet: Bet | null): Stage =>
  [...(bet?.log ?? [])].reverse().find((e, i) => i > 0 && e.stage !== "killed")
    ?.stage ?? "holding";
// A change to the product's code that hasn't started yet can be let go.
const letGo = (t: GateItem): MainAction[] =>
  t.ref?.change !== undefined && !t.title.startsWith("Waiting on your merge")
    ? [
        {
          label: "Let it go",
          run: () => api.dropChange(t.ref?.change ?? 0),
          hold: true,
        },
      ]
    : [];

export const KINDS: Record<GateKind, Kind> = {
  call: {
    icon: CircleDot,
    tone: () => "warning",
    short: () => "Keep or kill the bet",
    main: (_t, c) =>
      c.bet?.stage === "killed"
        ? {
            label: "Bring it back",
            run: () => callOn(c, before(c.bet), "Brought back."),
            hold: true,
          }
        : {
            label: "Keep and scale",
            run: () => callOn(c, "scaling", "Kept it: scale it."),
            hold: true,
          },
    more: (_t, c) =>
      c.bet?.stage === "killed"
        ? []
        : [
            { label: "Test longer", open: (a) => a.bet() },
            {
              label: "Kill it",
              danger: true,
              ask: {
                label: "Why kill it",
                placeholder: "No one asked for it",
                run: (why) => callOn(c, "killed", why),
              },
            },
          ],
  },
  // A race that's been called (core/live.ts keepItem): keep the winner. Every version is live by design,
  // so the others' copy stays where it went out. "Not yet" puts the call away for a week.
  keep: {
    icon: Split,
    tone: () => "warning",
    main: (t, c) => {
      const { race, arm } = t.ref ?? {};
      if (!race || !arm || !isArm(arm)) return null;
      return {
        label: `Keep ${arm}`,
        run: () => api.keepArm(c.product, race, arm, true),
        hold: true,
      };
    },
    more: (t, c) =>
      t.ref?.race
        ? [
            {
              label: "Not yet",
              run: () => api.keepLater(c.product, t.ref?.race ?? ""),
              hold: true,
            },
          ]
        : [],
    inline: true,
  },
  // The kinds of customer called on their day (core/wide.ts cutCallOf): cut the weakest frame (it stays,
  // dimmed, and comes back from the board) and draft the next ten for the leader. Person-only.
  cut: {
    icon: Scissors,
    tone: () => "warning",
    main: (t, c) => {
      const { frame, winner } = t.ref ?? {};
      if (!frame || !winner) return null;
      return {
        label: "Cut and write ten",
        run: () => api.answerWide(c.product, { cut: frame, winner }),
        hold: true,
      };
    },
    more: (t, c) => [
      ...(t.ref?.frame
        ? [
            {
              label: "Only cut",
              run: () => api.answerWide(c.product, { cut: t.ref?.frame ?? "" }),
              hold: true,
            },
          ]
        : []),
      {
        label: "Not yet",
        run: () => api.wideLater(c.product),
        hold: true,
      },
    ],
    inline: true,
  },
  bet: {
    icon: PenLine,
    main: () => ({ label: "Write it", open: (a) => a.bet() }),
  },
  count: {
    icon: Hash,
    short: (t, c) =>
      t.ref?.change !== undefined
        ? (after(t, "Change the product: ") ?? t.title)
        : c.proposal?.step && !c.bet?.binding
          ? c.proposal.step
          : c.bet?.primary
            ? `Count ${c.bet.primary.toLowerCase()}`
            : "Count the bet",
    main: (t, c) => {
      // The change to the product's code that makes the bet countable stands in for the count.
      const change = t.ref?.change;
      if (change !== undefined)
        return { label: "Prepare the PR", run: () => api.startChange(change) };
      // Counting with nothing chosen yet: the tool Tract found, one click.
      const found =
        c.bet && c.proposal && !c.bet.binding ? c.proposal.binding : null;
      if (found && c.bet) {
        const bet = c.bet;
        return {
          label:
            found.from && found.from !== "you"
              ? `Count from ${found.from}`
              : "Use this",
          run: () =>
            api.setBet(c.product, {
              ...bet,
              binding: { ...found, on: localDay() },
            }),
        };
      }
      return { label: "Count it", open: (a) => a.count() };
    },
    more: (t, c) => [
      ...(t.ref?.change !== undefined || (c.bet && c.proposal && !c.bet.binding)
        ? [{ label: "By hand", open: (a: GateActions) => a.count() }]
        : []),
      ...letGo(t),
    ],
  },
  copy: {
    icon: FileText,
    short: (t) => t.title.replace("Read Claude's words for ", "Read "),
    main: (t) =>
      t.ref?.asset
        ? {
            label: t.title.startsWith("Read") ? "Read" : "Open",
            open: (a) => a.openAsset(t.ref?.asset ?? ""),
          }
        : null,
  },
  alert: {
    icon: TriangleAlert,
    tone: () => "destructive",
    main: (t) =>
      t.ref?.asset
        ? {
            label: "Fix the words",
            open: (a) => a.openAsset(t.ref?.asset ?? ""),
          }
        : null,
  },
  fact: {
    icon: CircleHelp,
    tone: (t) => (/^Is this true/.test(t.title) ? "warning" : "destructive"),
    short: (t) =>
      after(t, "Is this true? ")
        ? `True? ${faceName(after(t, "Is this true? ") ?? "")}`
        : t.title,
    main: (t, c) => {
      const claim = t.ref?.claim ?? "";
      if (!claim) return null;
      return t.id.startsWith("fact-lost-")
        ? {
            label: "Ask Claude to fix it",
            open: (a) => a.ask(proofAsk(claim), "Fix this fact"),
          }
        : {
            label: "It's true",
            run: () => api.confirmClaim(c.product, claim),
            hold: true,
          };
    },
    more: (t, c) =>
      t.ref?.claim
        ? [
            {
              label: "Drop it",
              run: () => api.dropClaim(c.product, t.ref?.claim ?? ""),
              hold: true,
            },
          ]
        : [],
  },
  ship: {
    icon: Rocket,
    short: (t) =>
      t.title.replace("Tell people what you shipped: ", "Announce "),
    main: () => ({ label: "Write it up", open: (a) => a.ship() }),
  },
  asked: {
    icon: Users,
    main: (t) => {
      if (t.ref?.asset) {
        const asset = t.ref.asset;
        return {
          label: t.sub.startsWith("Approved")
            ? "Send them"
            : "Read the replies",
          open: (a) => a.openAsset(asset),
        };
      }
      const { theme = "", signals = [] } = t.ref ?? {};
      return {
        label: "Draft the replies",
        open: (a) => a.ask(askedAsk(theme, signals, t.id), "Draft the replies"),
      };
    },
  },
  find: {
    icon: MessageSquareQuote,
    main: (t) => {
      const { signal, signals, asset, theme = "" } = t.ref ?? {};
      if (signals)
        return asset
          ? { label: "Read the replies", open: (a) => a.openAsset(asset) }
          : {
              label: "Draft the replies",
              open: (a) =>
                a.ask(repliesAsk(theme, signals), "Draft the replies"),
            };
      return signal === undefined
        ? null
        : {
            label: "Write a reply",
            open: (a) => a.ask(replyAsk(signal), "Write a reply"),
          };
    },
    // Sorting a find costs nothing; writing a reply runs Claude.
    more: (t) =>
      t.ref?.signal !== undefined || t.ref?.signals
        ? [
            {
              label: "Not for us",
              run: () =>
                api.dismiss(
                  t.ref?.signals ?? [t.ref?.signal ?? 0],
                  "Not for us",
                ),
              hold: true,
            },
          ]
        : [],
  },
  proposal: {
    icon: GitPullRequest,
    short: (t) => {
      if (t.ref?.proposals?.length)
        return `${t.ref.proposals.length} facts proven by code`;
      const mine = /^Your fact says (.+?)\. The code says/.exec(t.title)?.[1];
      return mine ? `Code disagrees: ${faceName(unquote(mine))}` : t.title;
    },
    main: (t) => {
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
      return proposal === undefined
        ? null
        : {
            label: t.id.startsWith("contradiction-")
              ? "Use the code's words"
              : "Accept",
            run: () => api.decide(proposal, "accepted"),
            hold: true,
          };
    },
    more: (t) => {
      const many = t.ref?.proposals;
      if (many?.length)
        return [
          {
            label: "Reject all",
            run: async () => {
              for (const p of many) await api.decide(p, "rejected");
            },
            hold: true,
          },
        ];
      const proposal = t.ref?.proposal;
      return proposal === undefined
        ? []
        : [
            {
              label: t.id.startsWith("contradiction-") ? "Keep mine" : "Reject",
              run: () => api.decide(proposal, "rejected"),
              hold: true,
            },
          ];
    },
  },
  change: {
    icon: GitBranch,
    short: (t) => after(t, "Change the product: ") ?? t.title,
    main: (t) => {
      const change = t.ref?.change;
      if (change === undefined) return null;
      // A pull request waiting on your merge opens on GitHub; anything else is a yes to prepare it.
      const url = t.ref?.url;
      if (url && t.title.startsWith("Waiting on your merge"))
        return {
          label: "Open the pull request",
          run: () => Promise.resolve(window.open(url, "_blank", "noopener")),
        };
      return {
        label: t.title.startsWith("Change the product")
          ? "Prepare the PR"
          : "Try again",
        run: () => api.startChange(change),
      };
    },
    more: letGo,
  },
  advice: {
    icon: Lightbulb,
    main: (t, c) =>
      t.id === "advice-taken"
        ? { label: "Done", run: () => api.doneAdvice(c.product), hold: true }
        : {
            label: "Take it",
            run: () => api.adoptAdvice(c.product),
            hold: true,
          },
    more: (t, c) =>
      t.id === "advice-taken"
        ? []
        : [
            {
              label: "Dismiss",
              run: () => api.doneAdvice(c.product),
              hold: true,
            },
          ],
  },
  setup: {
    icon: Settings2,
    short: () => "Check facts on commit",
    // Not held: turning on a hook is safe and the server may refuse (not a git repo), so its real
    // error shows at once.
    main: (_t, c) => ({
      label: "Turn it on",
      run: async () => {
        const w = await api.commitCheck(c.product);
        toast.show("Commits here are checked against the facts now");
        return w;
      },
    }),
  },
};

// The one answer to an item, wherever it shows (the board acts on a decision picked on the home with it).
export const mainOf = (
  t: GateItem,
  product: string,
  bet: Bet | null,
): MainAction | null => KINDS[t.kind].main(t, { product, bet });
// An answer that vouches for exact words (a fact is true, the code's words replace a fact, a proposal is
// accepted) shows those words in full before the click: a short name can drop the qualifier that matters.
// A race's call shows its numbers in full too: a keep rests on them.
export const vouches = (t: GateItem): boolean =>
  (t.kind === "fact" && !t.id.startsWith("fact-lost-")) ||
  t.kind === "proposal" ||
  t.kind === "keep" ||
  t.kind === "cut";
// A race's call: the title says it, the detail is its numbers.
export const fullOf = (t: GateItem): string =>
  t.kind === "keep" || t.kind === "cut"
    ? t.sub
    : [t.title, t.sub].filter((x) => x?.trim()).join(" · ");
// The item in a few words, the same everywhere it's listed.
export const shortOf = (
  t: GateItem,
  bet: Bet | null,
  proposal?: CountProposal | null,
): string =>
  KINDS[t.kind].short?.(t, { product: "", bet, proposal }) ?? t.title;

export type DecisionItem = GateItem & { product?: string; name?: string };

// A kind's icon in its colour: red for something out that's wrong, amber for something to vouch for.
function Icon({ t, className }: { t: GateItem; className?: string }) {
  const k = KINDS[t.kind];
  const tone = k.tone?.(t);
  return (
    <k.icon
      className={cn(
        "size-3.5 shrink-0",
        tone === "destructive"
          ? "text-destructive"
          : tone === "warning"
            ? "text-warning"
            : "text-muted-foreground",
        className,
      )}
      aria-hidden="true"
    />
  );
}

export interface DecisionsProps {
  items: DecisionItem[];
  // The product the items are for, unless an item names its own (the home).
  product?: string;
  bet: Bet | null | ((product: string) => Bet | null);
  density: "wide" | "narrow";
  label: string;
  // The first row is the screen's one solid button, opened up with every answer.
  lead?: boolean;
  // An item opened on its own: its whole title and detail, every answer.
  full?: boolean;
  // Narrow: at most this many rows; the rest is one line that opens the whole list.
  limit?: number;
  onMore?: () => void;
  moreLabel?: (n: number) => string;
  // On a product's board. Without them, an answer that needs the board opens the item there.
  actions?: GateActions;
  // A row's words open it: its detail in the panel, or its product. A row's product name opens the product.
  onOpen?: (t: DecisionItem) => void;
  onProduct?: (product: string) => void;
  // The row open in the panel, marked.
  open?: string | null;
  proposal?: CountProposal | null;
  // The home's keyboard cursor: the row under it holds the solid button.
  cursor?: number;
  onCursor?: (i: number) => void;
  // What a row of the home's groups adds: its own button, a line under its words, what's inside it.
  slot?: (
    t: DecisionItem,
    i: number,
  ) => { button?: ReactNode; below?: ReactNode; inside?: ReactNode } | null;
  onChanged: () => void;
  empty?: string;
}

export function Decisions(p: DecisionsProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ id: string; label: string } | null>(
    null,
  );
  const [why, setWhy] = useState("");
  const productOf = (t: DecisionItem) => t.product ?? p.product ?? "";
  const betOf = (t: DecisionItem) =>
    typeof p.bet === "function" ? p.bet(productOf(t)) : p.bet;
  const ctx = (t: DecisionItem): Ctx => ({
    product: productOf(t),
    bet: betOf(t),
    proposal: p.proposal,
  });

  const answer = (t: DecisionItem, a: MainAction) => {
    setError(null);
    if (a.ask) return setAsking({ id: t.id, label: a.label });
    if (a.open) return p.actions ? a.open(p.actions) : p.onOpen?.(t);
    if (!a.run) return;
    if (a.hold)
      return holdDecision(
        productOf(t),
        t.id,
        saidOf(a.label),
        a.run,
        p.onChanged,
        (e) => setError(e.message),
      );
    setBusy(t.id);
    a.run()
      .then(p.onChanged, (e: Error) => setError(e.message))
      .finally(() => setBusy(null));
  };
  const answers = (
    t: DecisionItem,
    solid: boolean,
    size: "sm" | "default" = "sm",
  ) => {
    const k = KINDS[t.kind];
    const main = k.main(t, ctx(t));
    const more = k.more?.(t, ctx(t)) ?? [];
    const asked =
      asking?.id === t.id
        ? [main, ...more].find((a) => a?.label === asking.label)
        : undefined;
    if (asked?.ask) {
      const ask = asked.ask;
      return (
        <form
          className="flex w-full flex-wrap gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!why.trim()) return;
            const said = why.trim();
            setAsking(null);
            setWhy("");
            holdDecision(
              productOf(t),
              t.id,
              saidOf(asked.label),
              () => ask.run(said),
              p.onChanged,
              (er) => setError(er.message),
            );
          }}
        >
          <Input
            autoFocus
            aria-label={ask.label}
            className="h-8 min-w-40 flex-1"
            value={why}
            placeholder={ask.placeholder}
            onChange={(e) => setWhy(e.target.value)}
          />
          <Button
            size="sm"
            type="submit"
            variant={asked.danger ? "destructive" : "default"}
            disabled={!why.trim()}
          >
            {asked.label}
          </Button>
          <Button
            size="sm"
            type="button"
            variant="ghost"
            onClick={() => setAsking(null)}
          >
            Cancel
          </Button>
        </form>
      );
    }
    return (
      <div className="flex flex-wrap gap-1.5">
        {main && (
          <Button
            size={size}
            variant={solid ? "default" : "outline"}
            disabled={busy === t.id}
            className={size === "default" ? "w-full" : undefined}
            onClick={() => answer(t, main)}
          >
            {main.label}
          </Button>
        )}
        {more.map((a) => (
          <Button
            key={a.label}
            size="sm"
            variant="ghost"
            disabled={busy === t.id}
            onClick={() => answer(t, a)}
          >
            {a.label}
          </Button>
        ))}
      </div>
    );
  };
  const words = (t: DecisionItem) =>
    p.full
      ? t.title
      : t.kind === "count"
        ? shortOf(t, betOf(t), p.proposal)
        : shortOf(t, betOf(t));
  // What sits under the few words: the exact words a yes vouches for, or on an opened item its detail.
  const quiet = (t: DecisionItem) =>
    p.full ? t.sub : vouches(t) ? fullOf(t) : "";

  if (p.items.length === 0)
    return p.empty ? (
      <p className="px-2 text-sm text-muted-foreground">{p.empty}</p>
    ) : null;

  // ---------------------------------------------------------------- narrow
  if (p.density === "narrow") {
    const [first, ...rest] = p.items;
    const opened = p.lead || p.full ? first : undefined;
    const listed = opened ? rest : p.items;
    // In a short list, facts to vouch for are one row however many there are: each needs reading.
    const facts = p.limit
      ? listed.filter(
          (t) => t.kind === "fact" && !t.id.startsWith("fact-lost-"),
        )
      : [];
    const rows: { t: DecisionItem; label: string; covers: number }[] = [];
    for (const t of listed) {
      if (facts.length > 1 && facts.includes(t)) {
        if (t === facts[0])
          rows.push({
            t,
            label: `${facts.length} facts to check`,
            covers: facts.length,
          });
        continue;
      }
      rows.push({ t, label: words(t), covers: 1 });
    }
    const shown = p.limit
      ? rows.slice(0, Math.max(0, p.limit - (opened ? 1 : 0)))
      : rows;
    const more = listed.length - shown.reduce((n, r) => n + r.covers, 0);
    return (
      <div className="space-y-2">
        {opened && (
          <div data-decision={0} className="space-y-2.5">
            <button
              type="button"
              disabled={!p.onOpen}
              onClick={() => p.onOpen?.(opened)}
              className="flex w-full items-start gap-2 text-left outline-none focus-visible:underline disabled:cursor-default"
            >
              {!p.full && <Icon t={opened} className="mt-1" />}
              <span className="min-w-0 flex-1 [contain:inline-size]">
                {opened.name && (
                  <span className="block text-xs text-muted-foreground">
                    {opened.name}
                  </span>
                )}
                <span className="block text-base leading-snug font-medium [overflow-wrap:anywhere] text-foreground">
                  {p.slot?.(opened, 0) ? opened.title : words(opened)}
                </span>
                {quiet(opened) && (
                  <span className="mt-0.5 line-clamp-3 block text-xs [overflow-wrap:anywhere] text-muted-foreground">
                    {quiet(opened)}
                  </span>
                )}
              </span>
            </button>
            {p.slot?.(opened, 0)?.below}
            {p.slot?.(opened, 0)?.button ?? answers(opened, Boolean(p.lead))}
            {p.slot?.(opened, 0)?.inside}
          </div>
        )}
        {shown.length > 0 && (
          <ol
            aria-label={p.label}
            className={cn(
              "min-w-0 space-y-px",
              opened && "-mx-2 border-t border-border pt-1.5",
            )}
          >
            {shown.map(({ t, label }, i) => {
              const s = p.slot?.(t, i + (opened ? 1 : 0)) ?? null;
              const a = label.endsWith("facts to check")
                ? ({ label: "Check", open: () => p.onOpen?.(t) } as MainAction)
                : s
                  ? null
                  : KINDS[t.kind].main(t, ctx(t));
              const on = p.open === t.id;
              // A call's "Not yet" sits beside its yes even down the list (a phone's lower "Keep B?").
              const extra =
                !s && p.open === undefined && KINDS[t.kind].inline
                  ? (KINDS[t.kind].more?.(t, ctx(t)) ?? [])
                  : [];
              return (
                <li
                  key={`${productOf(t)}/${t.id}`}
                  data-decision={i + (opened ? 1 : 0)}
                  className={cn(
                    "group min-w-0 rounded-[10px]",
                    on ? "bg-selection/10" : "hover:bg-muted/60",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-1">
                    <button
                      type="button"
                      aria-pressed={p.open === undefined ? undefined : on}
                      onClick={() => p.onOpen?.(t)}
                      className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left outline-none focus-visible:underline"
                    >
                      {p.limit ? (
                        <span className="w-2.5 shrink-0 text-xs text-muted-foreground tabular-nums">
                          {i + (opened ? 2 : 1)}
                        </span>
                      ) : null}
                      <Icon t={t} />
                      {t.name && (
                        <span className="max-w-[40%] shrink-0 truncate text-xs text-muted-foreground">
                          {t.name}
                        </span>
                      )}
                      <span className="min-w-0 truncate text-sm text-foreground [contain:inline-size] flex-1">
                        {s ? t.title : label}
                      </span>
                    </button>
                    {s?.button}
                    {a && p.open === undefined && (
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() =>
                          a.open && !p.actions ? p.onOpen?.(t) : answer(t, a)
                        }
                        className="mr-1 h-6 shrink-0 rounded-full px-2 text-xs font-medium text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45"
                      >
                        {busy === t.id ? "…" : a.label}
                      </button>
                    )}
                    {extra.map((x) => (
                      <button
                        key={x.label}
                        type="button"
                        disabled={busy !== null}
                        onClick={() => answer(t, x)}
                        className="mr-1 h-6 shrink-0 rounded-full px-2 text-xs text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection disabled:opacity-45"
                      >
                        {x.label}
                      </button>
                    ))}
                  </div>
                  {s?.inside}
                </li>
              );
            })}
            {more > 0 && p.onMore && (
              <li>
                <button
                  type="button"
                  onClick={p.onMore}
                  className="px-2 py-1 pl-[1.6rem] text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:underline"
                >
                  {p.moreLabel?.(more) ?? `+${more} more`}
                </button>
              </li>
            )}
          </ol>
        )}
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------- wide
  const named = p.items.some((t) => t.name);
  return (
    <div className="min-w-0 space-y-2">
      <ol
        aria-label={p.label}
        className="divide-y divide-border overflow-hidden rounded-panel bg-background ring-1 ring-border"
      >
        {p.items.map((t, i) => {
          const on =
            p.cursor === undefined ? p.lead && i === 0 : i === p.cursor;
          const s = p.slot?.(t, i) ?? null;
          return (
            <li
              key={`${productOf(t)}/${t.id}`}
              data-decision={i}
              aria-current={p.cursor !== undefined && on ? "true" : undefined}
              onMouseEnter={() => p.onCursor?.(i)}
              className={cn(
                "grid items-center gap-x-4 gap-y-2 px-5 py-3.5 transition-colors duration-150",
                named
                  ? "grid-cols-1 sm:grid-cols-[9rem_minmax(0,1fr)_minmax(0,auto)]"
                  : "grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,auto)]",
                p.cursor !== undefined && on && "bg-selection/5",
              )}
            >
              {named &&
                (t.product ? (
                  <button
                    type="button"
                    onClick={() => p.onProduct?.(productOf(t))}
                    className="truncate text-left text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:underline"
                  >
                    {t.name}
                  </button>
                ) : (
                  <span className="truncate text-sm text-muted-foreground tabular-nums">
                    {t.name}
                  </span>
                ))}
              <div className="flex min-w-0 items-start gap-2.5 [contain:inline-size]">
                {!s && <Icon t={t} className="mt-1" />}
                <div className="min-w-0">
                  <p className="line-clamp-2 text-base font-medium [overflow-wrap:anywhere] text-foreground">
                    {s ? t.title : words(t)}
                  </p>
                  {!s && quiet(t) && (
                    <p className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
                      {quiet(t)}
                    </p>
                  )}
                  {s?.below}
                </div>
              </div>
              <div className="flex min-w-0 sm:justify-end sm:[&>div]:justify-end">
                {s?.button ?? answers(t, Boolean(on))}
              </div>
              {s?.inside && (
                <div className="col-span-full -mx-5 -mb-3.5">{s.inside}</div>
              )}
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
