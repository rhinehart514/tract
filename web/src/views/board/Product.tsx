// What the product is and could become (docs/adr/0032), drawn three ways over the same thinking: Shape (its
// parts, sized by how much each matters, today and in what it becomes), Change (what each part turns into) and
// Versions (the branches where the product is something else, and what was turned down). Picking a part shows
// how deep the thinking goes. A read model: the yes to a line is in Waiting on you, and the rest is asked of
// Claude, never typed here.

import type { BecomingRead, Fate, ProductArea } from "@core/becoming.ts";
import type { Branch } from "@core/branches.ts";
import { hierarchy, treemap, treemapSquarify } from "d3-hierarchy";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { EmptyState } from "@/components/patterns/EmptyState";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { api } from "@/lib/api";
import { readPref, writePref } from "@/lib/boardview";
import { cn, monthDay, plural } from "@/lib/utils";

const LOOKS = ["shape", "change", "versions"] as const;
type Look = (typeof LOOKS)[number];
const LOOK_LABEL: Record<Look, string> = { shape: "Shape", change: "Change", versions: "Versions" };
type When = "today" | "becomes";

// How much a part weighs, from what happens to it: the one thing agents say about its size. 0 isn't there.
const WEIGHT: Record<Fate, Record<When, number>> = {
  stays: { today: 1, becomes: 1 },
  grows: { today: 1, becomes: 2 },
  splits: { today: 1, becomes: 1.6 },
  merges: { today: 1, becomes: 0 },
  fades: { today: 1.5, becomes: 0.5 },
  new: { today: 0, becomes: 2 },
};
const TAG: Partial<Record<Fate, string>> = { new: "New", grows: "Grows", splits: "Splits", fades: "Fades" };

const THINK = {
  asked: "Think through what this product could become",
  ask: "Think through what this product could become. Call get_product with how: true and follow it: read the code and what people said, then save what holds up with propose_product: a line for today and what it becomes when none is agreed or waiting, its areas, one area taken all the way down, and the ideas worth keeping. Don't change the board or any copy.",
};
const deeper = (a: ProductArea) => ({
  asked: `Look deeper into ${a.name}`,
  ask: `Go deep on one area of this product: “${a.name}” (${a.id}). Call get_product with how: true and follow its steps for one area: what the person is really in the middle of, the fullest version, what it changes elsewhere, and the strongest reason it could be wrong. Save it with propose_product (dive). Don't change the board or any copy.`,
});

