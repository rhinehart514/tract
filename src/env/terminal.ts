// The protocol from a terminal: tract look, say, answer and key. It prints what the generic teller
// says (src/protocol/words.ts), or the answer itself with --json.

import type { Gtm } from "../app.ts";
import { makeKey, signAnswer } from "../protocol/sign.ts";
import type { Look, Receipt, Speaks } from "../protocol/types.ts";
import { tell } from "../protocol/words.ts";
import { createEnv } from "./index.ts";
import { partsOfAddress } from "../protocol/client.ts";
import type { Speaker } from "./said.ts";

export interface TerminalPorts {
  out(s: string): void;
  stdin(): Promise<string>;
  // The agent harness this runs in, or null for a person's own terminal.
  harness: string | null;
  // The product whose repo this is.
  here: string | null;
}
const receipt = (r: Receipt): string => (r.was === "waiting" ? `Waiting for a yes: ${r.at}\n\n${r.plan.shows}\n\nSay yes with: tract answer ${r.at} yes` : r.was === "done" ? r.says : r.was === "kept" ? `Kept: ${r.at}` : r.was === "had" ? `Already here: ${r.at}` : r.was === "stale" ? `${r.says}\n${r.now.name}. ${r.now.says}` : r.says);

export const terminal = async (gtm: Gtm, cmd: "look" | "say" | "answer" | "key", args: string[], o: TerminalPorts): Promise<number> => {
  const valued = new Set(["--kind", "--text", "--limit", "--after", "--order", "--spaces"]);
  const flag = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
  const words = args.filter((a, i) => !a.startsWith("--") && !valued.has(args[i - 1] ?? ""));
  // A command ends when it has answered, so an agent isn't started from here: the app or the next agent does.
  const env = createEnv(gtm);
  const who = o.harness ? { name: o.harness, is: "agent" as const } : { name: "You", is: "person" as const };
  // An agent in a repo works on that product; a person's own terminal is the person's.
  const own = o.harness && o.here ? [o.here] : null;
  const from: Speaker = { key: `terminal:${who.name}`, who, publicKey: "", reads: null, speaks: own, people: o.harness ? (own ?? []) : null };
  const json = args.includes("--json");
  const show = (rs: Receipt[]) => {
    o.out(json ? JSON.stringify(rs, null, 2) : rs.map(receipt).join("\n"));
    return rs.some((r) => r.was === "refused" || r.was === "stale") ? 1 : 0;
  };
  switch (cmd) {
    case "look": {
      const [kind, text, limit, after, order] = [flag("--kind"), flag("--text"), flag("--limit"), flag("--after"), flag("--order")];
      const q: Look = { at: words[0] ?? (args.includes("--all") ? "" : (o.here ?? "")), ...(kind ? { kind } : {}), ...(text ? { text } : {}), ...(limit ? { limit: Number(limit) } : {}), ...(after ? { after } : {}), ...(order ? { order: { by: order.replace(/^-/, ""), up: !order.startsWith("-") } } : {}) };
      const s = await env.look(q, from);
      o.out(json ? JSON.stringify(s, null, 2) : tell(s, { addresses: args.includes("--addresses") || o.harness !== null }));
      return 0;
    }
    case "say": {
      const raw = words[0] && words[0] !== "-" ? words[0] : await o.stdin();
      let given: unknown;
      try {
        given = JSON.parse(raw);
      } catch {
        o.out('Give it statements as JSON, here or on stdin: tract say \'{"id":"post-1","space":"acme","is":"did","says":"Posted on Reddit","day":"2026-12-27"}\'');
        return 1;
      }
      return show(await env.say(Array.isArray(given) ? given : [given], from));
    }
    // Person-only (src/core/guardrails.ts): the key is made for this one answer and ended with it.
    case "answer": {
      const [at, word] = words;
      if (!at || (word !== "yes" && word !== "no")) {
        o.out("Say what, and yes or no: tract answer acme/said/12 yes");
        return 1;
      }
      const { thing } = await env.look({ at }, from);
      if (!thing?.waits) {
        o.out("Nothing there is waiting for an answer.");
        return 1;
      }
      const made = await makeKey();
      const { token, id } = await gtm.statements.addKey({ name: "You", is: "person", publicKey: made.public });
      try {
        const me = await gtm.statements.speaker(token);
        const a = { to: thing.at, yes: word === "yes", digest: thing.waits.digest };
        if (!json) o.out(`${thing.waits.plan.shows}\n`);
        return show(me ? await env.say([{ id: `terminal-${id}`, space: partsOfAddress(thing.at).space, is: "answer", ...a, signed: await signAnswer(made.key.privateKey, a) }], me) : []);
      } finally {
        await gtm.statements.endKey(id);
      }
    }
    case "key": {
      if (words[0] === "add" && words[1]) {
        const is: Speaks = args.includes("--source") ? "source" : "agent";
        const spaces = flag("--spaces")?.split(",") ?? null;
        const { token } = await gtm.statements.addKey({ name: words.slice(1).join(" "), is, spaces });
        o.out(`${token}\n\nThis is shown once. It lets ${words.slice(1).join(" ")} read and add to ${spaces ? spaces.join(", ") : "every product"}. It can't say yes to anything.\nEnd it with: tract key`);
        return 0;
      }
      if (words[0] === "end" && Number(words[1])) {
        await gtm.statements.endKey(Number(words[1]));
        o.out("Ended.");
        return 0;
      }
      const ks = (await gtm.statements.keys()).filter((k) => !k.endedAt);
      o.out(ks.length ? ks.map((k) => `${k.id}  ${k.name}, ${k.is}, ${k.spaces?.join(", ") ?? "every product"}, since ${k.madeAt.slice(0, 10)}`).join("\n") + "\n\nEnd one: tract key end <number>" : "No keys. Make one: tract key add <name> [--spaces acme] [--source]");
      return 0;
    }
  }
};
