// A person's yes to every payment an agent told of, as they'd give it in the app.

import type { Gtm } from "../src/app.ts";
import { createEnv } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";
import type { Receipt } from "../src/protocol/types.ts";

export const believe = async (gtm: Gtm, product: string): Promise<Receipt[]> => {
  const k = await makeKey();
  const you = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
  const env = createEnv(gtm);
  const out: Receipt[] = [];
  for (const t of (await env.look({ at: product, kind: "waiting" }, you)).groups[0]?.things ?? []) {
    if (t.asks?.act !== "result" || !t.waits) continue;
    const a = { to: t.at, yes: true, digest: t.waits.digest };
    out.push(...(await env.say([{ id: newId(), space: product, is: "answer", ...a, signed: await signAnswer(k.key.privateKey, a) }], you)));
  }
  return out;
};