export function Product({
  product,
  changed,
  onAsk,
  onDecide,
  onOpenBranch,
}: {
  product: string;
  // Changes when the file or what waits does, so the thinking reads again.
  changed: unknown;
  onAsk: (a: { ask: string; asked: string }) => void;
  // Opens the line waiting for a yes.
  onDecide: () => void;
  onOpenBranch: (id: string) => void;
}) {
  const [read, setRead] = useState<BecomingRead | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [look, setLookState] = useState<Look>(() => readPref("tract:product-look", LOOKS, "shape"));
  const setLook = (l: Look) => (setLookState(l), writePref("tract:product-look", l));
  const [when, setWhen] = useState<When>("becomes");
  const [picked, setPicked] = useState<string | null>(null);
  const load = useCallback(
    () =>
      Promise.all([api.product(product), api.branches(product)]).then(
        ([p, b]) => (setRead(p), setBranches(b.branches), setError(null)),
        (e: Error) => setError(e.message),
      ),
    [product],
  );
  useEffect(() => {
    void load();
  }, [load, changed]);

  if (error)
    return (
      <p role="alert" className="p-6 text-sm text-destructive">
        {error}
      </p>
    );
  if (!read) return <div className="h-full bg-canvas" aria-busy="true" />;

  const line = read.line ?? read.waiting;
  const area = read.areas.find((a) => a.id === picked) ?? null;
  const pick = (id: string) => setPicked((was) => (was === id ? null : id));
  // The empty view asks for the thinking itself; a view with parts has them to click.
  const none = !line && !read.areas.length && !read.ideas.length && !read.versions.length;

  return (
    <div role="region" aria-label="Product" className="@container h-full overflow-y-auto overscroll-contain bg-canvas">
      {none ? (
        <EmptyState title="Nobody has worked out what this product could become yet. Claude reads the code and what people said, then proposes it for your yes." action={<Button onClick={() => onAsk(THINK)}>Think it through</Button>} />
      ) : (
        <div className="mx-auto flex min-h-full max-w-6xl flex-col gap-4 p-4 pb-10 @3xl:p-6">
          <header className="flex flex-wrap items-start gap-x-6 gap-y-3 px-1">
            <div className="min-w-64 flex-1 space-y-1">
              {read.mission && <p className="text-sm text-muted-foreground">{read.mission.says}</p>}
              {line && <h2 className="max-w-[44ch] text-base font-medium text-balance">{look === "shape" && when === "today" ? line.today : line.becomes}</h2>}
              {read.waiting && (
                <p className="flex flex-wrap items-center gap-2 pt-1 text-sm text-muted-foreground">
                  {read.line ? "A new line waits for your yes." : "Waits for your yes. No agent works from it until then."}
                  <Button size="sm" onClick={onDecide}>
                    Decide
                  </Button>
                </p>
              )}
              {read.heard && read.heard.people > 0 && read.line && !read.waiting && <p className="text-sm text-muted-foreground">{plural(read.heard.people, "person has", "people have")} said something since you agreed it on {monthDay(read.line.on)}.</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {look === "shape" && read.areas.length > 0 && <SegmentedControl<When> label="When" className="bg-background" value={when} options={[{ value: "today", label: "Today" }, { value: "becomes", label: "Becoming" }]} onValueChange={setWhen} />}
              <SegmentedControl<Look> label="Look" className="bg-background" value={look} options={LOOKS.map((l) => ({ value: l, label: LOOK_LABEL[l] }))} onValueChange={setLook} />
            </div>
          </header>

          {look === "versions" ? (
            <Versions read={read} branches={branches} onOpen={onOpenBranch} />
          ) : !read.areas.length ? (
            <EmptyState title="The product isn't sorted into its parts yet." action={<Button variant={read.waiting ? "outline" : "default"} onClick={() => onAsk(THINK)}>Sort it into parts</Button>} />
          ) : (
            <div className="flex flex-1 flex-col gap-3 @3xl:flex-row">
              <div className="min-w-0 flex-1">{look === "shape" ? <Shape areas={read.areas} ideas={read.ideas} when={when} picked={picked} onPick={pick} /> : <Change areas={read.areas} picked={picked} onPick={pick} />}</div>
              {area && <Detail area={area} read={read} onDeeper={() => onAsk(deeper(area))} />}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Shape: the parts, sized

const tile = "rounded-panel bg-background text-left shadow-card outline-none focus-visible:ring-2 focus-visible:ring-selection aria-pressed:ring-2 aria-pressed:ring-selection";
const GAP = 10;

type Box = { x: number; y: number; w: number; h: number };
const boxesOf = (areas: ProductArea[], when: When, w: number, h: number): Map<string, Box> => {
  // One order for both views, so a part changes size more than it changes place.
  const order = areas.filter((a) => WEIGHT[a.fate][when] > 0).sort((a, b) => WEIGHT[b.fate].becomes - WEIGHT[a.fate].becomes);
  type Leaf = { id: string; v: number; children?: Leaf[] };
  const root = hierarchy<Leaf>({ id: "", v: 0, children: order.map((a) => ({ id: a.id, v: WEIGHT[a.fate][when] })) }).sum((d) => d.v);
  const laid = treemap<Leaf>().size([w, h]).tile(treemapSquarify.ratio(1.2)).paddingInner(GAP).round(true)(root);
  return new Map(laid.leaves().map((l) => [l.data.id, { x: l.x0, y: l.y0, w: l.x1 - l.x0, h: l.y1 - l.y0 }]));
};

function Shape({ areas, ideas, when, picked, onPick }: { areas: ProductArea[]; ideas: BecomingRead["ideas"]; when: When; picked: string | null; onPick: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number] | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize([el.clientWidth, el.clientHeight]));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const now = size ? boxesOf(areas, when, ...size) : null;
  // A part that isn't there in this view waits where it will be, unseen.
  const other = size ? boxesOf(areas, when === "today" ? "becomes" : "today", ...size) : null;
  return (
    <div ref={ref} className="relative h-[520px] @3xl:h-[460px]">
      {now &&
        areas.map((a) => {
          const box = now.get(a.id) ?? other?.get(a.id);
          if (!box) return null;
          const gone = !now.has(a.id);
          const big = box.w > 220 && box.h > 180;
          // What's behind a part, where there's room: its ideas in their own words, or how many.
          const open = when === "becomes" ? ideas.filter((i) => i.area === a.id && i.is === "open") : [];
          const foot = big ? open.slice(0, 2).map((i) => i.says) : open.length > 0 && box.h > 130 ? [plural(open.length, "idea")] : [];
          return (
            <button
              key={a.id}
              type="button"
              aria-pressed={picked === a.id}
              aria-hidden={gone}
              tabIndex={gone ? -1 : 0}
              onClick={() => onPick(a.id)}
              style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
              className={cn(tile, "absolute flex flex-col overflow-hidden p-3 transition-[left,top,width,height,opacity] duration-400 ease-out motion-reduce:transition-none", gone && "pointer-events-none opacity-0")}
            >
              <span className="flex w-full items-baseline gap-2">
                <span className={cn("min-w-0 flex-1 truncate font-medium", big ? "text-base" : "text-sm")}>{a.name}</span>
                {when === "becomes" && TAG[a.fate] && box.w > 130 && <span className="text-xs text-muted-foreground">{TAG[a.fate]}</span>}
              </span>
              {box.h > 72 && <span className={cn("mt-0.5 leading-snug text-muted-foreground", big ? "text-base" : "text-sm", box.h > 150 ? "line-clamp-4" : "line-clamp-2")}>{a[when]}</span>}
              {foot.length > 0 && (
                <span className="mt-auto w-full space-y-1 pt-2">
                  {foot.map((f) => (
                    <span key={f} className="block truncate text-xs text-muted-foreground">
                      {f}
                    </span>
                  ))}
                </span>
              )}
            </button>
          );
        })}
    </div>
  );
}

// ---------------------------------------------------------------- Change: what each part turns into

const UNIT = 58;
const PAD = 10;
type Bar = { area: ProductArea; y: number; h: number };
const stack = (areas: ProductArea[], when: When): Bar[] => {
  let y = 0;
  return areas.map((area) => {
    const h = Math.round(UNIT * Math.max(1, WEIGHT[area.fate][when]));
    const bar = { area, y, h };
    y += h + PAD;
    return bar;
  });
};

function Change({ areas, picked, onPick }: { areas: ProductArea[]; picked: string | null; onPick: (id: string) => void }) {
  const left = stack(areas.filter((a) => a.fate !== "new"), "today");
  // What's new leads; a part that joins another or fades back has no place of its own.
  const right = stack([...areas.filter((a) => a.fate === "new"), ...areas.filter((a) => a.fate !== "new" && a.fate !== "merges" && a.fate !== "fades")], "becomes");
  const tall = (bars: Bar[]) => bars.reduce((n, b) => Math.max(n, b.y + b.h), 0);
  const height = Math.max(tall(left), tall(right));
  const from = (bar: Bar) => right.find((r) => r.area.id === (bar.area.fate === "merges" ? bar.area.into : bar.area.id));
  // Everything that lands on a part shares its edge, by how much each brings.
  const filled = new Map<string, number>();
  const flows = left.map((l) => {
    const to = from(l);
    if (!to) return { id: l.area.id, l, to: null };
    const total = left.filter((x) => from(x) === to).reduce((n, x) => n + x.h, 0);
    const at = to.y + (filled.get(to.area.id) ?? 0);
    const h = (l.h / total) * to.h;
    filled.set(to.area.id, at + h - to.y);
    return { id: l.area.id, l, to: { y: at, h } };
  });
  const col = (bars: Bar[], when: When, label: string) => (
    <ul aria-label={label} className="relative" style={{ height }}>
      {bars.map(({ area: a, y, h }) => (
        <li key={a.id} className="absolute inset-x-0" style={{ top: y, height: h }}>
          <button type="button" aria-pressed={picked === a.id} onClick={() => onPick(a.id)} className={cn(tile, "flex size-full flex-col justify-center overflow-hidden px-3")}>
            <span className="flex w-full items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{a.name}</span>
              {when === "becomes" && a.fate === "new" && <span className="text-xs text-muted-foreground">New</span>}
              {when === "today" && a.fate === "fades" && <span className="text-xs text-muted-foreground">Fades</span>}
            </span>
            <span className={cn("text-xs text-muted-foreground", h > 80 ? "line-clamp-3" : "line-clamp-1")}>{a[when]}</span>
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <div>
      <div className="grid grid-cols-[2fr_1fr_2fr] px-1 pb-2 text-sm text-muted-foreground" aria-hidden="true">
        <span>Today</span>
        <span />
        <span>Becoming</span>
      </div>
      <div className="grid grid-cols-[2fr_1fr_2fr]">
        {col(left, "today", "Today")}
        <svg aria-hidden="true" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
          {flows.map(({ id, l, to }) => {
            const [a, b] = [l.y + 8, l.y + l.h - 8];
            const mid = l.y + l.h / 2;
            const on = picked === id;
            const d = to
              ? `M0 ${a}C50 ${a} 50 ${to.y + 4} 100 ${to.y + 4}L100 ${to.y + to.h - 4}C50 ${to.y + to.h - 4} 50 ${b} 0 ${b}Z`
              : `M0 ${a}C40 ${a} 55 ${mid} 80 ${mid}C55 ${mid} 40 ${b} 0 ${b}Z`;
            return <path key={id} d={d} className={cn("transition-opacity duration-150", on ? "fill-selection opacity-45" : "fill-foreground", !on && (to ? "opacity-12" : "opacity-6"))} />;
          })}
        </svg>
        {col(right, "becomes", "Becoming")}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- a part, up close

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="text-sm leading-snug">{children}</dd>
  </div>
);

function Detail({ area: a, read, onDeeper }: { area: ProductArea; read: BecomingRead; onDeeper: () => void }) {
  const ideas = read.ideas.filter((i) => i.area === a.id);
  const into = read.areas.find((x) => x.id === a.into);
  // On a phone it opens under the parts: bring it up.
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    // It can answer with a promise, which an effect must not return.
    ref.current?.scrollIntoView({ block: "nearest" });
  }, [a.id]);
  return (
    <section ref={ref} aria-label={a.name} className="shrink-0 space-y-3 self-stretch @3xl:self-start rounded-panel bg-background p-4 shadow-card @3xl:w-72">
      <h3 className="text-base font-medium">{a.name}</h3>
      <dl className="space-y-3">
        {a.fate !== "new" && <Row label="Today">{a.today}</Row>}
        <Row label={into ? `Joins ${into.name}` : a.fate === "fades" ? "Fades back" : "Becoming"}>{a.becomes}</Row>
        {a.dive && (
          <>
            <Row label="What it's really about">{a.dive.really}</Row>
            <Row label="At its best">{a.dive.fullest}</Row>
            <Row label="What it changes">{a.dive.changes}</Row>
            <Row label="Could break it">{a.dive.breaks}</Row>
          </>
        )}
        {ideas.map((i) => (
          <Row key={i.id} label={i.is === "turned-down" ? "Turned down" : "Idea"}>
            {i.says} <span className="text-muted-foreground">{i.why}</span>
          </Row>
        ))}
      </dl>
      <Button size="sm" variant="outline" onClick={onDeeper}>
        {a.dive ? "Look again" : "Look deeper"}
      </Button>
    </section>
  );
}

// ---------------------------------------------------------------- Versions, side by side

const buyers = (b: Branch) => b.offer.audiences.map((a) => a.who).join(", ");
const people = (b: Branch) => {
  const heard = b.people - b.stages.asked;
  return b.people ? `${plural(b.people, "person", "people")}${heard > 0 ? `, ${heard} further along` : ""}` : "Nobody yet";
};

function Versions({ read, branches, onOpen }: { read: BecomingRead; branches: Branch[]; onOpen: (id: string) => void }) {
  const main = branches.find((b) => b.main) ?? null;
  const cols = [
    ...(main ? [{ b: main, is: read.line ? "What you agreed" : "The product as it is" }] : []),
    ...read.versions.flatMap((v) => {
      const b = branches.find((x) => x.id === v.id);
      return b ? [{ b, is: v.is }] : [];
    }),
  ];
  // Only the offer can be the same as main's: a prediction and people are each branch's own.
  const OFFER = new Set(["Promise", "For", "Price"]);
  const rows: [string, (b: Branch) => string][] = [
    ["Promise", (b) => b.offer.promise || "None yet"],
    ["For", (b) => buyers(b) || "Nobody yet"],
    ["Price", (b) => b.offer.price || "None yet"],
    ["Prediction", (b) => (b.prediction ? b.prediction.pass : "Not written")],
    ["People", people],
  ];
  const down = read.ideas.filter((i) => i.is === "turned-down");
  return (
    <div className="space-y-5">
      {cols.length > 1 && (
        <div className="overflow-x-auto pb-3">
          <table className="w-full table-fixed border-separate border-spacing-x-2 border-spacing-y-1.5 text-left text-sm leading-snug">
            <thead>
              <tr>
                <td className="w-20" />
                {cols.map(({ b, is }) => (
                  <th key={b.id} scope="col" className="w-60 rounded-panel bg-background p-3 align-top font-normal shadow-card">
                    <button type="button" onClick={() => onOpen(b.id)} className="rounded-item text-left font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-selection">
                      {is}
                    </button>
                    <span className="mt-1 block text-xs text-muted-foreground">{b.main ? "Main" : b.name}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, of]) => (
                <tr key={label}>
                  <th scope="row" className="py-2 pl-1 align-top text-xs font-normal text-muted-foreground">
                    {label}
                  </th>
                  {cols.map(({ b }) => {
                    const same = OFFER.has(label) && main !== null && !b.main && of(b) === of(main);
                    return (
                      <td key={b.id} className={cn("rounded-tile px-3 py-2 align-top", same ? "text-muted-foreground" : "bg-background")}>
                        {same ? "Same" : of(b)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {read.sameProduct.length > 0 && (
        <p className="px-1 text-sm text-muted-foreground">
          {plural(read.sameProduct.length, "branch sells", "branches sell")} the product as it is, to someone else or at another price: {read.sameProduct.join(", ")}.
        </p>
      )}
      {cols.length < 2 && read.sameProduct.length === 0 && <p className="px-1 text-sm text-muted-foreground">No branch tries a different version of the product yet. Ask Claude to branch from main with one.</p>}
      {down.length > 0 && (
        <section aria-label="Turned down" className="space-y-2">
          <h3 className="px-1 text-sm font-medium">Turned down</h3>
          <ul className="divide-y divide-border rounded-panel bg-background shadow-card">
            {down.map((i) => (
              <li key={i.id} className="px-4 py-2.5 text-sm leading-snug">
                {i.says} <span className="text-muted-foreground">{i.why}{i.reopen ? ` Worth another look if: ${i.reopen}` : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
