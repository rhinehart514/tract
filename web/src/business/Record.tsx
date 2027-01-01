// Everything kept about one business, what can be asked for on it, and the way to take it off Cofork.
// It sits under the panes that say where it stands, out of the way of the work.

import { useMemo, useState } from "react";
import type { Thing } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { ActButtons } from "@/lab/acts/ActButtons";
import { note } from "@/lab/shell/ctx";
import { receiptWords, useBusinesses } from "@/lab/shell/data";
import { Records } from "@/lab/thing/Records";
import { Numbers } from "@/lab/thing/Thing";
import { placeQuery, sayMine, useLook } from "@/lib/protocol";

const LINK = "rounded-item text-sm underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-selection pointer-coarse:py-3";

export function Record({ space }: { space: string }) {
  const { seen, tick } = useLook(useMemo(() => placeQuery(space), [space]));
  const name = useBusinesses().find((b) => b.space === space)?.name ?? space;
  if (!seen?.thing) return null;
  return (
    <section aria-label="On record" className="max-w-3xl px-4 pt-8 pb-4">
      <h2 className="mb-2 text-base font-medium">On record</h2>
      <Records at={space} groups={seen.groups} tick={tick} open={["goal"]} />
      {seen.thing.series?.some((x) => x.days.length) && <ByDay thing={seen.thing} />}
      <ActButtons on={space} can={seen.thing.can} className="mt-4" />
      <div className="mt-8"><Remove space={space} name={name} /></div>
    </section>
  );
}

function ByDay({ thing }: { thing: Thing }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={LINK}>Day by day</button>
      {open && <Numbers thing={thing} />}
    </div>
  );
}

// Said twice: the second press is the yes, and the folder stays on this computer.
function Remove({ space, name }: { space: string; name: string }) {
  const [sure, setSure] = useState(false);
  const remove = () =>
    void sayMine({ space, act: "remove-business", on: space, input: {} }).then(
      (r) => {
        const out = receiptWords(r);
        note(out.says, out.bad);
        if (!out.bad) window.location.hash = "#/";
      },
      (e: Error) => note(e.message, true),
    );
  if (!sure) return <button type="button" className={`${LINK} text-muted-foreground`} onClick={() => setSure(true)}>Remove</button>;
  return (
    <span role="alertdialog" aria-label={`Remove ${name}`} className="flex flex-wrap items-center gap-2 text-sm">
      Remove {name} from Cofork? Its folder stays.
      <Button size="sm" variant="destructive" className="pointer-coarse:min-h-11" onClick={remove}>Yes, remove it</Button>
      <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setSure(false)}>Keep it</Button>
    </span>
  );
}
