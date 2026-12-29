// The protocol from a terminal: cofork look, say, answer and key. It prints what the generic teller
// says (src/protocol/words.ts), one plain line after another, so a pipe and a screen reader get the
// same thing a person sees; --json prints the answer itself.

import { createInterface } from "node:readline/promises";
import type { Gtm } from "../app.ts";
import { addDays, localDay, realDay } from "../core/dates.ts";
import { actInWords } from "../protocol/aloud.ts";
import { addressOf, newId, partsOfAddress } from "../protocol/client.ts";
import { makeKey, signAnswer } from "../protocol/sign.ts";
import { STATEMENTS, type Look, type Receipt, type Seen, type Speaks, type Thing, type Tone } from "../protocol/types.ts";
import { dayWords, planWords, tell, thingWords } from "../protocol/words.ts";
import { GtmError } from "../shared/errors.ts";
import { createEnv, LookIn } from "./index.ts";
import type { Speaker } from "./said.ts";

export interface TerminalPorts {
  out(s: string): void;
  // What went wrong, kept out of what a script reads. Left out: stderr.
  err?(s: string): void;
  stdin(): Promise<string>;
  // The agent harness this runs in, or null for a person's own terminal.
  harness: string | null;
  // The product whose repo this is.
  here: string | null;
  // Left out, these are this process's own: whether a person is typing, whether to use colour, a line
  // they type, and when to stop following.
  typing?: boolean;
  color?: boolean;
  ask?: (question: string) => Promise<string>;
  signal?: AbortSignal;
}
type Verb = "look" | "say" | "answer" | "key" | "signal";

// Wrong the way a person can put right: what's wrong, and one that works.
class Wrong extends Error {
  constructor(says: string, example?: string) {
    super(example ? `${says}\nLike this: ${example}` : says);
  }
}
const EXAMPLES: Record<string, string> = {
  look: "cofork look --kind change --where state=worked",
  did: 'cofork say did "Posted on the forum" --day 2026-12-20 --about /prices',
  think: 'cofork say think "The price is hard to find" --about /prices',
  saw: 'cofork say saw "Too dear for a kit" --url https://forum.example/t/12 --from "The forum"',
  want: 'cofork say want work "Find why search fell"',
  unsay: "cofork say unsay acme/said/12",
  signal: 'cofork signal "Cancelled the Pro plan" --sort cancelled --from Stripe',
  json: `cofork say '{"id":"post-1","space":"acme","is":"did","says":"Posted on the forum","day":"2026-12-20"}'`,
  answer: "cofork answer acme/said/12",
};
const SAY_HOW = `Say what you did, think, saw or want:\n${["did", "think", "saw", "want", "unsay", "json"].map((k) => `  ${EXAMPLES[k] ?? ""}`).join("\n")}\nIn a product's repo it's about that product; elsewhere add --product acme.`;

// Flags by command: true when something follows one.
const FLAGS: Record<Verb, Record<string, boolean>> = {
  look: { all: false, watch: false, brief: false, json: false, addresses: false, kind: true, text: true, where: true, order: true, limit: true, after: true },
  say: { json: false, day: true, about: true, product: true, url: true, from: true, for: true, on: true, why: true, input: true, id: true, sort: true, who: true, ref: true, key: true, fact: true },
  signal: { json: false, sort: true, from: true, day: true, about: true, product: true, url: true, who: true, ref: true, key: true, fact: true, id: true },
  answer: { json: false },
  key: { source: false, spaces: true },
};
interface Given {
  words: string[];
  has: (flag: string) => boolean;
  one: (flag: string) => string | undefined;
  every: (flag: string) => string[];
}
const parse = (cmd: Verb, args: string[]): Given => {
  const known = FLAGS[cmd];
  const words: string[] = [];
  const got = new Map<string, string[]>();
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? "";
    if (!a.startsWith("--")) {
      words.push(a);
      continue;
    }
    const [name = "", inline] = a.slice(2).split(/=(.*)/s);
    const takes = known[name];
    if (takes === undefined) throw new Wrong(`cofork ${cmd} has no --${name}. It has ${Object.keys(known).map((k) => `--${k}`).join(", ")}.`, EXAMPLES[cmd]);
    let value = "";
    if (takes) {
      const next = inline ?? args[++i];
      if (next === undefined || (inline === undefined && next.startsWith("--"))) throw new Wrong(`--${name} needs something after it.`, EXAMPLES[cmd === "say" ? (words[0] ?? "did") : cmd]);
      value = next;
    }
    got.set(name, [...(got.get(name) ?? []), value]);
  }
  return { words, has: (f) => got.has(f), one: (f) => got.get(f)?.at(-1), every: (f) => got.get(f) ?? [] };
};

