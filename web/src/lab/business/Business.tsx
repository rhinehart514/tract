// One living company (docs/specs/business-lab.md, "Business"): its system, full size and live. What
// it is and how it earns in one line, the channel, what's holding it back said where it happens, the
// weeks to drag through, and any step opened in place.

import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { addressOf } from "@protocol/client.ts";
import type { Thing } from "@protocol/types.ts";
import type { SystemData } from "@core/systemread.ts";
import { Skeleton } from "@/components/patterns/Skeleton";
import { ErrorState } from "@/components/patterns/ErrorState";
import { placeQuery, sayMine, useLook } from "@/lib/protocol";
import { experimentsHash, hashOf } from "@/now/where";
import { ActButtons } from "../acts/ActButtons.tsx";
import { Records } from "../thing/Records.tsx";
import { Numbers } from "../thing/Thing.tsx";
import { note } from "../shell/ctx";
import { receiptWords } from "../shell/data";
import { Channel } from "../system/Channel.tsx";
import { useSystem } from "../system/useSystem.ts";
import { AimForm, EarnsForm } from "./Forms.tsx";
import { Done, Scrub } from "./Scrub.tsx";
import { Turn } from "./Turn.tsx";
import { StepPanel } from "./StepPanel.tsx";
import { knownLine, priceWords } from "./words.ts";

export interface BusinessProps {
  space: string;
  // Drawn inside an environment's pane, which has its own title and height.
  inset?: boolean;
  // Goes to a thing or a workspace; left out, by its address.
  onOpen?: ((at: string) => void) | undefined;
}

export function Business({ space, onOpen, inset = false }: BusinessProps) {
  const { data, error, retry } = useSystem(addressOf(space));
  const name = data?.name;
  useLayoutEffect(() => {
    if (name && !inset) document.title = `${name} · Tract`;
  }, [name, inset]);
  if (error) return <ErrorState message={`Can't read how it works: ${error.message}`} onRetry={retry} />;
  if (!data)
    return (
      <div className="space-y-4 p-8" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-96 w-full rounded-panel" />
      </div>
    );
  return <BusinessView key={data.space} data={data} inset={inset} onOpen={onOpen ?? ((at) => (window.location.hash = hashOf(at)))} />;
}

// Said twice: the second press is the yes, and the folder stays on this computer.
function Remove({ space, name }: { space: string; name: string }) {
  const [sure, setSure] = useState(false);
  const small = "rounded-item text-sm text-muted-foreground underline decoration-border underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2";
  if (!sure)
    return (
      <button type="button" className={small} onClick={() => setSure(true)}>
        Remove
      </button>
    );
  return (
    <span role="alertdialog" aria-label={`Remove ${name}`} className="flex flex-wrap items-center gap-2 text-sm">
      Remove {name} from Cofork? Its folder stays.
      <button
        type="button"
        className="rounded-full bg-primary px-3 py-1 text-primary-foreground"
        onClick={() =>
          void sayMine({ space, act: "remove-business", on: space, input: {} }).then(
            (r) => {
              const out = receiptWords(r);
              note(out.says, out.bad);
              if (!out.bad) window.location.hash = "#/";
            },
            (e: Error) => note(e.message, true),
          )
        }
      >
        Yes, remove it
      </button>
      <button type="button" className={small} onClick={() => setSure(false)}>
        Keep it
      </button>
    </span>
  );
}

