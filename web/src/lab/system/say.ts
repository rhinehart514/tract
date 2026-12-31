// What the instrument says back: each correction, guess and aim is one want over the protocol, and the
// picture follows from the next look. Nothing here starts an agent or spends anything.

import { newId } from "@protocol/client.ts";
import { toast } from "@/components/ui/toast";
import { client, seeAgain } from "@/lib/protocol";

export const say = async (space: string, act: string, input: Record<string, unknown>, on?: string): Promise<string | null> => {
  try {
    const [r] = await (await client()).say({ id: newId(), space, is: "want", act, input, ...(on ? { on } : {}) });
    if (!r) return fail("Tract gave no receipt.");
    if (r.was === "refused") return fail(r.says);
    if (r.was === "waiting") return fail("That needs your yes first: it's under what waits on you.");
    if (r.was === "stale") return fail(r.says);
    seeAgain();
    return r.was === "done" ? r.says : "Said.";
  } catch (e) {
    return fail((e as Error).message);
  }
};
const fail = (says: string): null => {
  toast.show(says);
  return null;
};
