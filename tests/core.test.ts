import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { CHANNEL_DEFS } from "../src/channels/index.ts";
import { openDb } from "../src/core/db.ts";
import { lintMessage, unbackedFigures } from "../src/core/lint.ts";
import { Gtm } from "../src/core/service.ts";
import { loadTruth, parseClaims } from "../src/core/truth.ts";
import { buildServer } from "../src/mcp/server.ts";
import { scoreFit } from "../src/sources/find.ts";

const EXAMPLE = fileURLToPath(new URL("../examples/strelva", import.meta.url));

const copyProduct = (slug: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `gtm-${slug}-`));
  cpSync(EXAMPLE, dir, { recursive: true });
  const p = join(dir, "gtm", "gtm.md");
  writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", `product: ${slug}`));
  return dir;
};

let gtm: Gtm;
let dirA: string;

beforeEach(() => {
  gtm = new Gtm(openDb(":memory:"));
  dirA = copyProduct("alpha");
  gtm.register(dirA);
  gtm.register(copyProduct("beta"));
});

const sig = (product: string, url: string, email?: string) =>
  gtm.addSignal({ product, title: "Agency post", sourceUrl: url, entity: { name: "Dana", email, url: email ? undefined : `${url}#who` } }).signal;

const emailMove = (product: string, email: string, url: string) => {
  const d = gtm.createMove([sig(product, url, email).id], "email");
  gtm.saveMove(d.move.id, { to: email, subject: "client repos", body: "Dana, saw your post about client repos. Would owner approval help you?" });
  return d.move.id;
};

describe("truth files", () => {
  it("parses the example and versions it", () => {
    const t = loadTruth(EXAMPLE);
    expect(t.product).toBe("strelva");
    expect(t.pillars).toHaveLength(3);
    expect(t.plays.map((p) => [p.id, p.move])).toEqual([
      ["agency-agents", "email"],
      ["registry", "listing"],
    ]);
    expect(t.version).toMatch(/^[0-9a-f]{8}$/);
  });

  it("marks open signals stale when gtm/ changes", () => {
    const s = sig("alpha", "https://e.example/1");
    expect(gtm.signalDetail(s.id).stale).toBe(false);
    writeFileSync(join(dirA, "gtm", "claims.md"), "- price: $20/site (source: plans.ts)\n");
    expect(gtm.signalDetail(s.id).stale).toBe(true);
  });

  it("reads claim lines", () => {
    expect(parseClaims("- price: $20/site (source: src/plans.ts)\nnot a claim")).toEqual([{ key: "price", text: "$20/site", source: "src/plans.ts" }]);
  });
});

describe("checks", () => {
  it("flags figures that no claim backs", () => {
    expect(unbackedFigures("It costs $30/site for 40 agencies", ["$20/site"])).toEqual(["$30/site", "40"]);
  });

  it("passes a short, single-ask email and fails a long, linked one", () => {
    expect(lintMessage("client repos", "Dana, saw your post. Would owner approval help you?", { claimTexts: [], avoid: [], firstTouch: true }).every((c) => c.ok)).toBe(true);
    const failed = lintMessage("FREE offer", `${"word ".repeat(120)} 50% off at https://x.com? Really?`, { claimTexts: [], avoid: [], firstTouch: true })
      .filter((c) => !c.ok)
      .map((c) => c.id);
    expect(failed).toEqual(expect.arrayContaining(["words", "asks", "links", "subject", "claims"]));
  });

  it("applies each channel's own checks", () => {
    const ctx = { claimTexts: [], avoid: [], firstTouch: true };
    expect(CHANNEL_DEFS.post.checks({ to: "", subject: "", title: "", body: "x".repeat(300) }, ctx).find((c) => c.id === "length")?.ok).toBe(false);
    expect(CHANNEL_DEFS.page.checks({ to: "", subject: "", title: "", body: "short" }, ctx).find((c) => c.id === "length")?.ok).toBe(false);
  });
});

describe("moves", () => {
  it("drops approval when the text changes after approving", () => {
    const id = emailMove("alpha", "dana@lakeview.example", "https://e.example/1");
    gtm.approve(id);
    expect(gtm.move(id).status).toBe("approved");
    gtm.saveMove(id, { body: "Changed. Would owner approval help?" });
    expect(gtm.move(id).status).toBe("draft");
    expect(() => gtm.delivered(id)).toThrow(/Approve/);
  });

  it("blocks unbacked claims at approval", () => {
    const d = gtm.createMove([sig("alpha", "https://e.example/2", "d@x.example").id], "email");
    gtm.saveMove(d.move.id, { to: "d@x.example", subject: "repos", body: "We serve 400 agencies. Want in?" });
    expect(() => gtm.approve(d.move.id)).toThrow(/Unbacked figures: 400/);
  });

  it("caps one email a week per person across every product", () => {
    const a = emailMove("alpha", "dana@lakeview.example", "https://e.example/a");
    gtm.approve(a);
    gtm.delivered(a);
    const b = emailMove("beta", "DANA@lakeview.example", "https://e.example/b");
    expect(() => gtm.approve(b)).toThrow(/already got an email/);
  });

  it("answers every signal a delivered move covers", () => {
    const ids = ["1", "2", "3"].map((x) => sig("alpha", `https://e.example/m${x}`).id);
    const d = gtm.createMove(ids, "post");
    gtm.saveMove(d.move.id, { body: "Three agency owners said the same thing this week: handing client sites to an agent feels unsafe." });
    gtm.approve(d.move.id);
    gtm.delivered(d.move.id);
    expect(ids.map((i) => gtm.signal(i).status)).toEqual(["answered", "answered", "answered"]);
  });

  it("refuses a move across products", () => {
    expect(() => gtm.createMove([sig("alpha", "https://e.example/x").id, sig("beta", "https://e.example/y").id], "post")).toThrow(/one product/);
  });

  it("writes an approved page to the product's gtm/outbox", () => {
    const d = gtm.createMove([sig("alpha", "https://e.example/p").id], "page");
    gtm.saveMove(d.move.id, { title: "Can an agent edit client sites safely", body: "word ".repeat(160) });
    gtm.approve(d.move.id);
    gtm.delivered(d.move.id);
    expect(existsSync(join(dirA, "gtm", "outbox", "can-an-agent-edit-client-sites-safely.md"))).toBe(true);
  });
});

