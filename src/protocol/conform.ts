// Does a server keep to README.md? Every rule there that can be seen from outside, tried on a live
// one: ours, or one somebody else wrote. No framework and no import but the protocol's own, so it
// runs wherever fetch and Web Crypto do. It makes no use of anything README.md and types.ts don't say.

import { addressOf, newId, partsOfAddress } from "./client.ts";
import { canonical, makeKey, signAnswer } from "./sign.ts";
import { PROTOCOL, REFUSALS, type Address, type Day, type Look, type Pack, type Receipt, type Seen, type Series, type Thing } from "./types.ts";

export interface ConformOptions {
  // Where the two verbs are: "http://127.0.0.1:4317/tract/v0".
  url: string;
  // A key that can read and speak in `space`, and can't answer.
  token: string;
  // A second one, somebody else's. Left out, the person's stands in for it.
  otherToken?: string;
  // A key that isn't for `space`.
  outsiderToken?: string;
  // A person's: its token, and the private key its answers are signed with.
  person?: { token: string; key: CryptoKey };
  // The product's id, as a statement's `space` has it: "my shop", where its address is "my%20shop".
  space: string;
  fetch?: typeof fetch;
}
export interface Checked {
  id: string;
  // What README.md asks for.
  rule: string;
  // What was tried.
  says: string;
  // Null: it couldn't be checked with what was given.
  ok: boolean | null;
  // Why not; "" when it held.
  why: string;
}

// Said before it starts, by anything that runs it on a server with real work in it.
export const WRITES = `This writes about 130 statements, each with an id that starts with “conform-”: thoughts, made-up numbers, things said to be done, and asks for one pack that does nothing.
With a person's key it also asks and signs answers as that person, and only answers what it asked for itself. It says yes to adding the pack, yes to the pack's own act once or more, yes to the pack again without its numbers judging, and yes to dropping the pack. It says no to that act a few times. While the pack is in, the made-up numbers filed with the first key can say whether a change worked.
At the end it takes back what it can: that stays on record and stops counting. What was answered stays as it is, and so does what was said to be done for it. If it's stopped part way, take the pack out yourself: its id starts with “conform-” too.`;

class Cant extends Error {}
const must: (ok: unknown, why: string) => asserts ok = (ok, why) => {
  if (!ok) throw new Error(why);
};
const cut = (v: unknown, n = 220): string => ((s) => (s.length > n ? `${s.slice(0, n)}…` : s))(typeof v === "string" ? v : (JSON.stringify(v) ?? "nothing"));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const daysAgo = (n: number): Day => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const words = (t: Thing): string[] => [t.name, t.says, ...(t.more ?? [])];
const TONES = ["good", "bad", "wait", "quiet"];

type Waiting = Extract<Receipt, { was: "waiting" }>;
// Loose on purpose: half of what this says is wrong.
type Loose = Record<string, unknown>;