export function BusinessView({ data, onOpen, inset = false }: { data: SystemData; onOpen: (at: string) => void; inset?: boolean }) {
  const Title = inset ? "h3" : "h1";
  const [selected, setSelected] = useState<string | null>(null);
  const [week, setWeek] = useState<string | null>(null);
  const [form, setForm] = useState<"earns" | "aim" | null>(null);
  const step = data.steps.find((s) => s.id === selected);
  const close = useCallback(() => {
    const id = selected;
    setSelected(null);
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-step="${id}"]`)?.focus());
  }, [selected]);
  const price = priceWords(data);
  const also = data.constraint.also.filter((a) => a.step !== data.constraint.step);
  return (
    <div className={inset ? "w-full" : "canvas-fill h-full min-h-0 w-full flex-1 overflow-y-auto"}>
      <div className={inset ? "flex flex-col px-3 py-2" : "mx-auto flex max-w-[1520px] flex-col px-4 pt-4 pb-6 sm:px-8"}>
        <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <Title className={inset ? "text-base font-medium" : "text-2xl font-medium tracking-tight"}>{data.name}</Title>
          <button type="button" onClick={() => setForm(form === "earns" ? null : "earns")} aria-expanded={form === "earns"} className="rounded-item text-left text-sm underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2">
            {data.earns.word}
            {price ? `, ${price}` : ""}
          </button>
          <p className="w-full text-sm text-muted-foreground lg:ml-auto lg:w-auto">{knownLine(data)}</p>
          <a href={experimentsHash(data.space)} className="rounded-full px-3 py-1 text-sm ring-1 ring-border outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2">
            {data.experiments.filter((x) => x.ended?.keep !== false).length ? `${data.experiments.filter((x) => x.ended?.keep !== false).length} ${data.experiments.filter((x) => x.ended?.keep !== false).length === 1 ? "bet" : "bets"}` : "Experiments"}
          </a>
        </header>
        {/* Over the channel, so nothing moves under the hand. */}
        {form && (
          <div className="relative z-popover h-0">
            <div className={`absolute top-2 flex w-full ${form === "aim" ? "justify-end" : "justify-start"}`}>{form === "earns" ? <EarnsForm data={data} onClose={() => setForm(null)} /> : <AimForm data={data} onClose={() => setForm(null)} />}</div>
          </div>
        )}

        {/* What holds it back, said in the same place on every business. */}
        <p className={inset ? "mt-1 max-w-3xl text-sm leading-snug" : "mt-2 max-w-3xl text-lg leading-snug text-balance"}>{data.constraint.says}</p>

        <div className="mt-3">
          <Channel data={data} size="full" selected={selected} onSelect={(id) => (setWeek(null), setSelected(id))} week={week} onAim={() => setForm("aim")} detail={step ? <StepPanel key={step.id} data={data} step={step} onClose={close} onOpen={onOpen} /> : undefined} />
        </div>

        {/* On a short screen the weeks stay at the foot, whole, instead of half under the fold. */}
        <div className="mt-1 md:sticky md:bottom-0 md:z-raised md:bg-(--canvas) md:pt-3 md:pb-4 md:before:pointer-events-none md:before:absolute md:before:inset-x-0 md:before:bottom-full md:before:h-6 md:before:bg-linear-to-t md:before:from-(--canvas)">
          <Scrub data={data} week={week} onWeek={setWeek} />
        </div>

        {week && (
          <div className="mt-6">
            <Done data={data} week={week} />
          </div>
        )}

        {!step && !week && (
          <div className="mt-6 empty:hidden">
            <Turn data={data} onStep={setSelected} />
          </div>
        )}

        {also.length > 0 && !step && !week && (
          <ul className="mt-6 space-y-1 text-sm">
            {also.map((a) => (
              <li key={a.says}>
                <button type="button" onClick={() => setSelected(a.step)} className="rounded-item text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60">
                  <span className="text-muted-foreground">Also: </span>
                  {a.says}
                </button>
              </li>
            ))}
          </ul>
        )}

        {!step && !week && <OnRecord space={data.space} />}

        {/* Rarely wanted, so it's at the foot, out of the way of the work. */}
        {!step && !week && (
          <div className="mt-10">
            <Remove space={data.space} name={data.name} />
          </div>
        )}
      </div>
    </div>
  );
}

// Everything kept about it, and everything that can be asked for, under the picture of how it works.
function OnRecord({ space }: { space: string }) {
  const { seen, tick } = useLook(useMemo(() => placeQuery(space), [space]));
  if (!seen?.thing) return null;
  return (
    <section aria-label="On record" className="mt-10 max-w-3xl">
      <h2 className="mb-2 text-base font-medium">On record</h2>
      <Records at={space} groups={seen.groups} tick={tick} open={["goal"]} />
      {seen.thing.series?.some((x) => x.days.length) && <ByDay thing={seen.thing} />}
      <ActButtons on={space} can={seen.thing.can} className="mt-4" />
    </section>
  );
}

// Its own lines day by day, when somebody wants them: the channel above is by week.
function ByDay({ thing }: { thing: Thing }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="rounded-item text-sm underline decoration-border underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 pointer-coarse:py-2">
        Day by day
      </button>
      {open && <Numbers thing={thing} />}
    </div>
  );
}