describe("learning from clicks", () => {
  it("proposes a rule after the same dismissal reason three times, and accepting writes voice.md", () => {
    const ids = ["1", "2", "3"].map((x) => sig("alpha", `https://e.example/n${x}`).id);
    gtm.dismiss(ids, "Not our buyer");
    const rule = gtm.state().rules[0];
    expect(rule?.text).toMatch(/Not our buyer/);
    gtm.decideRule(rule?.id ?? 0, "accepted");
    expect(readFileSync(join(dirA, "gtm", "voice.md"), "utf8")).toMatch(/Not our buyer/);
  });
});

describe("scoring", () => {
  it("rates relevance to the buyer and drops disqualified matches", () => {
    const t = loadTruth(EXAMPLE);
    const play = t.plays[0] ?? { trigger: "" };
    const fit = scoreFit("Our agency runs client sites from repos and we use Claude Code on care plans", t, play);
    expect(fit).toBeGreaterThan(60);
    expect(scoreFit("New grad internships 2027 list", t, play)).toBeLessThan(40);
    expect(scoreFit("Agency moving client sites to Wix templates", t, play)).toBeLessThan(fit);
  });
});

describe("migration", () => {
  it("moves a v0 database (cards, people, drafts) to signals, entities and moves", () => {
    const path = join(mkdtempSync(join(tmpdir(), "gtm-v0-")), "v0.db");
    const old = new DatabaseSync(path);
    old.exec(`
      create table products (id text primary key, name text not null, dir text not null, truth_version text not null);
      create table people (id integer primary key, name text not null, email text unique, org text, url text, owner_product text not null);
      create table cards (id integer primary key, product text not null, kind text not null, lane text not null, title text not null, summary text not null default '', why_now text not null default '', source_url text, source_name text not null default 'manual', play text, fit integer not null default 50, urgency integer not null default 50, person_id integer, truth_version text not null, created_at text not null default (datetime('now')), updated_at text not null default (datetime('now')));
      create table drafts (card_id integer primary key, recipient text not null default '', subject text not null default '', body text not null default '', approved_hash text, approved_at text, sent_at text);
      create table notes (id integer primary key, card_id integer not null, author text not null, kind text not null, body text not null, created_at text not null default (datetime('now')));
      create table events (id integer primary key, card_id integer, product text not null, action text not null, reason text, created_at text not null default (datetime('now')));
      create table touches (id integer primary key, person_id integer not null, product text not null, card_id integer, sent_at text not null default (datetime('now')));
      insert into products values ('alpha', 'Alpha', '${dirA}', 'x');
      insert into people values (1, 'Dana', 'dana@x.example', null, null, 'alpha');
      insert into cards (id, product, kind, lane, title, source_url, person_id, truth_version) values (1, 'alpha', 'signal', 'sent', 'Post', 'https://e.example/v0', 1, 'x'), (2, 'alpha', 'surface', 'found', 'Registry', null, null, 'x');
      insert into drafts values (1, 'dana@x.example', 'hi', 'Hello?', 'h', 't', 't');
      insert into touches (person_id, product, card_id) values (1, 'alpha', 1);
      insert into events (card_id, product, action) values (1, 'alpha', 'sent');
    `);
    old.close();
    const g = new Gtm(openDb(path));
    const st = g.state();
    expect(st.signals.map((x) => [x.id, x.kind, x.status])).toEqual(
      expect.arrayContaining([
        [1, "person", "answered"],
        [2, "surface", "open"],
      ]),
    );
    expect(st.entities[0]?.email).toBe("dana@x.example");
    expect(st.moves[0]).toMatchObject({ channel: "email", status: "sent", signalIds: [1] });
    expect(g.signalDetail(1).history).toHaveLength(1);
  });
});

describe("mcp", () => {
  it("gives agents no tool that approves or delivers", () => {
    const names = Object.keys((buildServer(gtm) as unknown as { _registeredTools: Record<string, unknown> })._registeredTools ?? {});
    expect(names.length).toBeGreaterThan(8);
    expect(names.some((n) => /approve|send|sent|deliver/.test(n))).toBe(false);
  });
});
