// The branches view: main and each branch as a row that shows its own steps, left to right: predict,
// find people, send, result (core/steps.ts). The step to do now is open in its row, with the one thing
// to do; any other step opens on a click. What's true of every branch (no agent is connected, how your
// predictions have done) is said once, at the top. Your notes sit under the rows (Notes.tsx).
//
// A read model: what changes the market (a prediction, a merge) is written to the .tract file and the
// rows redraw. Nothing here approves or sends.

import { mainOf, type Branch, type BranchPerson, type Calibration } from "@core/branches.ts";
import { ownVsMain } from "@core/offers.ts";
import { stepsOf, type BranchCopy, type StepId } from "@core/steps.ts";
import { ChevronRight, Plus } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { BetLine } from "@/components/patterns/Bet";
import { ANSWER_ASKS } from "@/components/patterns/ConnectAgent";
import { CopyLine } from "@/components/patterns/CopyLine";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Stepper, StepperPanel } from "@/components/ui/stepper";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { cn, monthDay, plural } from "@/lib/utils";
import { DRAFT_FIRST, FIND_PEOPLE } from "../story/plain";
import { Prediction } from "./Compare";
import { Notes } from "./Notes";

type Asking = "open" | "running";

export function Branches({
  product,
  pages,
  agent,
  copy,
  waiting,
  looking,
  drafting,
  onOpenBranch,
  onOpenCopy,
  onOpenWaiting,
  onFind,
  onDraft,
  onChanged,
}: {
  product: string;
  // The GTM pages, so a change to them reads the branches again.
  pages: unknown;
  // Whether an agent here picks up what you ask, or it waits for one to connect.
  agent: boolean;
  // Each branch's copy and what it needs, by branch id.
  copy: Record<string, BranchCopy[]>;
  // Decisions about a branch's result that wait on you (keep or kill, merge, count it), from the one waiting list.
  waiting: { id: string; branch: string; text: string }[];
  // Searches for people, and first messages being written, filed and not finished, by the card they are for.
  looking: Record<string, Asking>;
  drafting: Record<string, Asking>;
  onOpenBranch: (id: string) => void;
  onOpenCopy: (id: string) => void;
  onOpenWaiting: (id: string) => void;
  // Ask an agent for people on a branch, or for a first message to each, for the branch's card when it has one.
  onFind: (branch: string, card: string | null) => void;
  onDraft: (branch: string, card: string | null) => void;
  onChanged: () => void;
}) {
  const [branches, setBranches] = useState<Branch[] | null>(null);
  const [calibration, setCalibration] = useState<Calibration | null>(null);
  // Which branch each card is on, whichever one is open.
  const [cards, setCards] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const read = useCallback(
    () =>
      api.branches(product).then(
        (r) => {
          setBranches(r.branches);
          setCalibration(r.calibration);
          setCards(r.cards);
          setError(null);
        },
        (e: Error) => setError(e.message),
      ),
    [product],
  );
  useEffect(() => {
    void read();
  }, [read, pages]);

  const all = branches ?? [];
  const mainId = mainOf(all);
  const main = all.find((b) => b.id === mainId) ?? null;
  const done = (b: Branch) => b.status === "killed" || b.status === "merged";
  // Main first: every branch is read against it. The settled ones close the list.
  const running = [...(main ? [main] : []), ...all.filter((b) => b.id !== mainId && !done(b))];
  const settled = all.filter((b) => b.id !== mainId && done(b));
  const askOn = (asks: Record<string, Asking>, b: Branch) => Object.entries(asks).find(([card]) => cards[card] === b.id || card === b.finding?.card)?.[1];

  // The first branch with something to do holds the screen's one solid button.
  const lead = running.find((b) => stepsOf(b, copy[b.id], askOn(looking, b)).now !== "result" || waiting.some((t) => t.branch === b.id))?.id;

  return (
    <div className="h-full overflow-y-auto overscroll-contain bg-canvas" aria-label="Branches" role="region">
      <div className="mx-auto max-w-5xl space-y-3 p-4 pb-24">
        <header className="flex items-start gap-3 px-1">
          <p className="min-w-0 flex-1 text-sm leading-snug text-muted-foreground">
            Main is what you sell today. A branch tries one change.
            {calibration && <span className="block">{calibration.says}</span>}
          </p>
          <NewBranch
            product={product}
            onStarted={(r) => {
              setBranches(r.branches);
              onChanged();
              toast.show("Branched from main. Write its prediction before anything goes out.");
            }}
          />
        </header>
        {!agent && (
          <section aria-label="Connect an agent" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-panel bg-background py-2.5 pr-2.5 pl-4 shadow-card">
            <p className="min-w-60 flex-1 text-sm">
              No agent is connected. <span className="text-muted-foreground">Finding people and writing drafts wait until one is. Run this in your terminal to set one up:</span>
            </p>
            <CopyLine text="tract connect" label="The command that connects an agent" />
          </section>
        )}
        {error && (
          <p role="alert" className="rounded-tile bg-background px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}
        {running.map((b) => (
          <Row
            key={b.id}
            branch={b}
            lead={b.id === lead}
            main={main}
            product={product}
            copy={copy[b.id] ?? []}
            waiting={waiting.filter((t) => t.branch === b.id)}
            looking={askOn(looking, b)}
            drafting={askOn(drafting, b)}
            onOpen={() => onOpenBranch(b.id)}
            onOpenCopy={onOpenCopy}
            onOpenWaiting={onOpenWaiting}
            onFind={() => onFind(b.id, b.finding?.card ?? null)}
            onDraft={() => onDraft(b.id, b.finding?.card ?? null)}
            onSaved={(r) => (setBranches(r), onChanged())}
          />
        ))}
        {settled.length > 0 && (
          <section aria-label="Finished branches" className="space-y-2 pt-2">
            <h2 className="px-1 text-sm font-medium">Finished</h2>
            <ul className="divide-y divide-border rounded-panel bg-background shadow-card">
              {settled.map((b) => (
                <li key={b.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm">
                  <OpenName branch={b} onOpen={() => onOpenBranch(b.id)} />
                  <span className="min-w-0 flex-1 text-muted-foreground">{offerLines(b, main)[0]?.text}</span>
                  <span className="text-muted-foreground">{b.verdict.says}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {branches && <Notes product={product} />}
      </div>
    </div>
  );
}

// A branch's name, which opens its board.
const OpenName = ({ branch: b, onOpen }: { branch: Branch; onOpen: () => void }) => (
  <button type="button" onClick={onOpen} aria-label={`${b.name}: open its board`} className="group flex min-w-0 items-center gap-0.5 rounded-item text-left text-base font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-selection">
    <span className="min-w-0 truncate">{b.main && b.name.trim().toLowerCase() !== "main" ? `Main: ${b.name}` : b.name}</span>
    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  </button>
);

function Row({
  branch: b,
  lead,
  main,
  product,
  copy,
  waiting,
  looking,
  drafting,
  onOpen,
  onOpenCopy,
  onOpenWaiting,
  onFind,
  onDraft,
  onSaved,
}: {
  branch: Branch;
  // It's the first row with something to do, so its action is the solid one.
  lead: boolean;
  // Main, whose offer this branch's one change is read against.
  main: Branch | null;
  product: string;
  copy: BranchCopy[];
  waiting: { id: string; text: string }[];
  looking: Asking | undefined;
  drafting: Asking | undefined;
  onOpen: () => void;
  onOpenCopy: (id: string) => void;
  onOpenWaiting: (id: string) => void;
  onFind: () => void;
  onDraft: () => void;
  onSaved: (branches: Branch[]) => void;
}) {
  const { steps, now } = stepsOf(b, copy, looking);
  // The step to do now is open until you pick another; doing one moves the row on by itself.
  const [picked, setPicked] = useState<StepId | null>(null);
  const open = picked ?? now ?? "result";
  return (
    <section role="group" data-branch={b.id} aria-label={`${b.main ? "Main" : "Branch"}: ${b.name}`} className="@container rounded-panel bg-background shadow-card">
      <div className="grid gap-x-4 gap-y-1 p-3 @3xl:grid-cols-[200px_minmax(0,1fr)]">
        <div className="space-y-0.5 px-1 pt-1.5 text-sm leading-snug">
          <OpenName branch={b} onOpen={onOpen} />
          {offerLines(b, main).map((l) => (
            <p key={l.text} className={cn("line-clamp-3", l.quiet && "text-muted-foreground")}>
              {l.text}
            </p>
          ))}
        </div>
        <Stepper label={`Steps for ${b.name}`} steps={steps.map((s) => ({ value: s.id, title: s.label, description: s.fact, done: s.done }))} value={open} current={now} onValueChange={(v) => setPicked(v === now ? null : v)}>
          <StepperPanel value="predict">
            <Predict
              branch={b}
              lead={lead}
              written={steps.some((s) => s.id === "predict" && s.done)}
              started={b.since !== null}
              onSave={(p) =>
                api.writePrediction(product, b.id, p).then((r) => {
                  setPicked(null);
                  onSaved(r.branches);
                })
              }
            />
          </StepperPanel>
          <StepperPanel value="find">
            <Find branch={b} looking={looking} lead={lead && now === "find"} onFind={onFind} />
          </StepperPanel>
          <StepperPanel value="send">
            <Send branch={b} copy={copy} drafting={drafting} lead={lead && now === "send"} onOpen={onOpenCopy} onDraft={onDraft} />
          </StepperPanel>
          <StepperPanel value="result">
            <Result branch={b} lead={lead} waiting={waiting} onOpen={onOpenWaiting} />
          </StepperPanel>
        </Stepper>
      </div>
    </section>
  );
}

function Predict({ branch: b, lead, written, started, onSave }: { branch: Branch; lead: boolean; written: boolean; started: boolean; onSave: (p: { says: string; test: { by: string; pass: string } }) => Promise<void> }) {
  const [changing, setChanging] = useState(false);
  const p = b.prediction;
  if (!written || changing || !p) return <Prediction branch={b} draft={p} lead={lead} className="bg-transparent p-0 [&_input]:bg-background" onSave={(x) => onSave(x).then(() => setChanging(false))} />;
  return (
    <Said
      says={`You predict ${p.pass} by ${monthDay(p.by)}.`}
      more={`${p.says && p.says !== p.pass ? `${p.says.replace(/\.$/, "")}. ` : ""}${started ? "Something went out, so it stays as written and gets scored." : "You can change it until something goes out."}`}
    >
      {!started && (
        <Button size="sm" variant="outline" onClick={() => setChanging(true)}>
          Change it
        </Button>
      )}
    </Said>
  );
}

// What a step says: where it stands, what that means, and its one action beside it.
const Said = ({ says, more, children }: { says: string; more?: string | null; children?: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
    <div className="min-w-52 flex-1 text-sm leading-snug">
      <p className="font-medium">{says}</p>
      {more && <p className="text-muted-foreground">{more}</p>}
    </div>
    {children}
  </div>
);

// What gets a waiting ask going, said where it waits.
const TELL = `Once one is connected, tell it: “${ANSWER_ASKS}”. `;

const STAGE: Record<BranchPerson["stage"], string> = { asked: "Not told yet", told: "Told", tried: "Tried it", paid: "Paid", left: "Left" };
const clean = (s: string): string => s.replace(/\s+/g, " ").trim().replace(/^["“'‘]+|["”'’]+$/g, "");

function Find({ branch: b, looking, lead, onFind }: { branch: Branch; looking: Asking | undefined; lead: boolean; onFind: () => void }) {
  const people = b.persons.length
    ? b.persons.map((p) => ({ id: p.id, name: p.name, said: p.said, url: p.url, where: STAGE[p.stage] }))
    : b.quotes.map((q) => ({ id: String(q.id), name: q.source, said: q.quote || q.title, url: q.url, where: "Not told yet" }));
  const n = Math.max(b.people, b.found);
  const last = b.finding?.last;
  const says = looking === "running" ? "Your agent is looking now." : looking ? "The search is waiting for an agent." : n ? `${plural(n, "person", "people")} found.` : "Nobody yet.";
  const more = looking
    ? `${looking === "open" ? TELL : ""}The people it finds show here.`
    : last?.status === "failed"
      ? `The last search stopped: ${last.said || "no reason given"}`
      : n
        ? null
        : "Your agent looks for people who said they have this problem and saves their words here. Nobody is contacted.";
  return (
    <div className="space-y-2.5">
      <Said says={says} more={more}>
        {!looking && (
          <Button size="sm" variant={lead ? "default" : "outline"} aria-label={`${n ? "Find 5 more" : FIND_PEOPLE} on ${b.name}`} onClick={onFind}>
            {n ? "Find 5 more" : FIND_PEOPLE}
          </Button>
        )}
      </Said>
      <Few items={people} label={`People on ${b.name}`}>
        {(p) => (
          <li key={p.id} className="flex items-baseline gap-3 py-2 text-sm">
            <div className="min-w-0 flex-1 leading-snug">
              <p className="font-medium">{p.name}</p>
              {p.said && <p className="text-muted-foreground">{`“${clean(p.said)}”`}</p>}
              {p.url && (
                <a href={p.url} target="_blank" rel="noreferrer" className="text-xs text-selection underline-offset-2 hover:underline">
                  Where they said it
                </a>
              )}
            </div>
            <span className="shrink-0 text-xs text-muted-foreground">{p.where}</span>
          </li>
        )}
      </Few>
    </div>
  );
}

const COPY: Record<BranchCopy["state"], string> = { fix: "Fix it", read: "Read it", ready: "Send it", draft: "Draft", sent: "Out" };

function Send({ branch: b, copy, drafting, lead, onOpen, onDraft }: { branch: Branch; copy: BranchCopy[]; drafting: Asking | undefined; lead: boolean; onOpen: (id: string) => void; onDraft: () => void }) {
  const mine = copy.filter((c) => c.state === "fix" || c.state === "read" || c.state === "ready").length;
  const out = copy.filter((c) => c.state === "sent").length;
  const people = Math.max(b.people, b.found);
  const says = mine ? `${plural(mine, "draft")} need${mine === 1 ? "s" : ""} you.` : drafting === "running" ? "Your agent is writing now." : drafting ? "The drafts are waiting for an agent." : out ? `${out} out.` : copy.length ? "Drafts, nothing out yet." : "Nothing written yet.";
  const more = drafting === "open" ? `${TELL}The drafts show here for you to read.` : !people && !copy.length ? "Find people first. Then your agent writes a first message to each." : "Your agent writes. You read each one, approve it and send it yourself.";
  return (
    <div className="space-y-2.5">
      <Said says={says} more={more}>
        {people > 0 && !drafting && (
          <Button size="sm" variant={lead && !mine ? "default" : "outline"} aria-label={`${DRAFT_FIRST} on ${b.name}`} onClick={onDraft}>
            {DRAFT_FIRST}
          </Button>
        )}
      </Said>
      <Few items={copy} label={`Copy on ${b.name}`}>
        {(c) => (
          <li key={c.id}>
            <button type="button" onClick={() => onOpen(c.id)} className="flex w-full items-baseline gap-3 rounded-item py-2 text-left text-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-selection">
              <span className="min-w-0 flex-1 leading-snug">
                <span className="block truncate font-medium">{c.title}</span>
                {c.state === "fix" && <span className="block text-warning">{`Can't go out: ${c.note}`}</span>}
              </span>
              <span className={cn("shrink-0 text-xs", c.state === "draft" || c.state === "sent" ? "text-muted-foreground" : "font-medium")}>{`${COPY[c.state]}${c.note && c.state !== "fix" ? ` · ${c.note}` : ""}`}</span>
            </button>
          </li>
        )}
      </Few>
    </div>
  );
}

const STAGES = [
  ["asked", "Found"],
  ["told", "Told"],
  ["tried", "Tried it"],
  ["paid", "Paid"],
] as const;

function Result({ branch: b, lead, waiting, onOpen }: { branch: Branch; lead: boolean; waiting: { id: string; text: string }[]; onOpen: (id: string) => void }) {
  const p = b.prediction;
  const begun = b.since !== null || b.n > 0;
  if (!begun && !waiting.length) return <Said says="Nothing has gone out yet." more={p?.by ? `Replies, sign-ups and payments count here. It's scored on ${monthDay(p.by)}.` : "Replies, sign-ups and payments count here, against what you predict."} />;
  return (
    <div className="space-y-3">
      <Said says={b.verdict.says} more={b.recommend ? `Tract would ${b.recommend.act} it. ${b.recommend.why}` : null}>
        {waiting.map((t, i) => (
          <Button key={t.id} size="sm" variant={lead && i === 0 ? "default" : "outline"} onClick={() => onOpen(t.id)}>
            {t.text}
          </Button>
        ))}
      </Said>
      <div className="grid gap-x-6 gap-y-3 @xl:grid-cols-[auto_minmax(0,1fr)] @xl:items-end">
        <dl className="flex gap-5">
          {STAGES.map(([k, label]) => (
            <div key={k} className="flex flex-col-reverse" aria-label={`${label}: ${b.stages[k]}`} role="group">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-base font-medium tabular-nums">{b.stages[k]}</dd>
            </div>
          ))}
        </dl>
        {p?.of && p.by ? (
          <figure>
            <BetLine tally={b.series} n={b.n} of={p.of} start={b.since} by={p.by} height={44} />
            <figcaption className="flex justify-between text-xs text-muted-foreground tabular-nums">
              <span>{b.since ? `First sent ${monthDay(b.since)}` : ""}</span>
              <span>{`${p.of} by ${monthDay(p.by)}`}</span>
            </figcaption>
          </figure>
        ) : null}
      </div>
    </div>
  );
}

// The first few of a list, and the rest on request.
const FEW = 3;
function Few<T>({ items, label, children }: { items: T[]; label: string; children: (item: T) => ReactNode }) {
  const [every, setEvery] = useState(false);
  if (!items.length) return null;
  return (
    <div className="border-t border-border">
      <ul aria-label={label} className="divide-y divide-border">
        {(every ? items : items.slice(0, FEW)).map(children)}
      </ul>
      {items.length > FEW && (
        <button type="button" aria-expanded={every} onClick={() => setEvery((v) => !v)} className="rounded-item py-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-selection">
          {every ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
    </div>
  );
}

// What a row sells: on main, who it's for and what it promises; on a branch, only what it changes, each
// on its own line, then what stayed the same.
const buyers = (b: Branch): string => {
  const [first, ...rest] = b.offer.audiences;
  return first ? `${first.who.trim().replace(/\.$/, "")}${rest.length ? ` and ${rest.length} more` : ""}` : "";
};
const offerLines = (b: Branch, main: Branch | null): { text: string; quiet?: boolean }[] => {
  if (b.main || !main) return [{ text: buyers(b) ? `For ${buyers(b)}` : "No buyer yet" }, { text: b.offer.promise || "No promise yet", quiet: true }];
  const own = ownVsMain(b.offer, main.offer);
  if (!own.length) return [{ text: "Same offer as main so far", quiet: true }];
  const kept = ([["audiences", "buyer"], ["promise", "promise"], ["price", "price"]] as const).flatMap(([f, word]) => (own.includes(f) ? [] : [word]));
  return [
    ...(own.includes("audiences") ? [{ text: `New buyer: ${buyers(b) || "none"}` }] : []),
    ...(own.includes("promise") ? [{ text: `New promise: “${b.offer.promise}”` }] : []),
    ...(own.includes("price") ? [{ text: `New price: ${b.offer.price || "none"}` }] : []),
    ...(own.includes("offer") ? [{ text: "New offer line" }] : []),
    ...(kept.length ? [{ text: `Same ${kept.join(" and ")} as main`, quiet: true }] : []),
  ];
};

// A person starts a branch from main: one change (a buyer, a promise or a price) and who to look for,
// the same draft an agent's branch_from_main makes. Main stays as it is.
const CHANGES = [
  { value: "buyer", label: "Buyer", placeholder: "A different kind of customer" },
  { value: "promise", label: "Promise", placeholder: "What you'd promise them instead" },
  { value: "price", label: "Price", placeholder: "What you'd charge instead" },
] as const;
type Change = (typeof CHANGES)[number]["value"];

function NewBranch({ product, onStarted }: { product: string; onStarted: (r: { page: string; branches: Branch[] }) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [change, setChange] = useState<Change>("buyer");
  const [to, setTo] = useState("");
  const [find, setFind] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pick = CHANGES.find((c) => c.value === change) ?? CHANGES[0];
  const ready = name.trim() && to.trim() && find.trim() && !busy;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button size="sm" variant="outline" className="shrink-0" />}>
        <Plus className="size-3.5" aria-hidden="true" /> New branch
      </PopoverTrigger>
      <PopoverContent title="New branch from main" align="start">
        <form
          aria-label="New branch from main"
          className="w-80 space-y-2.5 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ready) return;
            setBusy(true);
            setError(null);
            api.startBranch(product, { name: name.trim(), [change]: to.trim(), find: find.trim() }).then(
              (r) => {
                setOpen(false);
                setName("");
                setTo("");
                setFind("");
                onStarted(r);
              },
              (err: Error) => setError(err.message),
            ).finally(() => setBusy(false));
          }}
        >
          <p className="text-xs text-muted-foreground">Main stays as it is. A branch changes one thing, so the two compare.</p>
          <Field label="Name">
            <Input aria-label="Branch name" value={name} maxLength={60} placeholder="A short name for it" onChange={(e) => setName(e.target.value)} />
          </Field>
          <SegmentedControl<Change> label="What it changes from main" value={change} options={CHANGES.map((c) => ({ value: c.value, label: c.label }))} onValueChange={setChange} />
          <Field label={`The new ${pick.label.toLowerCase()}`}>
            <Input aria-label={`The new ${pick.label.toLowerCase()}`} value={to} maxLength={change === "price" ? 80 : change === "buyer" ? 120 : 200} placeholder={pick.placeholder} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Field label="What should your agent look for?">
            <Input aria-label="Who to look for" value={find} maxLength={300} placeholder="People asking how to get paid on time" onChange={(e) => setFind(e.target.value)} />
          </Field>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <Button size="sm" type="submit" disabled={!ready}>
            Start the branch
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="space-y-1">
    <span className="block text-xs text-muted-foreground" aria-hidden="true">
      {label}
    </span>
    {children}
  </div>
);