// state=worked, "views before>100", clicks<5
const whereOf = (s: string): NonNullable<Look["where"]>[number] => {
  const [, field = "", op, value = ""] = /^([^=<>]+)([=<>])(.+)$/.exec(s.trim()) ?? [];
  if (!op || (op !== "=" && !Number.isFinite(Number(value)))) throw new Wrong(`--where takes name, day, state or a number's id, then =, > or <. It got "${s}".`, "cofork look --kind page --where 'views before>100'");
  return op === "=" ? { field: field.trim(), is: value.trim() } : { field: field.trim(), [op === ">" ? "over" : "under"]: Number(value) };
};
const dayGiven = (s: string): string => {
  const d = s === "today" ? localDay() : s === "yesterday" ? addDays(localDay(), -1) : s;
  if (!realDay(d)) throw new Wrong(`--day is a day like 2026-12-20, or today, or yesterday. It got "${s}".`, EXAMPLES.did);
  return d;
};

// Colour goes with a word that already says it, and only where a person is looking.
const TONE: Record<Tone, string> = { good: "32", bad: "31", wait: "33", quiet: "2" };
const painted = (text: string, s: Seen): string => {
  const things = [...(s.thing ? [s.thing] : []), ...s.groups.flatMap((g) => g.things)];
  const headings = new Set(s.groups.map((g) => g.label));
  return text
    .split("\n")
    .map((l) => {
      if (headings.has(l.replace(/ \(\d[^)]*\)$|: nothing\.$/, ""))) return `\u001b[1m${l}\u001b[22m`;
      const t = things.find((x) => x.state && l.trimStart().startsWith(x.name));
      const from = t?.state ? l.indexOf(t.state.label, l.indexOf(t.name) + t.name.length) : -1;
      if (!t?.state || from < 0) return l;
      const to = from + t.state.label.length;
      return `${l.slice(0, from)}\u001b[${TONE[t.state.tone]}m${l.slice(from, to)}\u001b[0m${l.slice(to)}`;
    })
    .join("\n");
};

// ---- what changed between two answers, a line each

const flat = (s: string) => s.replace(/\s+/g, " ").trim();
interface Told {
  t: Thing;
  label: string;
}
const toldOf = (s: Seen): Map<string, Told> => {
  const all = new Map<string, Told>(s.thing ? [[s.thing.at, { t: s.thing, label: "" }]] : []);
  for (const g of s.groups) for (const t of g.things) if (!all.has(t.at)) all.set(t.at, { t, label: g.label });
  return all;
};
export const changesBetween = (was: Seen, is: Seen, addresses = false): string[] => {
  const [before, now] = [toldOf(was), toldOf(is)];
  const out: string[] = [];
  const line = (t: Thing) => flat(thingWords(t, { length: "line", addresses })[0] ?? t.name);
  for (const [at, { t, label }] of now) {
    const old = before.get(at)?.t;
    if (!old) out.push(`New, ${label}: ${line(t)}`);
    else if (old.version !== t.version) {
      if (line(old) !== line(t)) out.push(`Changed: ${line(t)}`);
      else {
        // The same in short: whatever is new in the whole of it.
        const had = new Set(thingWords(old, { length: "full" }));
        const [first, ...more] = thingWords(t, { length: "full" }).filter((l) => !had.has(l));
        if (first) out.push(`Changed, ${t.name}: ${flat(first)}${more.length ? ` And ${more.length} more.` : ""}`);
      }
    }
  }
  // One past the end of a list that's cut short may still be there.
  const cut = new Set(is.groups.filter((g) => g.more !== null).map((g) => g.label));
  for (const [at, { t, label }] of before) if (!now.has(at) && !cut.has(label)) out.push(`Gone from ${label}: ${flat(t.name)}`);
  return out;
};

const receipt = (r: Receipt): string => {
  switch (r.was) {
    case "waiting":
      return `Waiting for a yes: ${r.at}\n\n${planWords(r.plan)}\n\nAnswer it with: cofork answer ${r.at}`;
    case "done":
      return r.says;
    case "kept":
      return `Kept: ${r.at}`;
    case "had":
      return `Already here: ${r.at}`;
    case "stale":
      return `${r.says}\n${thingWords(r.now, { length: "line" }).join("\n")}`;
    case "refused":
      return r.says;
  }
};

