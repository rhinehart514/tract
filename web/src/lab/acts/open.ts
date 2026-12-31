// Asking for any act from anywhere: the input, a thing, a business, a step or Activity. One form, drawn
// from the act's own declaration (ActForm), so a pack's act needs no screen of its own.

import { partsOfAddress } from "@protocol/client.ts";
import type { Address, Can } from "@protocol/types.ts";
import { dayWords } from "@protocol/words.ts";
import { sayMine } from "@/lib/protocol";
import { hashOf } from "@/now/where";
import { getHere, note } from "../shell/ctx";
import { receiptWords } from "../shell/data";

export interface ActAsk {
  // The thing it's asked on; "~" for what's about every business.
  on: Address;
  can: Can;
  // What was typed before the form opened: it goes where words go.
  words?: string | undefined;
  why?: string | undefined;
}
export const ACT = "lab:act";
// Days picked on a line go along as the reason.
export const lookingAt = (): string | undefined => {
  const d = getHere().days;
  return d ? `Looking at ${dayWords(d.from)} to ${dayWords(d.to)}.` : undefined;
};
export const openAct = (a: ActAsk): void => void window.dispatchEvent(new CustomEvent(ACT, { detail: { why: lookingAt(), ...a } }));

// An agent's own steps in a run, and what the input already is.
const NOT_YOURS = new Set(["direct", "take-work", "step", "hand-in"]);
export const offered = (can: Can[] | undefined): Can[] => (can ?? []).filter((c) => !NOT_YOURS.has(c.act));

// Every act is read before it's sent: what it does and how to take it back are in the form. Stopping an
// agent is the one press, since its plan is the sentence under the button.
export const act = (on: Address, c: Can): void => {
  const { space, kind } = partsOfAddress(on);
  // A drawing is made on its own screen.
  if (c.act === "draw" && !kind && space !== "~") return window.location.assign(hashOf(`${space}/flow/new`));
  if (c.act !== "stop") return openAct({ on, can: c });
  void sayMine({ space: space || "~", act: c.act, on, input: {} }).then(
    (r) => {
      const out = receiptWords(r);
      note(out.says, out.bad);
    },
    (e: Error) => note(e.message, true),
  );
};
