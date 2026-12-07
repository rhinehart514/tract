// Cards' lists end to end: finds pinned to a card are its count; a job only runs once the person
// says what belongs and turns it on; it files one request at a time and runs again a day later.
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { listTickOnce } from "../src/canvas/schedule.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import type { AgentRequest } from "../src/core/types.ts";
import { memoryStore } from "../src/shared/store.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const P = "alpha";
const CARD = "agency-owners";
const DAY = 86_400_000;

let gtm: Gtm;
let started: AgentRequest[];
let runner: AgentRunner;

beforeEach(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  const dir = mkdtempSync(join(tmpdir(), "tract-lists-"));
  cpSync(EXAMPLE, dir, { recursive: true });
  const p = join(dir, "strelva.tract");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", `product: ${P}`));
  await gtm.truth.register(dir);
  started = [];
  // The runner starts Claude; here it only notes what it was handed and leaves the request running.
  runner = { run: async (r: AgentRequest) => void started.push(await gtm.requests.start(r.id, "claude")) } as unknown as AgentRunner;
});
afterEach(() => gtm.close());

const pin = async (title: string) => {
  const { signal } = await gtm.signal.addSignal({ product: P, kind: "person", title, evidence: title, whyNow: "", sourceUrl: `https://example.com/${encodeURIComponent(title)}`, sourceName: "test", strength: 60 });
  await gtm.truth.linkEvidence(P, CARD, signal.id);
  return signal.id;
};
const setRule = async (find: string) => {
  const a = await gtm.truth.architecture(P);
  await gtm.truth.saveProduction(P, { ...a, nodes: a.nodes.map((n) => (n.id === CARD ? { ...n, find } : n)) });
};

describe("a card's list", () => {
  it("counts the finds pinned to it, and its rows leave a dropped one out of the count but keep it", async () => {
    await pin("Ana runs an agency in Leeds");
    const dropped = await pin("Not an agency");
    await gtm.signal.dismiss([dropped], "Doesn't belong on the list");
    expect((await gtm.lists(P))[CARD]).toMatchObject({ total: 1, week: 1, job: null, last: null });
    expect((await gtm.listRows(P, CARD)).map((r) => [r.title, r.dropped])).toEqual(
      expect.arrayContaining([
        ["Ana runs an agency in Leeds", false],
        ["Not an agency", true],
      ]),
    );
  });

  it("won't turn a job on before the person says what belongs on the list", async () => {
    await expect(gtm.setJob(P, CARD, { on: true, every: "day" })).rejects.toThrow(/what belongs/);
    expect(await listTickOnce(gtm, runner)).toEqual([]);
    expect(started).toHaveLength(0);
  });

  it("runs a job that's on: one request at a time, telling Claude the rule, and again once a day has passed", async () => {
    await setRule("Agency owners in the UK who post about client sign-off");
    await gtm.setJob(P, CARD, { on: true, every: "day" });
    const now = Date.now();
    expect(await listTickOnce(gtm, runner, now)).toEqual([{ product: P, card: CARD, did: "filled" }]);
    expect(started).toHaveLength(1);
    expect(started[0]?.instruction).toContain("Agency owners in the UK who post about client sign-off");
    // Still running: nothing new is filed.
    expect(await listTickOnce(gtm, runner, now + DAY * 2)).toEqual([]);
    const id = started[0]?.id ?? 0;
    await gtm.requests.resolve(id, "Added 3.");
    expect(await listTickOnce(gtm, runner, now + 60_000)).toEqual([]);
    expect(await listTickOnce(gtm, runner, now + DAY + 60_000)).toEqual([{ product: P, card: CARD, did: "filled" }]);
    expect(started).toHaveLength(2);
  });

  it("stops when the person turns it off", async () => {
    await setRule("Agency owners");
    await gtm.setJob(P, CARD, { on: false, every: "week" });
    expect(await listTickOnce(gtm, runner)).toEqual([]);
    expect((await gtm.lists(P))[CARD]?.job).toEqual({ on: false, every: "week" });
  });
});
