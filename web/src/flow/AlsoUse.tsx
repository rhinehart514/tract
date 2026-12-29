// The same drawing in other products: drawn in each, with nothing turned on there. No agent and no yes,
// because a drawing does nothing.

import { useState } from "react";
import { addressOf, partsOfAddress } from "@protocol/client.ts";
import type { Address } from "@protocol/types.ts";
import { Button } from "@/components/ui/button";
import { askFor, askId, client, placeQuery, useOnce } from "@/lib/protocol";
import { hashOf } from "@/now/where";
import { freeName } from "./NewFlow";
import { textOf } from "./held";

interface Put {
  name: string;
  at: Address | null;
  says: string;
}

const putIn = async (space: string, product: string, flow: { id: string; name: string }, text: string): Promise<Put> => {
  const c = await client();
  const at = addressOf(space);
  const there = (await c.look({ at, kind: "flow", limit: 200 })).groups.find((g) => g.kind === "flow")?.things ?? [];
  const same = there.find((t) => textOf(t) === text);
  if (same) return { name: product, at: same.at, says: same.can?.some((x) => x.act === "turn-off") ? "already has it, and it's on." : "already has it. Turn it on there when you're ready." };
  const can = (await c.look({ at, limit: 1 })).thing?.can?.find((x) => x.act === "draw");
  if (!can) return { name: product, at: null, says: "can't be drawn in." };
  const taken = there.map((t) => partsOfAddress(t.at).id);
  // Another flow of the same name stays as it is: this one goes beside it.
  const made = taken.includes(flow.id) ? freeName(flow.name, taken) : flow;
  const say = (offered: typeof can) => askFor({ id: askId(), space, can: offered, on: at, input: { ...made, text } });
  let r = await say(can);
  if (r.was === "changed") r = await say(r.can);
  if (r.was !== "done") return { name: product, at: null, says: r.was === "refused" || r.was === "stale" ? r.says : "didn't take it." };
  return { name: product, at: addressOf(space, "flow", made.id), says: "has it now. It needs turning on." };
};

export function AlsoUse({ flow, drawn }: { flow: { at: Address; name: string }; drawn: () => Promise<{ text: string; error: string | null }> }) {
  const { space, id } = partsOfAddress(flow.at);
  const all = useOnce(placeQuery("")).seen;
  const others = all?.groups.find((g) => g.kind === "product")?.things.filter((t) => t.at !== addressOf(space));
  const [picked, setPicked] = useState<Address[]>([]);
  const [busy, setBusy] = useState(false);
  const [put, setPut] = useState<Put[]>([]);
  const go = async () => {
    if (busy || !picked.length) return;
    setBusy(true);
    setPut([]);
    const { text, error } = await drawn();
    if (error) {
      setPut([{ name: flow.name, at: null, says: error }]);
      return setBusy(false);
    }
    const done: Put[] = [];
    // One at a time: a browser gives one server only six requests at once.
    for (const at of picked) {
      const product = others?.find((t) => t.at === at)?.name ?? at;
      done.push(await putIn(partsOfAddress(at).space, product, { id, name: flow.name }, text).catch((e: Error) => ({ name: product, at: null, says: e.message })));
      setPut([...done]);
    }
    setPicked([]);
    setBusy(false);
  };
  if (!others) return <p className="text-sm text-muted-foreground">Reading your products.</p>;
  if (!others.length) return <p className="text-sm text-muted-foreground">There's no other product here yet.</p>;
  return (
    <>
      <p className="text-sm text-muted-foreground">The same drawing is put in each one you pick. Nothing is turned on.</p>
      <ul className="space-y-1">
        {others.map((t) => (
          <li key={t.at}>
            <label className="flex min-h-9 items-center gap-2.5 rounded-item px-1 text-sm hover:bg-muted pointer-coarse:min-h-11">
              <input type="checkbox" className="size-4 accent-(--selection)" checked={picked.includes(t.at)} onChange={(e) => setPicked(e.target.checked ? [...picked, t.at] : picked.filter((x) => x !== t.at))} />
              {t.name}
            </label>
          </li>
        ))}
      </ul>
      <Button className="pointer-coarse:min-h-11" aria-disabled={busy || !picked.length} onClick={() => void go()}>
        {busy ? "Putting it there" : "Use it there too"}
      </Button>
      <div role="status">
      <ul className="space-y-2 text-sm">
        {put.map((p) => (
          <li key={p.name}>
            <span className="font-medium">{p.name}</span> {p.says}{" "}
            {p.at && (
              <a className="underline underline-offset-4" href={hashOf(p.at)}>
                Open it
              </a>
            )}
          </li>
        ))}
      </ul>
      </div>
    </>
  );
}