export const terminal = async (gtm: Gtm, cmd: Verb, args: string[], o: TerminalPorts): Promise<number> => {
  // A command ends when it has answered, so an agent isn't started from here: the app or the next agent does.
  const env = createEnv(gtm);
  const who = o.harness ? { name: o.harness, is: "agent" as const } : { name: "You", is: "person" as const };
  // An agent in a repo works on that product; a person's own terminal is the person's.
  const own = o.harness && o.here ? [o.here] : null;
  const from: Speaker = { key: `terminal:${who.name}`, who, publicKey: "", reads: null, speaks: own, people: o.harness ? (own ?? []) : null };
  const typing = o.typing ?? process.stdin.isTTY;
  const color = o.color ?? (process.stdout.isTTY && !process.env.NO_COLOR && process.env.TERM !== "dumb");
  const ask =
    o.ask ??
    (async (question: string) => {
      const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: false });
      try {
        return await rl.question(question);
      } finally {
        rl.close();
      }
    });
  const pageAt = (at: string, space: string | null): string => {
    if (!at.startsWith("/")) return at;
    if (!space) throw new Wrong(`Which product is ${at} in? Say it with its product.`, `cofork look ${addressOf("acme", "page", at)}`);
    return addressOf(space, "page", at);
  };

  const look = async (g: Given): Promise<number> => {
    const [kind, text, after, order, limit] = ["kind", "text", "after", "order", "limit"].map(g.one);
    const watching = g.has("watch");
    const where = g.every("where").map(whereOf);
    if (g.words.length > 1) throw new Wrong(`One place at a time: it got ${g.words.join(" and ")}. To find words, use --text.`, 'cofork look acme --text "price"');
    const asked: Look = {
      at: g.words[0] === undefined ? (g.has("all") ? "" : (o.here ?? "")) : pageAt(g.words[0], o.here),
      ...(kind ? { kind } : {}),
      ...(text ? { text } : {}),
      ...(where.length ? { where } : {}),
      ...(order ? { order: { by: order.replace(/^-/, ""), up: !order.startsWith("-") } } : {}),
      // Following only a few of each would call one that slipped down the list gone.
      ...(limit ? { limit: Number(limit) } : watching ? { limit: 200 } : {}),
      ...(after ? { after } : {}),
      ...(g.has("brief") ? { brief: true } : {}),
    };
    if (limit !== undefined && !(Number.isInteger(Number(limit)) && Number(limit) > 0 && Number(limit) <= 200)) throw new Wrong(`--limit is a whole number, 200 at most. It got "${limit}".`, "cofork look --kind change --limit 20");
    const fits = LookIn.safeParse(asked);
    if (!fits.success) throw new Wrong(fits.error.issues.map((i) => `--${i.path.join(".")}: ${i.message}`).join("\n"), EXAMPLES.look);
    const q: Look = fits.data;
    const addresses = g.has("addresses") || o.harness !== null;
    const json = g.has("json");
    const s = await env.look(q, from);
    if (watching) return follow(q, s, { addresses, json });
    if (json) {
      o.out(JSON.stringify(s, null, 2));
      return 0;
    }
    // Asked for what's in it, the place itself is only a line above that.
    const inside = Boolean(kind ?? text ?? after) || where.length > 0;
    const words = tell(s, { ...(g.has("brief") ? { length: "line" as const } : {}), ...(inside ? { head: "line" as const } : {}), addresses });
    o.out(color ? painted(words, s) : words);
    // An address is what an answer takes, and a person isn't shown them otherwise.
    const waits = addresses ? undefined : s.groups.flatMap((x) => x.things).find((t) => t.waits);
    if (waits) o.out(`\nTo hear all of “${flat(waits.name)}” and answer it: cofork answer ${waits.at}\nFor every address: --addresses`);
    const state = where.find((w) => w.field === "state");
    if (state && s.groups.every((x) => x.total === 0)) {
      const states = new Map((await env.look({ ...q, where: undefined, after: undefined, limit: 200 }, from)).groups.flatMap((x) => x.things).flatMap((t) => (t.state ? [[t.state.id, t.state.label] as const] : [])));
      if (states.size) o.out(`\nNothing has the state ${String(state.is ?? state.over ?? state.under)}. The ones there are: ${[...states].map(([id, label]) => `${id} (${label})`).join(", ")}.`);
    }
    return 0;
  };
  // Prints and moves on: no line is ever taken back or drawn over.
  const follow = async (q: Look, first: Seen, f: { addresses: boolean; json: boolean }): Promise<number> => {
    const now = () => new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    const json = (s: Seen) => o.out(JSON.stringify(s));
    if (f.json) json(first);
    else o.out(`${first.thing ? thingWords(first.thing, { length: "line", addresses: f.addresses }).join(" ") : ""}\nFollowing it. What changes shows here, a line each. Press Control C to stop.`);
    // Whatever was reading this has gone (cofork look --watch | head -3): nothing is left to say, or to say it to.
    const gone = (e: NodeJS.ErrnoException) => {
      if (e.code === "EPIPE") process.exit(0);
      throw e;
    };
    process.stdout.on("error", gone);
    let was = first;
    let slow = 500;
    let down = false;
    try {
      while (!o.signal?.aborted) {
        try {
          const s = await env.look({ ...q, unless: was.version, wait: 25 }, from, o.signal);
          if (down && !f.json) o.out(`${now()}  Reading again.`);
          down = false;
          slow = 500;
          if (!s.thing) continue;
          if (f.json) json(s);
          else for (const l of changesBetween(was, s, f.addresses)) o.out(`${now()}  ${l}`);
          was = s;
        } catch (e) {
          // Its product may have gone for good; anything else is tried again, and said once.
          if (e instanceof GtmError && e.status === 404) throw e;
          if (!down && !f.json) o.out(`${now()}  Can't read it now, so what's above may be old. Trying again. ${(e as Error).message}`);
          down = true;
          await new Promise((r) => setTimeout(r, slow));
          slow = Math.min(slow * 2, 15_000);
        }
      }
    } finally {
      process.stdout.off("error", gone);
    }
    return 0;
  };

  // plan=pro, rooms=14, trial=true
