// One Cofork process running flow passes on a shared store (tests/flowmonth.test.ts): `node flowworker.ts <folder> <now> <passes>`.

import { createGtm } from "../src/app.ts";
import { flowsOnce } from "../src/env/engine.ts";
import { createEnv } from "../src/env/index.ts";
import { connectStore } from "../src/shared/storehost.ts";

const [dir = "", now = "", passes = "1"] = process.argv.slice(2);
const gtm = await createGtm(await connectStore(dir), () => Promise.resolve([]));
const env = createEnv(gtm);
process.stdout.write("ready\n");
for (let i = 0; i < Number(passes); i++)
  for (const t of await flowsOnce(gtm, env, null, Number(now))) process.stdout.write(`${t.did} ${t.says}\n`);
await gtm.close();