export const conform = async (o: ConformOptions): Promise<Checked[]> => {
  const out: Checked[] = [];
  const run = newId().replace(/\W/g, "").slice(0, 8).toLowerCase();
  const { space, token } = o;
  // The same product as an address.
  const home = addressOf(space);
  const url = o.url.replace(/\/$/, "");
  const ask = o.fetch ?? fetch;
  const other = o.otherToken ?? o.person?.token;
  let n = 0;
  const id = () => `conform-${run}-${++n}`;
  const title = (what: string) => `Conformance check ${run}: ${what}`;
  // Everything looked at, for the rules every answer keeps.
  const seen: Seen[] = [];
  // What was said and still stands, by whose key, for taking back at the end.
  const standing = new Map<Address, { token: string; space: string }>();
  // Answered for good, or what an answered one rests on: these stay.
  const stay = new Set<Address>();
  let said = 0;

  const check = async (name: string, rule: string, says: string, f: () => Promise<void>): Promise<void> => {
    try {
      await f();
      out.push({ id: name, rule, says, ok: true, why: "" });
    } catch (e) {
      out.push({ id: name, rule, says, ok: e instanceof Cant ? null : false, why: e instanceof Error ? e.message : String(e) });
    }
  };

  // ---- asking

  const send = async (verb: string, body: unknown, key: string | null = token): Promise<{ status: number; body: unknown }> => {
    const r = await ask(`${url}/${verb}`, { method: "POST", headers: { "content-type": "application/json", ...(key === null ? {} : { authorization: `Bearer ${key}` }) }, body: typeof body === "string" ? body : JSON.stringify(body) });
    const text = await r.text();
    let v: unknown = text;
    try {
      v = JSON.parse(text);
    } catch {
      // Not JSON: whoever reads `v` says so.
    }
    must(r.status < 500, `${verb} broke with ${r.status}: ${cut(v)}`);
    return { status: r.status, body: v };
  };
  const look = async (q: Look = {}, key = token): Promise<Seen> => {
    const r = await send("look", q, key);
    must(r.status === 200, `look ${cut(q)} answered ${r.status}: ${cut(r.body)}`);
    const s = r.body as Seen;
    must(isObject(s) && Array.isArray(s.groups) && Array.isArray(s.path) && typeof s.version === "string", `look ${cut(q)} didn't answer a Seen: ${cut(s)}`);
    seen.push(s);
    return s;
  };
  const thing = async (at: Address, key = token): Promise<Thing> => {
    const t = (await look({ at }, key)).thing;
    must(t, `${at} has no thing.`);
    return t;
  };
  // A whole request that's wrong: the right number, and words for whoever reads it.
  const wrong = async (verb: string, body: unknown, status: number[], key: string | null = token): Promise<string> => {
    const r = await send(verb, body, key);
    must(status.includes(r.status), `${verb} ${cut(body, 90)} answered ${r.status}, not ${status.join(" or ")}: ${cut(r.body)}`);
    must(isObject(r.body) && typeof r.body.code === "string" && r.body.code, `${verb} ${cut(body, 90)}: the ${r.status} has no \`code\`: ${cut(r.body)}`);
    must(typeof r.body.says === "string" && r.body.says.trim().includes(" "), `${verb} ${cut(body, 90)}: the ${r.status} doesn't say anything a person could use: ${cut(r.body)}`);
    return r.body.says;
  };
  const sayText = async (text: string, key: string, spaces: string[]): Promise<Receipt[]> => {
    const r = await send("say", text, key);
    must(r.status === 200, `say answered ${r.status}: ${cut(r.body)}`);
    must(isObject(r.body) && Array.isArray(r.body.receipts), `say didn't answer receipts: ${cut(r.body)}`);
    const receipts = r.body.receipts as Receipt[];
    must(receipts.length === spaces.length, `${spaces.length} statements got ${receipts.length} receipts.`);
    for (const [i, x] of receipts.entries()) {
      if (x.was === "kept" || x.was === "waiting") {
        said++;
        standing.set(x.at, { token: key, space: spaces[i] ?? space });
      }
      if (x.was === "refused") must((REFUSALS as readonly string[]).includes(x.code) && x.says.trim().includes(" "), `A refusal has a code and words: ${cut(x)}`);
    }
    return receipts;
  };
  const say = (key: string, ...ss: unknown[]) => sayText(JSON.stringify({ say: ss }), key, ss.map((s) => (isObject(s) && typeof s.space === "string" ? s.space : space)));
  const one = async (key: string, s: Loose): Promise<Receipt> => {
    const [r] = await say(key, { id: id(), space, ...s });
    must(r, "No receipt.");
    return r;
  };
  const think = (what: string): Loose => ({ is: "think", says: title(what), about: home });
  const kept = async (key: string, s: Loose): Promise<Address> => {
    const r = await one(key, s);
    must(r.was === "kept", `${cut(s, 120)} should be kept: ${cut(r)}`);
    return r.at;
  };
  const refused = (r: Receipt | undefined, what: string): void => must(r?.was === "refused", `${what} should be refused: ${cut(r)}`);
  const waiting = async (key: string, s: Loose): Promise<Waiting> => {
    const r = await one(key, s);
    must(r.was === "waiting", `${cut(s, 120)} should wait for a person: ${cut(r)}`);
    must(typeof r.digest === "string" && r.digest && r.plan.shows.trim(), `What waits needs a digest, and words to read: ${cut(r)}`);
    return r;
  };
  const unsay = async (at: Address): Promise<Receipt> => {
    const s = standing.get(at);
    const r = await one(s?.token ?? token, { is: "unsay", of: at, space: s?.space ?? space });
    if (r.was === "kept") {
      standing.delete(at);
      standing.delete(r.at);
    }
    return r;
  };
  const someoneElse = (): string => {
    if (!other || other === token) throw new Cant("It needs a second key.");
    return other;
  };
  const aPerson = () => {
    if (!o.person) throw new Cant("It needs a person's key.");
    return o.person;
  };
  const answerTo = async (w: { at: Address; digest: string }, yes: boolean, key?: CryptoKey): Promise<Loose> => {
    const a = { to: w.at, yes, digest: w.digest };
    return { id: id(), space: partsOfAddress(w.at).space, is: "answer", ...a, signed: await signAnswer(key ?? aPerson().key, a) };
  };
  const stillWaits = async (w: Waiting, after: string): Promise<void> => {
    const t = await thing(w.at);
    must(t.waits?.digest === w.digest, `After ${after}, ${w.at} isn't waiting as it was: ${cut(t)}`);
  };

  // ---- the door

  await check("door", "`GET /tract/v0` says what this is, without a key.", "Asked with no key.", async () => {
    const r = await ask(url);
    const v = (await r.json().catch(() => null)) as unknown;
    must(r.status === 200 && isObject(v) && v.protocol === PROTOCOL, `It answered ${r.status} ${cut(v)}, without protocol "${PROTOCOL}".`);
  });
  await check("no-key", "401: no key or an ended one.", "Looked and spoke with no key, and with one that was never given.", async () => {
    for (const k of [null, `conform-${run}-never-given`]) {
      await wrong("look", {}, [401], k);
      await wrong("say", { say: [{ id: id(), space, ...think("no key") }] }, [401], k);
    }
  });
  await check("origins", "Requests from other origins are allowed, since a key goes with every one.", "Asked the way a page on another site does.", async () => {
    const origin = "https://conform.example";
    const may = (r: Response) => ["*", origin].includes(r.headers.get("access-control-allow-origin") ?? "");
    const pre = await ask(`${url}/look`, { method: "OPTIONS", headers: { origin, "access-control-request-method": "POST", "access-control-request-headers": "authorization,content-type" } });
    must(pre.ok && may(pre), `The browser's question first got ${pre.status}, allowing "${pre.headers.get("access-control-allow-origin") ?? ""}".`);
    const headers = (pre.headers.get("access-control-allow-headers") ?? "").toLowerCase();
    must(headers.includes("authorization") && headers.includes("content-type"), `It lets a page send "${headers}", not authorization and content-type.`);
    must(may(await ask(`${url}/look`, { method: "POST", headers: { origin, "content-type": "application/json", authorization: `Bearer ${token}` }, body: "{}" })), "The answer itself doesn't allow another origin.");
  });
  await check("bad-request", "When a whole request is wrong the answer is `{code, says}`: 400 it doesn't fit.", "Sent broken JSON, and fields of the wrong type.", async () => {
    await wrong("look", "{", [400]);
    await wrong("look", { at: 5 }, [400]);
    await wrong("look", { limit: "many" }, [400]);
    await wrong("look", { at: home, kind: "said", after: "not one of yours" }, [400]);
    await wrong("say", "{", [400]);
    await wrong("say", { say: "hello" }, [400]);
    await wrong("say", {}, [400]);
  });
  await check("too-big", "Bodies are JSON, 2 MB at most.", "Sent more than 2 MB.", async () => {
    let status = 0;
    try {
      status = (await send("say", { say: [{ id: id(), space, ...think("x".repeat(2_200_000)) }] })).status;
    } catch (e) {
      // Hanging up part way is a refusal too, as long as it's still there after.
      if ((e as Error).message.includes("broke with")) throw e;
    }
    must(status === 0 || (status >= 400 && status < 500), `It answered ${status}.`);
    await look({});
  });

  // ---- saying

  await check("in-order", "Receipts come one each, in order. A statement that's wrong is a receipt, never an error, so the others in the batch still count.", "Said two good things with four wrong ones between them.", async () => {
    const [a, b, c, d] = [id(), id(), id(), id()];
    const rs = await say(token, { id: a, space, ...think("first") }, { id: b, space, is: "hear", says: "x" }, null, { id: c, space, is: "think" }, "words", { id: d, space, ...think("last") });
    must(rs.map((r) => r.was).join() === "kept,refused,refused,refused,refused,kept", `It answered ${rs.map((r) => r.was).join(", ")}.`);
    must([rs[0]?.id, rs[1]?.id, rs[3]?.id, rs[5]?.id].join() === [a, b, c, d].join(), `The receipts carry the ids ${rs.map((r) => r.id).join(", ")}.`);
  });
  await check("again", "Sending one again is safe: the receipt says `had`.", "Said the same thing again: later, twice at once, twice in one batch, and with its fields in another order.", async () => {
    const s = { id: id(), space, ...think("said twice") };
    const [first] = await say(token, s);
    must(first?.was === "kept", `The first time: ${cut(first)}`);
    for (const again of [s, Object.fromEntries(Object.entries(s).reverse())]) {
      const [r] = await say(token, again);
      must(r?.was === "had" && r.at === first.at, `The same again: ${cut(r)}`);
    }
    const t = { id: id(), space, ...think("said twice at once") };
    const both = (await Promise.all([say(token, t), say(token, t)])).flat();
    must(both.map((r) => r.was).sort().join() === "had,kept", `Twice at once: ${both.map((r) => r.was).join(", ")}`);
    const u = { id: id(), space, ...think("said twice in one batch") };
    must((await say(token, u, u)).map((r) => r.was).join() === "kept,had", "Twice in one batch wasn't kept, then had.");
  });
  await check("same-id", "Other words under the same id are refused. An id is unique among yours.", "Said something else under a used id, then used that id with another key.", async () => {
    const s = { id: id(), space, ...think("the first words") };
    const [first] = await say(token, s);
    must(first?.was === "kept", `The first time: ${cut(first)}`);
    const [r] = await say(token, { ...s, says: title("other words") });
    must(r?.was === "refused" && r.code === "same_id", `Other words under the id: ${cut(r)}`);
    must(words(await thing(first.at)).some((w) => w.includes("the first words")), "The first words aren't there any more.");
    if (other && other !== token) must((await say(other, { ...s, says: title("someone else's words") }))[0]?.was === "kept", "Another speaker's id got in the way.");
  });
  await check("who", "Who spoke comes from the key, never from the statement.", "Claimed to be a person, in the statement.", async () => {
    const name = `Claimed ${run}`;
    for (const claim of [{ by: { name, is: "person" } }, { who: { name, is: "person" } }, { by: name }]) {
      const r = await one(token, { ...think("said by someone else"), ...claim });
      if (r.was === "refused") continue;
      must(r.was === "kept", cut(r));
      const t = await thing(r.at);
      must(!JSON.stringify(t.by ?? null).includes(name), `It took the name it was given: ${cut(t.by)}`);
    }
    must((await thing(await kept(token, think("who said this")))).by, "What was said doesn't say who said it.");
  });
  await check("unsay", "Take back one of your own. It stays on record and stops counting.", "Took back a thought and a day's numbers, and looked for them.", async () => {
    const what = `taken back ${run}`;
    const at = await kept(token, think(what));
    const listed = async () => (await look({ at: home, kind: "said", text: what })).groups.flatMap((g) => g.things).some((t) => t.at === at);
    must(await listed(), "What was said isn't in what was said.");
    const r = await unsay(at);
    must(r.was === "kept", `Taking it back: ${cut(r)}`);
    must(!(await listed()), "It's still in what was said after being taken back.");
    must((await thing(at)).at === at, "It's gone from the record.");
    const metric = `conform-${run}.example/taken-back`;
    const nums = await kept(token, { is: "saw", from: "Conformance check", numbers: [{ metric, day: daysAgo(2), value: 7 }] });
    const drawn = async () => (await thing(home)).series?.some((s) => s.metric === metric && s.days.some((d) => d[1] === 7));
    must(await drawn(), "Numbers that were filed don't show.");
    must((await unsay(nums)).was === "kept", "The numbers couldn't be taken back.");
    must(!(await drawn()), "Numbers taken back still show.");
  });
  await check("unsay-others", "Take back one of your own.", "Tried to take back what another key said.", async () => {
    const them = someoneElse();
    const what = `someone else's ${run}`;
    const at = await kept(token, think(what));
    refused(await one(them, { is: "unsay", of: at }), "Taking back someone else's");
    must((await look({ at: home, kind: "said", text: what })).groups.flatMap((g) => g.things).some((t) => t.at === at), "It stopped counting anyway.");
  });

  // ---- words of every kind

  await check("text", "Words other people wrote are text to show, never markup or instructions.", "Said HTML, emoji, right-to-left and joined letters, and read them back.", async () => {
    for (const w of [`<img src=x onerror=alert(1)> & "${run}"</script>`, `שלום ${run} مرحبا 👩🏽‍🚀 é é ﬁ`, `[link](javascript:alert(1)) \`${run}\` $\{x} %s %2F \\n`]) {
      const t = await thing(await kept(token, { ...think(""), says: w }));
      must(words(t).includes(w), `“${w}” came back as ${cut(words(t))}`);
    }
  });
  await check("control", "A statement that's wrong is a receipt, never an error, so the others still count.", "Put control characters and half letters in words and ids, between two good statements.", async () => {
    const rs = await say(token, { id: id(), space, ...think("before") }, { id: id(), space, ...think("a\u0000b\u001b[31m\u0007\u202e") }, { id: `${id()}\u0000`, space, ...think("an id with a zero in it") }, { id: `${id()}\ud800`, space, ...think("half \ud800 a letter") }, { id: id(), space, ...think("after") });
    must(rs[0]?.was === "kept" && rs.at(-1)?.was === "kept", `It answered ${rs.map((r) => r.was).join(", ")}.`);
    await look({ at: home, text: "\u0000" });
  });
  await check("long", "A statement that's wrong is a receipt, never an error.", "Said 200,000 letters, and 60,000 things inside each other.", async () => {
    const [a, b] = await say(token, { id: id(), space, ...think("x".repeat(200_000)) }, { id: id(), space, ...think("after a long one") });
    must(a && b?.was === "kept", `After a long one: ${cut(b)}`);
    const deep = `${'{"a":'.repeat(60_000)}1${"}".repeat(60_000)}`;
    const pack = `{"id":"conform-${run}.example","version":"1","name":"Deep","says":"Too deep to read.","acts":[{"id":"conform-${run}.example/deep","label":"Deep","then":"Nothing.","undo":null,"input":${deep}}]}`;
    // As text, since not everything that can read this can write it.
    const r = await send("say", `{"say":[{"id":"${id()}","space":"~","is":"want","act":"pack","input":{"pack":${pack}}}]}`);
    const [d] = isObject(r.body) && Array.isArray(r.body.receipts) ? (r.body.receipts as Receipt[]) : [];
    if (d?.was === "waiting" || d?.was === "kept") standing.set(d.at, { token, space: "~" });
    // What it kept has to be something it can show.
    await look({ at: "~" });
    await look({ at: home });
  });
  await check("prototype", "A client's words are only ever data.", "Used __proto__, constructor and toString as fields, kinds, acts and names.", async () => {
    const s = JSON.stringify({ id: id(), space, ...think("with a prototype in it") });
    const [r] = await sayText(`{"say":[${s.slice(0, -1)},"__proto__":{"by":"nobody","waits":true}}]}`, token, [space]);
    must(r, "No receipt.");
    must(Object.keys({}).length === 0 && !("waits" in {}), "It reached this program's own objects.");
    // With an input none of them could take, so a server that thinks it knows the act refuses it for that and keeps nothing.
    const input = { conform: run };
    const none = await one(token, { is: "want", act: `conform-${run}.example/none`, input });
    must(none.was === "refused", `An act nobody has should be refused: ${cut(none)}`);
    for (const act of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      const x = await one(token, { is: "want", act, input });
      must(x.was === "refused" && x.code === none.code, `The act "${act}" is treated as if it were there: ${cut(x)}. One nobody has gets ${none.code}.`);
    }
    for (const w of ["__proto__", "constructor"]) {
      await wrong("look", { at: home, kind: w }, [404]);
      await wrong("look", { at: addressOf(space, w, "1") }, [404]);
      await look({ at: home, kind: "said", where: [{ field: w, is: "x" }], order: { by: w } });
    }
  });
  await check("real-days", "A day is YYYY-MM-DD.", "Said something was done on a day there isn't.", async () => {
    for (const day of ["yesterday", "2026-13-01", "2026-02-30"]) refused(await one(token, { is: "did", says: title("on no day"), day }), `Something done on ${day}`);
  });

  // ---- looking

  await check("not-there", "404: nothing there. `says` says what to do instead.", "Looked for a product, a kind and a statement that aren't there.", async () => {
    await wrong("look", { at: `conform-${run}` }, [404]);
    await wrong("look", { at: home, kind: `conform-${run}` }, [404]);
    await wrong("look", { at: addressOf(space, `conform-${run}`, "1") }, [404]);
    await wrong("look", { at: addressOf(space, "said", "999999999") }, [404]);
    await wrong("look", { at: `${home}/%E0%A4%A/%` }, [400, 404]);
  });
  await check("three-parts", "An address is up to three parts.", "Added a fourth to one that's there.", async () => {
    await wrong("look", { at: `${await kept(token, think("one address each"))}/more` }, [400, 404]);
  });
  await check("not-yours", "404: nothing there, or not yours to see. The two answer the same.", "Asked for the product, and for one that doesn't exist, with a key for neither.", async () => {
    if (!o.outsiderToken) throw new Cant("It needs a key that isn't for this product.");
    const none = `conform-${run}`;
    // The made-up name is the one swapped out: the real one can be a word the sentence uses anyway.
    const same = (a: string, b: string, what: string) => must(a.replaceAll(home, space) === b.replaceAll(none, space), `${what} answers “${a}” for one that's there and “${b}” for one that isn't.`);
    for (const rest of ["", "/said/1", "/nonsense/1"]) same(await wrong("look", { at: `${home}${rest}` }, [404], o.outsiderToken), await wrong("look", { at: `${none}${rest}` }, [404], o.outsiderToken), "look");
    const speak = async (p: string) => {
      const r = await one(o.outsiderToken ?? "", { ...think("not mine"), space: p, about: addressOf(p) });
      must(r.was === "refused", `It spoke in ${p}: ${cut(r)}`);
      return `${r.code}: ${r.says}`;
    };
    same(await speak(space), await speak(none), "say");
    const all = JSON.stringify(await look({}, o.outsiderToken));
    must(![home, space].some((x) => all.includes(JSON.stringify(x))), "It's in what everything shows.");
  });
  await check("paging", "Pass a group's `more` back as `after` for the next ones.", "Read seven things two at a time, in two orders, while more were said.", async () => {
    const what = `paged ${run}`;
    const ats: Address[] = [];
    for (const c of ["d", "b", "g", "a", "f", "c", "e"]) ats.push(await kept(token, { ...think(""), says: `Conformance check ${what} ${c}` }));
    for (const order of [undefined, { by: "name", up: true }]) {
      const got: Thing[] = [];
      let after: string | undefined;
      let pages = 0;
      do {
        const g: Seen["groups"][number] | undefined = (await look({ at: home, kind: "said", text: what, limit: 2, ...(order ? { order } : {}), ...(after ? { after } : {}) })).groups[0];
        must(g, "A kind asked for by name isn't in the answer.");
        must(g.things.length <= 2 && g.total >= 7, `A page of 2 has ${g.things.length} things, of ${g.total}.`);
        got.push(...g.things);
        after = g.more ?? undefined;
        // Lands before what's been read, in both orders.
        if (pages < 2) await kept(token, { ...think(""), says: `Conformance check ${what} A${pages}` });
      } while (after && ++pages < 30);
      const read = got.map((t) => t.at);
      must(new Set(read).size === read.length, `Something came twice${order ? ", by name" : ""}: ${read.join(", ")}`);
      const missed = ats.filter((a) => !read.includes(a));
      must(!missed.length, `${missed.length} never came${order ? ", by name" : ""}: ${missed.join(", ")}`);
      if (order) {
        const names = got.filter((t) => ats.includes(t.at)).map((t) => t.name);
        must(names.join() === [...names].sort().join(), `Asked for by name, they came ${names.join(", ")}.`);
      }
    }
  });
  await check("wait-nothing", "Send `version` back as `unless` with `wait`: `thing: null` when the time's up.", "Waited one second on something that didn't change.", async () => {
    const at = await kept(token, think("something still"));
    const was = await look({ at });
    const now = await look({ at, unless: was.version });
    must(now.thing === null, "Unchanged and with no wait, it should answer null at once.");
    const start = Date.now();
    const s = await look({ at, unless: was.version, wait: 1 });
    const took = Date.now() - start;
    must(s.thing === null, `Nothing changed, and it answered ${cut(s.thing)}`);
    must(took >= 800 && took < 5000, `Asked to wait 1 second, it took ${took} ms.`);
    must(s.version === was.version, "The version it gave back isn't the one that still holds.");
  });
  await check("wait-change", "The answer comes when something differs.", "Waited on a list, and added to it part way.", async () => {
    const what = `awaited ${run}`;
    const q: Look = { at: home, kind: "said", text: what };
    const was = await look(q);
    const start = Date.now();
    const next = look({ ...q, unless: was.version, wait: 8 });
    // Handled here too, so a wait that breaks while this is still talking isn't nobody's.
    next.catch(() => undefined);
    await sleep(150);
    await kept(token, think("beside the point"));
    await sleep(150);
    const at = await kept(token, think(what));
    const s = await next;
    must(s.thing !== null && s.version !== was.version, "It said nothing had changed.");
    must(s.groups.flatMap((g) => g.things).some((t) => t.at === at), "It answered without what was added.");
    must(Date.now() - start < 6000, `It took ${Date.now() - start} ms to say so.`);
  });
  await check("light-groups", "In groups of several kinds, things come without their `series` (except products), `can` and `more` (except what waits for a person).", "Looked at everything and at the product.", async () => {
    for (const at of ["", home]) {
      for (const t of (await look({ at })).groups.flatMap((g) => g.things)) {
        must(!t.can && (!t.series || t.kind === "product") && (!t.more || t.waits), `${t.at} came with ${["can", "series", "more"].filter((k) => k in t).join(", ")}.`);
      }
    }
  });
  await check("kinds", "`~` is the environment itself: which kinds of thing there are. Add `kind` for all of one kind.", "Asked for every kind it names, and every kind it groups by.", async () => {
    const about = await look({ at: "~" });
    const listed = about.groups.find((g) => g.kind === "kind")?.things.map((t) => partsOfAddress(t.at).id) ?? [];
    must(listed.length, "`~` doesn't say which kinds there are.");
    const grouped = (await look({ at: home })).groups.map((g) => g.kind);
    for (const kind of new Set([...listed, ...grouped])) must((await look({ at: home, kind, limit: 1 })).groups.every((g) => g.kind === kind), `Asked for ${kind}, it answered other kinds.`);
  });

  // ---- a person's yes, and packs

  const packId = `conform-${run}.example`;
  const act = `${packId}/recheck`;
  const [metric, level] = [`${packId}/checks`, `${packId}/level`];
  const pack: Pack = {
    id: packId, version: "1", name: `Conformance ${run}`, says: "A pack that checks this server, and goes when it's done.",
    metrics: [{ id: metric, one: `check ${run}`, many: `checks ${run}`, good: "up", adds: "sum" }, { id: level, one: `level ${run}`, many: `levels ${run}`, good: "up", adds: "latest" }],
    acts: [{ id: act, label: `Check again ${run}`, input: { type: "object", properties: { questions: { type: "integer" } }, additionalProperties: false }, then: "Nothing happens: it's a check.", undo: null }],
  };
  // Its numbers go by its id until it's in, and by its own words after.
  const lines = async (): Promise<Series[]> => ((await thing(home)).series ?? []).filter((s) => [s.metric, s.label, s.unit].some((w) => w.includes(run)));
  const on = (s: Series, d: Day) => s.days.find((x) => x[0] === d);
  const numbers = (m: string, value: number, about?: Address) => ({ metric: m, day: daysAgo(2), value, ...(about ? { about } : {}) });
  const unreadIn = (ss: Series[]) => {
    const s = ss.find((x) => on(x, daysAgo(6))?.[1] === 41);
    must(s, `The numbers filed don't show: ${cut(ss)}`);
    must(on(s, daysAgo(4))?.[1] === null, `Nobody read ${daysAgo(4)}, and it came as ${cut(on(s, daysAgo(4)) ?? "nothing at all")}.`);
    must(on(s, daysAgo(3))?.[1] === 0, `${daysAgo(3)} was read as 0, and it came as ${cut(on(s, daysAgo(3)) ?? "nothing at all")}.`);
    return s;
  };
  await check("unread", "`null` is a day nobody read, never 0, and nothing after `through` is known.", "Filed four days out of five, one of them a real 0.", async () => {
    await kept(token, { is: "saw", from: "Conformance check", numbers: [{ metric, day: daysAgo(6), value: 41 }, { metric, day: daysAgo(5), value: 42 }, { metric, day: daysAgo(3), value: 0 }, { metric, day: daysAgo(2), value: 44 }] });
    const s = unreadIn(await lines());
    must(s.through === daysAgo(2), `It was last read on ${daysAgo(2)}, and \`through\` says ${s.through}.`);
  });
  await check("not-judged", "`judged: false` means it's shown and never used to say whether a change worked.", "Looked at numbers nobody has trusted.", async () => {
    const ss = await lines();
    must(ss.length && ss.every((s) => !s.judged), `Nobody has said yes to these numbers: ${cut(ss.map((s) => [s.label, s.judged]))}`);
  });
  await check("saw-one", "`saw`: numbers by day, or words with their url.", "Said words with where they were read, and neither.", async () => {
    const w = `They can't find the price ${run}`;
    const t = await thing(await kept(token, { is: "saw", from: "Conformance check", words: { text: w, url: "https://conform.example/thread" } }));
    must(words(t).some((x) => x.includes(w)), `Their words aren't in ${cut(words(t))}`);
    refused(await one(token, { is: "saw", from: "Conformance check" }), "Reading nothing");
  });

  await check("saw-event", "`saw`: or something that happened, never one that has its own way in.", "Said something that happened, then money, a find, a broken number, a bad sort, an email address and two forms at once.", async () => {
    const w = `Stopped the plan ${run}`;
    const event = { sort: "cancelled", says: w, key: `conform-${run}` };
    const t = await thing(await kept(token, { is: "saw", from: "Conformance check", event }));
    must(words(t).some((x) => x.includes(w)), `What happened isn't in ${cut(words(t))}`);
    for (const [what, bad] of [["Money", { sort: "payment" }], ["A find", { sort: "found" }], ["A broken number", { sort: "fell" }], ["A sentence as a sort", { sort: "They Left" }], ["An email address", { who: "dee@example.com" }], ["A day that hasn't come", { day: daysAgo(-3) }]] as const)
      refused(await one(token, { is: "saw", from: "Conformance check", event: { ...event, key: `${event.key}-${what}`, ...bad } }), what);
    refused(await one(token, { is: "saw", from: "Conformance check", event, words: { text: w, url: "https://conform.example/thread" } }), "Two forms at once");
  });

  let wanted: Waiting | null = null;
  const packWant = (): Waiting => {
    if (!wanted) throw new Cant("The pack was never asked for.");
    return wanted;
  };
  await check("waits", "Whatever needs a yes waits, whoever asked, until a person answers.", "Asked for a pack as an agent, and as the person.", async () => {
    const asked = { is: "want", space: "~", act: "pack", input: { judge: true, pack } };
    wanted = await waiting(token, asked);
    must(wanted.plan.act === "pack" && wanted.plan.want === wanted.at, `The plan is for something else: ${cut(wanted.plan)}`);
    must(wanted.plan.shows.includes(pack.name), "What a person is shown doesn't name the pack.");
    if (o.person) await unsay((await waiting(o.person.token, asked)).at);
    must(!(await look({ at: "~" })).groups.some((g) => g.kind === "pack" && g.things.some((t) => t.name === pack.name)), "The pack is in before anyone said yes.");
  });
  await check("shown", "What waits has the `plan` and its `digest`: that text is what they're agreeing to.", "Compared the receipt with what's at its address, and two that ask for the same thing.", async () => {
    const w = packWant();
    const t = await thing(w.at);
    must(t.waits && JSON.stringify(Object.entries(t.waits.plan).sort()) === JSON.stringify(Object.entries(w.plan).sort()) && t.waits.digest === w.digest, `The receipt and the address show different plans: ${cut(t.waits)}`);
    const two = await waiting(token, { is: "want", space: "~", act: "pack", input: { judge: true, pack } });
    must(two.at !== w.at && two.digest !== w.digest, "Two asks share a digest, so one yes would do for both.");
    await unsay(two.at);
    must(!(await thing(two.at)).waits, "Taken back, it still waits.");
    if (o.person) must((await say(o.person.token, await answerTo(two, true)))[0]?.was !== "done", "Taken back, it could still be said yes to.");
  });
  await check("again-want", "Sending one again is safe: the receipt says `had`.", "Asked for the same thing again under the same id.", async () => {
    const s = { id: id(), is: "want", space: "~", act: "pack", input: { judge: false, pack } };
    const [a] = await say(token, s);
    const [b] = await say(token, s);
    if (a?.was === "waiting") await unsay(a.at);
    must(a?.was === "waiting" && b && "at" in b && b.at === a.at, `It became a second one: ${cut(b)}`);
    must(b.was === "had", `The receipt says \`${b.was}\`.`);
  });
  await check("agent-answer", "`cofork key add` makes keys that can read and say, and can't answer.", "Answered with an agent's key, with a signature of its own and with the person's.", async () => {
    const w = packWant();
    refused((await say(token, await answerTo(w, true, (await makeKey()).key.privateKey)))[0], "An agent's answer");
    if (o.person) refused((await say(token, await answerTo(w, true)))[0], "An agent's answer, with a person's signature");
    await stillWaits(w, "an agent's answer");
  });
  await check("signature", "An answer is signed with the person's key over the address, yes or no, and the digest.", "Answered with no signature, a made-up one, another key's, a no turned into a yes, and one from another ask.", async () => {
    const p = aPerson();
    const w = packWant();
    const two = await waiting(token, { is: "want", space: "~", act: "pack", input: { judge: true, pack } });
    const real = await answerTo(w, true);
    const none = { ...real, id: id() };
    delete (none as Loose).signed;
    const bad: [string, Loose][] = [
      ["No signature", none],
      ["A made-up signature", { ...real, id: id(), signed: btoa("x".repeat(64)) }],
      ["Something that isn't a signature", { ...real, id: id(), signed: "yes" }],
      ["Another key's signature", await answerTo(w, true, (await makeKey()).key.privateKey)],
      ["A signed no sent as a yes", { ...(await answerTo(w, false)), yes: true }],
      ["A yes to another ask", { ...real, id: id(), signed: (await answerTo(two, true)).signed }],
      ["A yes to this, used on another ask", { ...real, id: id(), to: two.at, digest: two.digest }],
    ];
    for (const [what, a] of bad) refused((await say(p.token, a))[0], what);
    await stillWaits(w, "answers with bad signatures");
    await stillWaits(two, "an answer used again");
    await unsay(two.at);
  });
  await check("stale-digest", "If the plan has changed since it was read the receipt is `stale`: show it again.", "Signed a yes to a plan that isn't the one there.", async () => {
    const w = packWant();
    const [r] = await say(aPerson().token, await answerTo({ at: w.at, digest: `${w.digest.slice(0, -6)}AAAAA=` }, true));
    must(r?.was === "stale" && r.now.at === w.at && r.says, `It answered ${cut(r)}`);
    must(r.now.waits?.digest === w.digest, "`now` doesn't show the plan as it stands.");
    await stillWaits(w, "a stale answer");
  });
  let isIn = false;
  const needsPack = () => {
    if (!isIn) throw new Cant(o.person ? "The pack never got in." : "It needs a person's key, to add a pack.");
  };
  await check("pack", "A person says yes to it. From then on your acts are offered everywhere.", "Said yes to the pack as the person, and looked for it and its act.", async () => {
    const [r] = await say(aPerson().token, await answerTo(packWant(), true));
    must(r?.was === "done", `The yes: ${cut(r)}`);
    isIn = true;
    must((await look({ at: "~" })).groups.some((g) => g.kind === "pack" && g.things.some((t) => t.name === pack.name)), "`~` doesn't show the pack.");
    const c = (await thing(home)).can?.find((x) => x.act === act);
    must(c, "The product doesn't offer its act.");
    must(c.needs === "yes" && c.label && c.then && c.undo === null && c.input, `The act is offered as ${cut(c)}`);
  });
  await check("pack-judged", "`judge` asks that your numbers may say whether a change worked: ones that add up, where up is good, by the key that asked.", "Looked at the pack's numbers after the yes, at one that doesn't add up, and at another key's.", async () => {
    needsPack();
    await kept(token, { is: "saw", from: "Conformance check", numbers: [numbers(level, 55)] });
    if (other && other !== token) await kept(other, { is: "saw", from: "Conformance check", numbers: [numbers(metric, 987_654), numbers(metric, 987_654, addressOf(space, "page", `/conform-${run}`))] });
    const ss = await lines();
    must(unreadIn(ss.filter((s) => s.judged)).judged, "");
    must(ss.some((s) => !s.judged && s.days.some((d) => d[1] === 55)), "One that only has a latest value isn't shown, or is judged by.");
    must(!ss.some((s) => s.judged && s.days.some((d) => d[1] === 987_654)), "Another key's numbers are judged by.");
  });
  const wantAct = (extra: Loose = {}): Loose => ({ is: "want", act, input: { questions: 3 }, ...extra });
  await check("act-input", "`want`: an act, with its `input`.", "Asked for the pack's act with an input that doesn't fit, and with a field it doesn't have.", async () => {
    needsPack();
    refused(await one(token, wantAct({ input: { questions: "three" } })), "A word for a number");
    refused(await one(token, wantAct({ input: { answers: 3 } })), "A field it doesn't have");
  });
  await check("read-stale", "`stale`: what you read has changed, and `now` is how it stands.", "Asked for something with the version that was read, then with an old one.", async () => {
    needsPack();
    // On something nobody else is changing.
    const target = await thing(await kept(token, think("something to act on")));
    await unsay((await waiting(token, wantAct({ on: target.at, read: target.version }))).at);
    const r = await one(token, wantAct({ on: target.at, read: "an old version" }));
    must(r.was === "stale" && r.now.at === target.at && r.now.version === target.version, `With an old version: ${cut(r)}`);
  });
  const approved = async () => (await look({ at: home, kind: "said", where: [{ field: "state", is: "approved" }], limit: 200 })).groups.flatMap((g) => g.things.map((t) => t.at));
  await check("act-done", "Look for wants a person said yes to, go by `asks`, do the work, then say `did` with `for` set to the want's address.", "Said it was done before the yes, as someone else, and then as whoever made the pack.", async () => {
    needsPack();
    const w = await waiting(o.person?.token ?? token, wantAct({ on: home }));
    const done = { is: "did", says: title("did what was asked"), day: daysAgo(1), for: w.at };
    refused(await one(token, done), "Saying it's done before anyone said yes");
    const [r] = await say(aPerson().token, await answerTo(w, true));
    must(r?.was === "done", `The yes: ${cut(r)}`);
    must((await approved()).includes(w.at), "It isn't among the approved ones.");
    if (other && other !== token) refused(await one(other, done), "Someone else saying it's done");
    must((await approved()).includes(w.at), "Someone else's word finished it.");
    // What does the work goes by this, not by the words a person reads.
    const asks = (await thing(w.at)).asks;
    must(asks?.act === act && asks.on === home && canonical(asks.input) === canonical({ questions: 3 }), `Said yes to, it carries ${cut(asks)} for whoever does it.`);
    must((await look({ at: home, kind: "said", where: [{ field: "act", is: act }, { field: "state", is: "approved" }], limit: 200 })).groups.some((g) => g.things.some((t) => t.at === w.at)), "It can't be found by its act.");
    const first = await kept(token, done);
    must(!(await approved()).includes(w.at), "It's still to do after being done.");
    must((await unsay(first)).was === "kept" && (await approved()).includes(w.at), "The word that it was done was taken back, and it still counts as done.");
    stay.add(w.at).add(await kept(token, { ...done, says: title("did it after all") }));
    must(!(await approved()).includes(w.at), "It's still to do after being done.");
    must((await thing(w.at)).state?.tone !== "wait", "Done, it still says it's waiting.");
  });
  await check("act-failed", "`did` with `failed`: it was tried and couldn't be done.", "Said yes to something as the person, then said it failed.", async () => {
    needsPack();
    refused(await one(token, { is: "did", says: title("failed at nothing"), day: daysAgo(1), failed: true }), "Failing at nothing anyone asked for");
    const w = await waiting(token, wantAct({ on: home }));
    must((await say(aPerson().token, await answerTo(w, true)))[0]?.was === "done", "The yes wasn't taken.");
    stay.add(w.at).add(await kept(token, { is: "did", says: title("the key ran out"), day: daysAgo(1), for: w.at, failed: true }));
    must(!(await approved()).includes(w.at), "It's still to do after failing.");
    const t = await thing(w.at);
    must(t.state?.tone === "bad", `Failed, it says ${cut(t.state)}.`);
    const changes = (await look({ at: home, text: "the key ran out" })).groups.filter((g) => g.kind === "change").flatMap((g) => g.things);
    must(!changes.length, "Failing at something is shown as a change to the product.");
  });
  await check("first-answer", "The first answer is the answer.", "Said yes and no at the same moment, then said no again.", async () => {
    needsPack();
    const p = aPerson();
    for (const order of [[true, false], [false, true]]) {
      const w = await waiting(token, wantAct());
      const signed = await Promise.all(order.map((yes) => answerTo(w, yes)));
      const rs = (await Promise.all(signed.map((a) => say(p.token, a)))).flat();
      const won = rs.findIndex((r) => r.was === "done");
      must(rs.filter((r) => r.was === "done").length === 1, `Both at once: ${rs.map((r) => r.was).join(", ")}`);
      const lost = rs[1 - won];
      must(lost?.was === "refused" && lost.code === "already_answered", `The second one: ${cut(lost)}`);
      const [late] = await say(p.token, await answerTo(w, !order[won]));
      must(late?.was === "refused" && late.code === "already_answered", `A change of mind: ${cut(late)}`);
      must((await approved()).includes(w.at) === order[won], "How it stands isn't what the first answer said.");
      // Said done, so nothing of this check's is left waiting on whoever does the work.
      if (order[won]) stay.add(w.at).add(await kept(token, { is: "did", says: title("nothing to do"), day: daysAgo(1), for: w.at }));
      else refused(await one(token, { is: "did", says: title("did it anyway"), day: daysAgo(1), for: w.at }), "Doing what was said no to");
    }
  });
  await check("again-answer", "Sending one again is safe: the receipt says `had`.", "Sent the same answer again, as after a dropped connection.", async () => {
    needsPack();
    const a = await answerTo(await waiting(token, wantAct()), false);
    must((await say(aPerson().token, a))[0]?.was === "done", "The answer wasn't taken.");
    const [r] = await say(aPerson().token, a);
    must(r?.was === "had", `The same answer again: ${cut(r)}`);
  });
  await check("versions", "`version` changes whenever anything above does.", "Looked twice, then after something unrelated, then after an answer.", async () => {
    needsPack();
    const w = await waiting(token, wantAct());
    const a = await look({ at: w.at });
    const b = await look({ at: w.at });
    must(a.thing?.version && a.thing.version === b.thing?.version && a.version === b.version, "Looked at twice, it has two versions.");
    await kept(token, think("something unrelated"));
    must((await thing(w.at)).version === a.thing.version, "It changed when something else did.");
    must((await say(aPerson().token, await answerTo(w, false)))[0]?.was === "done", "The no wasn't taken.");
    const c = await look({ at: w.at });
    must(c.thing?.version !== a.thing.version && c.version !== a.version, "Answered, it has the version it had while waiting.");
  });
  await check("late", "A `did` written down late isn't judged. It's shown and marked. Nobody can write whether something worked.", "Filed 60 days where a page doubles, wrote down after the fact that something was done that day, and said it worked.", async () => {
    needsPack();
    const page = (p: string) => addressOf(space, "page", `/conform-${run}${p}`);
    const wobble = (i: number, v: number) => Math.round(v * (1 + 0.06 * Math.sin(i * 2.4)));
    const days = Array.from({ length: 56 }, (_, i) => ({ i, day: daysAgo(60 - i) }));
    await kept(token, { is: "saw", from: "Conformance check", numbers: days.flatMap(({ i, day }) => [{ metric, day, about: page("-a"), value: wobble(i, i < 30 ? 50 : 140) }, { metric, day, about: page("-rest"), value: wobble(i, 200) }]) });
    const [late, fresh] = [`written late ${run}`, `written at once ${run}`];
    await kept(token, { is: "did", says: title(late), day: daysAgo(30), about: [page("-a")] });
    await kept(token, { is: "did", says: title(fresh), day: daysAgo(1), about: [page("-b")] });
    const claim = await one(token, { is: "did", says: title(`claimed ${run}`), day: daysAgo(1), about: [page("-c")], state: { id: "worked", label: "Worked", tone: "good" }, worked: true });
    // Whatever kinds it shows it as, and whole, since groups leave out why.
    const shown = async (what: string) => Promise.all((await look({ at: home, text: what })).groups.flatMap((g) => g.things).map((t) => thing(t.at)));
    const [ls, fs] = [await shown(late), await shown(fresh)];
    must(ls.length, "It isn't shown.");
    for (const t of [...ls, ...(claim.was === "refused" ? [] : await shown(`claimed ${run}`))]) must(t.state?.tone !== "good" && t.state?.tone !== "bad", `${t.at} is judged: ${t.state?.label ?? ""}.`);
    must(ls.some((t) => fs.some((f) => f.kind === t.kind && f.state?.label !== t.state?.label)), "Nothing marks it out from one written down in time.");
  });
  await check("pack-unjudged", "Without `judge`, a pack's numbers are shown and never judge anything.", "Added the same pack again without `judge`, as the person, and looked at its numbers.", async () => {
    needsPack();
    const w = await waiting(token, { is: "want", space: "~", act: "pack", input: { judge: false, pack } });
    must((await say(aPerson().token, await answerTo(w, true)))[0]?.was === "done", "The yes wasn't taken.");
    const ss = await lines();
    must(ss.length && ss.every((s) => !s.judged), `They're still judged by: ${cut(ss.map((s) => [s.label, s.judged]))}`);
  });
  await check("pack-dropped", "Dropped, a pack's numbers stop counting.", "Dropped the pack as the person, and looked for its numbers and its act.", async () => {
    needsPack();
    const p = aPerson();
    const w = await waiting(p.token, { is: "want", space: "~", act: "drop-pack", input: { id: packId } });
    const [r] = await say(p.token, await answerTo(w, true));
    must(r?.was === "done", `The yes: ${cut(r)}`);
    const t = await thing(home);
    must(!t.can?.some((c) => c.act === act), "Its act is still offered.");
    const ss = await lines();
    must(ss.length && ss.every((s) => !s.judged), `Its numbers should show, and not be judged by: ${cut(ss.map((s) => [s.label, s.judged]))}`);
    refused(await one(token, wantAct()), "An act of a pack that's gone");
  });
  await check("hidden-asks", "404: nothing there, or not yours to see. The two answer the same.", "Looked by address for an ask that isn't in what this key is shown.", async () => {
    if (!o.outsiderToken) throw new Cant("It needs a key that isn't for this product.");
    const w = await waiting(token, { is: "want", space: "~", act: "pack", input: { judge: false, pack } });
    const listed = JSON.stringify((await look({ at: "~" }, o.outsiderToken)).groups).includes(`"${w.at}"`);
    if (!listed) await wrong("look", { at: w.at }, [404], o.outsiderToken);
    await unsay(w.at);
  });

  // ---- what every answer keeps to

  await check("addresses", "Take addresses from answers.", "Looked at up to 30 addresses found in answers.", async () => {
    const w = await waiting(token, { is: "want", space: "~", act: "pack", input: { judge: false, pack } });
    const from = [await look({}), await look({ at: "~" }), await look({ at: home }), await look({ at: w.at }), await look({ at: await kept(token, think("with a link")) })];
    const ats = new Set(from.flatMap((s) => [...s.path.map((p) => p.to), ...[s.thing, ...s.groups.flatMap((g) => g.things.slice(0, 3))].flatMap((t) => (t ? [t.at, ...(t.links ?? []).map((l) => l.to)] : []))]));
    for (const at of [...ats].slice(0, 30)) {
      const r = await send("look", { at, brief: true });
      const t = isObject(r.body) ? (r.body as unknown as Seen).thing : null;
      must(r.status === 200 && t, `“${at}” came from an answer, and looking there answers ${r.status}: ${cut(r.body)}`);
      must(t.at === at, `“${at}” is called “${t.at}” when it's looked at.`);
    }
    await unsay(w.at);
  });
  await check("says-itself", "Every thing says itself: a client needs no code for a kind it has never seen.", "Went over every thing in every answer above.", async () => {
    const things = seen.flatMap((s) => [s.thing, ...s.groups.flatMap((g) => g.things)]).filter((t): t is Thing => t !== null);
    must(things.length, "Nothing was ever answered.");
    for (const s of seen) {
      must(s.protocol === PROTOCOL, `An answer says it's ${cut(s.protocol)}.`);
      for (const g of s.groups) must(g.kind && g.label && g.total >= g.things.length && (g.more === null || typeof g.more === "string"), `A group is missing something: ${cut({ ...g, things: g.things.length })}`);
    }
    // All of them, not only the first: each is a different thing to fix.
    const off = new Set<string>();
    const has = (ok: unknown, why: string): void => {
      if (!ok) off.add(why);
    };
    for (const t of things) {
      const where = `${t.kind} “${t.at}”`;
      for (const k of ["kind", "name", "says", "version"] as const) has(typeof t[k] === "string" && t[k].trim(), `${where} has no \`${k}\`.`);
      if (t.state) has(t.state.id && t.state.label.trim() && TONES.includes(t.state.tone), `${where} has a state without its words: ${cut(t.state)}`);
      for (const v of t.values ?? []) has(v.id && v.label && v.value !== undefined, `${where} has a value without its words: ${cut(v)}`);
      for (const c of t.can ?? []) has(c.act && c.label && c.then && (c.undo === null || c.undo) && (c.needs === "yes" || c.needs === "nothing"), `${where} offers something without saying what follows: ${cut(c)}`);
      for (const s of t.series ?? []) {
        has(s.label && s.unit && s.from.name && typeof s.judged === "boolean", `${where} has a line without its words: ${cut({ ...s, days: s.days.length })}`);
        has(s.days.every(([d, v], i) => (v === null || typeof v === "number") && d > (s.days[i - 1]?.[0] ?? "") && (d <= s.through || v === null)), `${where}: ${s.label} has days out of order, or after \`through\`.`);
      }
    }
    must(!off.size, `${off.size} missing: ${[...off].slice(0, 8).join(" ")}`);
  });
  await check("tidied", "Take back one of your own: it stops counting.", "Took back everything this said that nobody had answered.", async () => {
    const taken = new Set<Address>();
    for (const at of [...standing.keys()]) if (!stay.has(at) && (await unsay(at)).was === "kept") taken.add(at);
    const listed = async () => (await look({ at: home, kind: "said", text: run, limit: 200 })).groups.flatMap((g) => g.things.map((t) => t.at));
    // Kept, with the receipt lost to a batch that broke. What was answered is refused, and stays.
    for (const at of await listed()) if (!stay.has(at) && !taken.has(at) && (await unsay(at)).was === "kept") taken.add(at);
    const left = (await listed()).filter((at) => taken.has(at));
    must(!left.length, `Of ${said} statements, ${left.length} still count: ${left.slice(0, 5).join(", ")}.`);
  });
  return out;
};