const factGiven = (s: string): [string, string | number | boolean] => {
  const [, name = "", value = ""] = /^([^=]+)=(.*)$/s.exec(s) ?? [];
  if (!name.trim()) throw new Wrong(`--fact is a name, =, and what it is. It got "${s}".`, `${EXAMPLES.signal ?? ""} --fact plan=pro`);
  return [name.trim(), value === "true" || value === "false" ? value === "true" : value.trim() && Number.isFinite(Number(value)) ? Number(value) : value];
};

// A statement from words on the command line, for the ones people make by hand.
  const spoken = async (g: Given): Promise<Record<string, unknown>> => {
    const [is = "", ...rest] = g.words;
    const space = g.one("product") ?? o.here;
    if (!(STATEMENTS as readonly string[]).includes(is) || is === "answer") throw new Wrong(is === "answer" ? "An answer is its own command: it shows you all of what you'd be saying yes to first." : `Nothing is said with "${is}".\n${SAY_HOW}`, is === "answer" ? EXAMPLES.answer : undefined);
    const address = is === "unsay" ? rest[0] : undefined;
    const product = space ?? (address ? partsOfAddress(address).space : null);
    if (!product) throw new Wrong("Which product is it about? Add --product with its name.", `${EXAMPLES[is] ?? ""} --product acme`);
    const words = rest.join(" ").trim();
    const need = (what: string) => {
      if (!words) throw new Wrong(what, EXAMPLES[is]);
      return words;
    };
    const about = g.every("about").map((a) => pageAt(a, product));
    const base = { id: g.one("id") ?? newId(), space: product, is };
    switch (is) {
      case "did":
        return { ...base, says: need("Say what you did, in quotes."), day: dayGiven(g.one("day") ?? "today"), ...(about.length ? { about } : {}), ...(g.one("for") ? { for: g.one("for") } : {}) };
      case "think":
        return { ...base, says: need("Say what you think, in quotes."), about: about[0] ?? addressOf(product) };
      case "saw": {
        const sort = g.one("sort");
        if (sort !== undefined) {
          const facts = g.every("fact").map(factGiven);
          const [url, who, ref, key, day] = ["url", "who", "ref", "key", "day"].map(g.one);
          const event = { sort, says: need("Say what happened, in quotes."), ...(url ? { url } : {}), ...(who ? { who } : {}), ...(ref ? { ref } : {}), ...(key ? { key } : {}), ...(day ? { day: dayGiven(day) } : {}), ...(about[0] ? { about: about[0] } : {}), ...(facts.length ? { facts: Object.fromEntries(facts) } : {}) };
          return { ...base, from: g.one("from") ?? from.who.name, event };
        }
        const text = need("Give the words you saw, as they were written, in quotes. Numbers go in as JSON.");
        const url = g.one("url");
        if (!url) throw new Wrong("Say where the words are, with --url, so anyone can check them.", EXAMPLES.saw);
        return { ...base, from: g.one("from") ?? (URL.canParse(url) ? new URL(url).hostname : url), words: { text, url, ...(about[0] ? { about: about[0] } : {}) } };
      }
      case "want": {
        const [act, ...more] = rest;
        const on = g.one("on") ?? about[0];
        const can = (await env.look({ at: on ? pageAt(on, product) : addressOf(product) }, from)).thing?.can ?? [];
        const offered = can.map((c) => `  ${c.act}: ${c.label}. ${c.then}`).join("\n");
        if (!act) throw new Wrong(`Say what you want done. ${offered ? `What can be asked for there:\n${offered}` : "Nothing can be asked for there."}`, EXAMPLES.want);
        const text = more.join(" ").trim();
        const given = g.one("input");
        let input: unknown;
        if (given !== undefined) {
          try {
            input = JSON.parse(given);
          } catch {
            throw new Wrong("--input has to be JSON.", `cofork say want ${act} --input '{"title":"Put the price first"}'`);
          }
        } else if (text) {
          const c = can.find((x) => x.act === act);
          const field = c && actInWords([c])?.field;
          const takes = Object.keys(c?.input?.properties ?? {});
          if (c && !field) throw new Wrong(takes.length ? `${act} takes more than one line of words: ${takes.join(", ")}. Give it with --input.` : `${act} takes no words of its own. Say why with --why.`, takes.length ? `cofork say want ${act} --input '${JSON.stringify(Object.fromEntries(takes.map((k) => [k, "…"])))}'` : `cofork say want ${act} --on ${on ?? "acme/work/3"}`);
          if (!field) throw new Wrong(`${act} can't be asked for there. ${offered ? `What can:\n${offered}` : ""}`.trim(), EXAMPLES.want);
          input = { [field]: text };
        }
        return { ...base, act, ...(on ? { on: pageAt(on, product) } : {}), ...(input === undefined ? {} : { input }), ...(g.one("why") ? { why: g.one("why") } : {}) };
      }
      default:
        if (!address) throw new Wrong("Say which one to take back, by its address.", EXAMPLES.unsay);
        return { ...base, of: address };
    }
  };
  const say = async (g: Given): Promise<number> => {
    const [first] = g.words;
    let given: unknown;
    if (first === undefined || first === "-" || /^\s*[[{]/.test(first)) {
      if (first === undefined && typing) throw new Wrong(SAY_HOW);
      const raw = first && first !== "-" ? g.words.join(" ") : await o.stdin();
      try {
        given = JSON.parse(raw);
      } catch {
        throw new Wrong(raw.trim() ? "That isn't valid JSON." : "Nothing was given to say.", EXAMPLES.json);
      }
    } else given = await spoken(g);
    const said = Array.isArray(given) ? (given as unknown[]) : [given];
    const rs = await env.say(said, from);
    if (g.has("json")) o.out(JSON.stringify(rs, null, 2));
    else
      o.out(
        rs
          .map((r, i) => {
            const s = (said[i] ?? {}) as { is?: unknown; day?: unknown };
            // The day is worked out when it's left out, so it's said back.
            if (r.was === "kept" && s.is === "did" && typeof s.day === "string") return `${receipt(r)}, done on ${dayWords(s.day)}.`;
            return r.was === "refused" && r.code === "invalid" && typeof s.is === "string" && EXAMPLES[s.is] ? `${receipt(r)}\nLike this: ${EXAMPLES[s.is] ?? ""}` : receipt(r);
          })
          .join("\n"),
      );
    return rs.some((r) => r.was === "refused" || r.was === "stale") ? 1 : 0;
  };

  // Something that happened, filed without naming the statement: it's `say saw` with an event.
  const signal = async (g: Given): Promise<number> => {
    if (!g.one("sort")) throw new Wrong("Say what sort of thing happened, with --sort.", EXAMPLES.signal);
    return say({ ...g, words: ["saw", ...g.words] });
  };

  // Person-only (src/core/guardrails.ts): the key is made for this one answer and ended with it.
  const answer = async (g: Given): Promise<number> => {
    const [given, word] = g.words;
    if (o.harness) throw new Wrong(`Answering is the person's call, and this is running inside ${o.harness}. Ask them to run it in their own terminal.`);
    if (!given || g.words.length > 2) throw new Wrong("Say which one, by its address. What's waiting is in cofork look --kind waiting --addresses.", EXAMPLES.answer);
    if (word !== undefined && word !== "yes" && word !== "no") throw new Wrong(`An answer is yes or no. It got "${word}".`, `cofork answer ${given} yes`);
    const { thing } = await env.look({ at: pageAt(given, o.here) }, from);
    if (!thing?.waits) throw new Wrong(`Nothing there is waiting for a yes or no.${thing ? ` ${thingWords(thing, { length: "line" }).join(" ")}` : ""}`);
    if (word === undefined && !typing) throw new Wrong("There's nobody typing here to ask. Say yes or no with it.", `cofork answer ${given} yes`);
    const json = g.has("json");
    if (!json || word === undefined) o.out(`${thingWords(thing, { length: "short" }).join("\n")}\n`);
    let said = word;
    for (let tries = 0; said === undefined; tries++) {
      const typed = (await ask(tries ? "Type the whole word, yes or no, or press Enter to leave it: " : "Type yes or no, or press Enter to leave it: ")).trim().toLowerCase();
      if (typed === "yes" || typed === "no") said = typed;
      else if (!typed || tries > 1) {
        o.out("Left as it is. It's still waiting.");
        return 1;
      }
    }
    const made = await makeKey();
    const { token, id } = await gtm.statements.addKey({ name: "You", is: "person", publicKey: made.public });
    try {
      const me = await gtm.statements.speaker(token);
      // The digest is of what was just read, so a plan that changed since is refused, not agreed to.
      const a = { to: thing.at, yes: said === "yes", digest: thing.waits.digest };
      const rs = me ? await env.say([{ id: `terminal-${id}`, space: partsOfAddress(thing.at).space, is: "answer", ...a, signed: await signAnswer(made.key.privateKey, a) }], me) : [];
      o.out(json ? JSON.stringify(rs, null, 2) : rs.map(receipt).join("\n"));
      return rs.length && rs.every((r) => r.was === "done") ? 0 : 1;
    } finally {
      await gtm.statements.endKey(id);
    }
  };

  const key = async (g: Given): Promise<number> => {
    const [verb, ...rest] = g.words;
    if (verb === "add" && rest.length) {
      const name = rest.join(" ");
      const is: Speaks = g.has("source") ? "source" : "agent";
      const spaces = g.one("spaces")?.split(",").map((x) => x.trim()).filter(Boolean) ?? null;
      const { token } = await gtm.statements.addKey({ name, is, spaces });
      o.out(`${token}\n\nThis is shown once. It lets ${name} read and add to ${spaces ? spaces.join(", ") : "every product"}. It can't say yes to anything.\nEnd it with: cofork key`);
      return 0;
    }
    if (verb === "end" && Number(rest[0])) {
      await gtm.statements.endKey(Number(rest[0]));
      o.out("Ended.");
      return 0;
    }
    if (verb !== undefined) throw new Wrong(verb === "end" ? "Say which key to end, by its number." : "A key is added with a name, or ended by its number.", verb === "end" ? "cofork key end 3" : 'cofork key add "My client" --spaces acme');
    const ks = (await gtm.statements.keys()).filter((k) => !k.endedAt);
    o.out(ks.length ? ks.map((k) => `${k.id}  ${k.name}, ${k.is}, ${k.spaces?.join(", ") ?? "every product"}, since ${k.madeAt.slice(0, 10)}`).join("\n") + "\n\nEnd one: cofork key end <number>" : "No keys. Make one: cofork key add <name> [--spaces acme] [--source]");
    return 0;
  };

  try {
    return await { look, say, answer, key, signal }[cmd](parse(cmd, args));
  } catch (e) {
    if (!(e instanceof Wrong || e instanceof GtmError)) throw e;
    if (o.err) o.err(e.message);
    else process.stderr.write(`${e.message}\n`);
    return 1;
  }
};
