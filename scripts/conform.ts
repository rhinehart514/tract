// `node scripts/conform.ts <url> --key <key>`: does a server keep to src/protocol/README.md?
// Prints what held, what didn't and why, and what couldn't be checked. Exits 1 when something didn't.

import { parseArgs } from "node:util";
import { partsOfAddress } from "../src/protocol/client.ts";
import { conform, WRITES, type ConformOptions } from "../src/protocol/conform.ts";
import { makeKey } from "../src/protocol/sign.ts";
import type { Seen } from "../src/protocol/types.ts";

const USAGE = `node scripts/conform.ts <url> --key <key>

  <url>            where look and say are: http://127.0.0.1:4317/tract/v0
  --key            a key that can read and speak: \`cofork key add "Conformance"\`
  --other          a second one, somebody else's
  --outsider       one that isn't for the product
  --space          the id of the product to use; the first one the key can see when it's left out
  --launch-key     what the server wants before it gives out a person's key (Cofork makes one each
                   time it starts). Without it, a server may still give one, and most won't

${WRITES}
`;
const stop = (says: string): never => {
  console.error(says);
  process.exit(2);
};
const { values: v, positionals } = (() => {
  const s = { type: "string" } as const;
  try {
    return parseArgs({ allowPositionals: true, options: { key: s, other: s, outsider: s, space: s, "launch-key": s } });
  } catch (e) {
    return stop(`${(e as Error).message}\n\n${USAGE}`);
  }
})();
const url = positionals[0]?.replace(/\/$/, "") ?? stop(USAGE);
const token = v.key ?? stop(USAGE);
if (!URL.canParse(url)) stop(`${url} isn't an address like http://127.0.0.1:4317/tract/v0`);

// The person's key is made here and gone when this ends; the server only gets the public half.
const person = async (): Promise<ConformOptions["person"]> => {
  try {
    const { key, public: half } = await makeKey();
    const r = await fetch(new URL("/api/key", url), { method: "POST", headers: { "content-type": "application/json", ...(v["launch-key"] ? { "x-tract-key": v["launch-key"] } : {}) }, body: JSON.stringify({ public: half, name: "Conformance check" }) });
    const got = r.ok ? ((await r.json()) as { token?: unknown }).token : null;
    return typeof got === "string" ? { token: got, key: key.privateKey } : undefined;
  } catch {
    return undefined;
  }
};
const firstSpace = async (): Promise<string> => {
  const r = await fetch(`${url}/look`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: "{}" }).catch((e: Error) => stop(`Nothing answers at ${url}: ${e.message}`));
  if (!r.ok) stop(`${url} answered ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const seen = (await r.json()) as Partial<Seen>;
  const first = seen.groups?.find((g) => g.kind === "product")?.things[0]?.at;
  return first === undefined ? stop("This key can't see a product. Name one with --space.") : partsOfAddress(first).space;
};

const space = v.space ?? (await firstSpace());
// Said before anything is written, and asking for a person's key is the first thing that is.
console.log(`Checking ${url} in ${space}.\n\n${WRITES}\nIt asks the server for that person's key itself, under the name “Conformance check”.\n`);
const who = await person();
if (!who) console.log("The server didn't give out a person's key, so nothing here can say yes, and what follows a yes isn't checked. Pass --launch-key to check it.\n");
const start = Date.now();
const results = await conform({ url, token, space, ...(v.other ? { otherToken: v.other } : {}), ...(v.outsider ? { outsiderToken: v.outsider } : {}), ...(who ? { person: who } : {}) });
for (const r of results) {
  console.log(`${r.ok === null ? "not checked" : r.ok ? "pass" : "FAIL"}  ${r.id}: ${r.rule}`);
  if (r.ok !== true) console.log(`      ${r.says}\n      ${r.why}`);
}
const count = (ok: boolean | null) => results.filter((r) => r.ok === ok).length;
console.log(`\n${count(true)} passed, ${count(false)} failed, ${count(null)} couldn't be checked, in ${((Date.now() - start) / 1000).toFixed(1)} seconds.`);
if (who) console.log("The key it was given, “Conformance check”, is no use to anyone now. End it with the rest: in Cofork, `cofork key`, then `cofork key end <number>`.");
process.exitCode = count(false) ? 1 : 0;
