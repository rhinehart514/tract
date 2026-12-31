// Panes through the two verbs (docs/adr/0055): a sentence makes them, what's picked in one narrows the
// rest to what the record ties to it, an aim is an objective, and a row joins a kind to all of it.

import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { plainNames } from "../src/core/approachname.ts";
import { localDay } from "../src/core/dates.ts";
import { dayOf, PANE_KINDS, within } from "../src/core/panes.ts";
import type { Surface } from "../src/core/workspace.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import { createKinds } from "../src/env/kinds.ts";
import type { Speaker } from "../src/env/said.ts";
import { checkSurface } from "../src/env/workspaces.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey } from "../src/protocol/sign.ts";
import type { Look, Seen, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { kitshop } from "./kitshop.ts";

const P = "kitshop";
let gtm: Gtm;
let env: Env;
let dir: string;
let person: Speaker;

const look = (q: Look): Promise<Seen> => env.look(q, person);
const rows = async (q: Look): Promise<Thing[]> => (await look(q)).groups[0]?.things ?? [];
const want = async (act: string, input: Record<string, unknown>, on: string = P) => {
  const [r] = await env.say([{ id: newId(), space: P, is: "want", act, on, input }], person);
  if (r?.was !== "done") throw new Error(JSON.stringify(r));
  return r.says;
};
const wsIn = (says: string) => /[^\s:/]+\/workspace\/[^\s.]+/.exec(says)?.[0] ?? "";
const value = (t: Thing, id: string) => t.values?.find((v) => v.id === id)?.value;

beforeAll(async () => {
  ({ dir } = kitshop());
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  await gtm.truth.register(dir);
  env = createEnv(gtm);
  const k = await makeKey();
  person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
});
afterAll(async () => {
  await gtm.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("the one table", () => {
  it("names only kinds that can be looked at", () => {
    const real = new Set(createKinds({ runner: () => null }).map((k) => k.id));
    expect(PANE_KINDS.filter((k) => !real.has(k.kind)).map((k) => k.kind)).toEqual([]);
  });

  it("can look at every one of them, in one business and in all", async () => {
    for (const k of PANE_KINDS) {
      await expect(look({ at: P, kind: k.kind })).resolves.toBeTruthy();
      await expect(look({ kind: k.kind })).resolves.toBeTruthy();
    }
  });

  it("keeps days said as words", () => {
    expect(dayOf("@month", "2026-12-31")).toBe("2026-12-01");
    expect(dayOf("@nextmonth", "2026-12-31")).toBe("2027-01-01");
    expect(dayOf("@q1", "2026-12-31")).toBe("2027-01-01");
    expect(dayOf("@q1end", "2026-12-31")).toBe("2027-03-31");
    expect(dayOf("@today-7", "2026-12-31")).toBe("2026-12-24");
    expect(within("day", "month")).toEqual([{ field: "day", over: "@month-1" }, { field: "day", under: "@nextmonth" }]);
  });
});

describe("a sentence makes panes", () => {
  let at = "";

  it("is read without working anything out, and kept as a workspace", async () => {
    const words = "objectives beside money and drafts";
    const seen = await look({ at: `${P}/intent/${encodeURIComponent(words)}` });
    expect((seen.thing?.data?.surfaces as Surface[]).map((s) => s.look?.kind)).toEqual(["goal", "money", "copy"]);
    at = wsIn(await want("intend", { text: words }));
    const ws = (await look({ at })).thing?.data?.surfaces as Surface[];
    expect(ws.map((s) => [s.id, s.follows])).toEqual([["goal", undefined], ["money", "goal"], ["copy", "goal"]]);
    for (const s of ws) checkSurface(s);
  });

  it("adds, changes, moves and takes out a pane with the same acts as anyone", async () => {
    await want("intend", { text: "show me approaches and evidence", into: at }, at);
    let ids = ((await look({ at })).thing?.data?.surfaces as Surface[]).map((s) => s.id);
    expect(ids).toEqual(["goal", "money", "copy", "approach", "evidence"]);
    await want("arrange", { ops: [{ set: { id: "money", look: { where: [{ field: "day", over: "@month-1" }] } } }, { move: "evidence", after: null }, { drop: "copy" }] }, at);
    const ws = (await look({ at })).thing?.data?.surfaces as Surface[];
    ids = ws.map((s) => s.id);
    expect(ids).toEqual(["evidence", "goal", "money", "approach"]);
    expect(ws.find((s) => s.id === "money")?.look).toMatchObject({ kind: "money", where: [{ field: "day", over: "@month-1" }] });
  });

  it("narrows what follows to what the record ties to what's picked", async () => {
    await want("goal", { goal: "Sell ten kits" });
    await want("goal", { goal: "Write the guide" });
    const [first, second] = await rows({ at: P, kind: "goal" });
    await want("set-goal", { money: 500 }, first?.at);
    await want("set-goal", { money: 900 }, second?.at);
    const ws = wsIn(await want("intend", { text: "objectives next to budgets" }));
    const money = async (pick?: string) => (await look({ at: ws, ...(pick ? { where: [{ field: "pick:goal", is: pick }] } : {}) })).groups[1]?.things.filter((t) => t.at.includes("limit-goal")).length;
    expect(await money()).toBe(2);
    expect(await money(first?.at)).toBe(1);
    // Kept as picked, it narrows without being asked, and a pane looked at alone does too.
    await want("arrange", { ops: [{ set: { id: "goal", selected: [second?.at] } }] }, ws);
    expect(await money()).toBe(1);
    const alone = await look({ at: `${P}/surface/${ws.split("/")[2]}.money-limits` }).catch(() => look({ at: `${P}/surface/${ws.split("/")[2]}.money` }));
    expect(alone.groups[0]?.things.filter((t) => t.at.includes("limit-goal")).length).toBe(1);
    // The same over any look.
    const of = await rows({ at: P, kind: "money", where: [{ field: "of", is: first?.at ?? "" }] });
    expect(of.map((t) => value(t, "amount"))).toEqual([500]);
  });

  it("counts a payment as money in, and narrows by amount", async () => {
    await gtm.recordOutcome({ product: P, ref: "nothing", kind: "payment", value: 49, currency: "USD", observedAt: localDay(), source: "Stripe", createdBy: "you" });
    const paid = await rows({ at: P, kind: "money", where: [{ field: "way", is: "in" }] });
    expect(paid.map((t) => [value(t, "amount"), t.day])).toEqual([[49, localDay()]]);
    expect(await rows({ at: P, kind: "money", where: [{ field: "way", is: "in" }, { field: "amount", over: 100 }] })).toEqual([]);
    expect(await rows({ at: P, kind: "money", where: [{ field: "way", is: "in" }, { field: "day", over: "@month-1" }] })).toHaveLength(1);
  });

  it("opens on every business without saving anything", async () => {
    const before = (await look({ at })).thing?.data;
    await look({ at, where: [{ field: "on", is: "*" }] });
    expect((await look({ at })).thing?.data).toEqual(before);
  });
});

describe("an aim is an objective", () => {
  it("is listed with them, once, with where it stands", async () => {
    await want("aim", { says: "500 weekly visitors", by: "2027-01-31" });
    const aim = (await rows({ at: P, kind: "goal" })).find((t) => t.at.endsWith("aim-said"));
    expect(aim).toMatchObject({ name: "500 weekly visitors" });
    expect(value(aim as Thing, "due")).toBe("2027-01-31");
    expect(value(aim as Thing, "target")).toBe(500);
    // It can be aimed again from here, and isn't a goal to pick up.
    const [r] = await env.say([{ id: newId(), space: P, is: "want", act: "pick-up", on: aim?.at, input: {} }], person);
    expect(r?.was).toBe("refused");
    await want("aim", { says: "600 weekly visitors" }, aim?.at);
    expect((await rows({ at: P, kind: "goal" })).filter((t) => t.at.includes("aim-")).map((t) => t.name)).toContain("600 weekly visitors");
    // Said again as an objective, it's one row.
    await want("goal", { goal: "600 weekly visitors" });
    expect((await rows({ at: P, kind: "goal" })).filter((t) => t.name === "600 weekly visitors")).toHaveLength(1);
  });
});

describe("an approach nobody named", () => {
  const offer = { price: "$9", promise: "", offer: "", audiences: [] as { who: string }[] };
  const one = (id: string, o: Partial<typeof offer> = {}, main = false) => ({ id, name: main ? "Main" : "New GTM", main, offer: { ...offer, ...o } });
  it("gets a name from what makes it differ, and no two the same", () => {
    const named = plainNames([one("main", {}, true), one("a", { price: "$19" }), one("b", { audiences: [{ who: "Cafes, mostly" }] }), one("c"), one("d")], { c: ["What they pay"] });
    expect(named.map((b) => b.name)).toEqual(["Main", "At $19", "For Cafes", "Tries “What they pay”", "Nothing different yet"]);
    expect(plainNames([one("main", {}, true), one("x"), one("y")]).map((b) => b.name)).toEqual(["Main", "Nothing different yet", "Nothing different yet (2)"]);
  });
});
