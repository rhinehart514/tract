// What came back from somebody you wrote to, in one press: they replied, or they paid and how much.
// Said on their step, through the protocol like everything else.

import { useState } from "react";
import type { Address } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { askFor, askId, placeQuery, useOnce } from "@/lib/protocol";
import { spaceOf } from "./where";

export function Heard({ step }: { step: Address }) {
  const thing = useOnce(placeQuery(step)).seen?.thing;
  const can = thing?.can?.find((c) => c.act === "heard");
  // Said once is said: only what's still to come is offered.
  const replied = thing?.values?.find((v) => v.id === "replied")?.value === "yes";
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState("");
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const say = async (input: Record<string, unknown>, done: string) => {
    if (!can || busy) return;
    setBusy(true);
    try {
      const r = await askFor({ id: askId(), space: spaceOf(step), can, on: step, input });
      if (r.was === "done") {
        setSaid(done);
        setPaying(false);
      } else setSaid("says" in r ? r.says : "That changed. Press it again.");
    } catch (e) {
      setSaid((e as Error).message);
    }
    setBusy(false);
  };
  const n = Number(amount.replace(/[$,\s]/g, ""));
  return (
    <div className="flex flex-wrap items-center gap-2">
      {paying ? (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (n > 0) void say({ what: "paid", amount: n }, `Noted: $${n} paid.`);
          }}
        >
          <Input autoFocus inputMode="decimal" aria-label="How much they paid, in dollars" placeholder="$" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-8 w-24 tabular-nums pointer-coarse:h-11" />
          <Button type="submit" size="sm" aria-disabled={!(n > 0) || busy} className="pointer-coarse:min-h-11">Save</Button>
          <Button size="sm" variant="ghost" className="pointer-coarse:min-h-11" onClick={() => setPaying(false)}>Cancel</Button>
        </form>
      ) : (
        <>
          {!replied && <Button size="sm" variant="secondary" aria-disabled={!can || busy} className="pointer-coarse:min-h-11" onClick={() => void say({ what: "replied" }, "Noted: they replied.")}>They replied</Button>}
          <Button size="sm" variant="secondary" aria-disabled={!can || busy} className="pointer-coarse:min-h-11" onClick={() => setPaying(true)}>They paid</Button>
        </>
      )}
      <p role="status" className="text-xs text-muted-foreground empty:hidden">{said}</p>
    </div>
  );
}
