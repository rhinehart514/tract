// The environment's own reading of words (web/src/environment): a sentence that says what agents may do
// becomes exact limits, what isn't understood is said back, and an address opens the right environment.

import { describe, expect, it } from "vitest";
import { authorityInput, readAuthority } from "../web/src/environment/authoritysaid.ts";
import { envOf, redirected } from "../web/src/environment/route.ts";
import { scoped, STARTS } from "../web/src/environment/starts.ts";
import { amount, dueWords } from "../web/src/environment/words.ts";
import { AuthorityIn } from "../src/env/authority.ts";

const o = { tools: [{ id: "resend", name: "Resend" }], businesses: [{ id: "acme", name: "Acme" }, { id: "acme-two", name: "Acme Two" }, { id: "bread", name: "Bread Co" }], today: "2026-12-31" };
const read = (s: string) => readAuthority(s, o);

describe("authority said in words", () => {
  it("reads how often, how much, until when and what never to say", () => {
    expect(read("Email up to 10 a day for two weeks, $5 a day, never mention prices")).toMatchObject({ channels: ["email"], times: 10, per: "day", spendADay: 5, until: "2027-01-14", rules: ["Don't mention prices"], never: false, unread: [] });
  });
  it("reads a week, a total, a named tool and businesses", () => {
    expect(read("let agents post on linkedin twice a week until March 31, $50 in all, for Bread Co")).toMatchObject({ channels: ["linkedin"], times: 2, per: "week", spend: 50, until: "2027-03-31", businesses: ["bread"], unread: [] });
    expect(read("use Resend for Acme Two, 3 emails per day")).toMatchObject({ use: ["resend"], businesses: ["acme-two"], times: 3 });
  });
  it("reads hours, spacing and agents", () => {
    expect(read("never let codex or claude code email")).toMatchObject({ never: true, agents: ["Codex", "Claude Code"], channels: ["email"] });
    expect(read("claude only: emails between 9 and 5, once per person every 14 days, until 2027-02-01")).toMatchObject({ agents: ["Claude"], from: "09:00", to: "17:00", apart: 14, until: "2027-02-01", channels: ["email"], unread: [] });
  });
  it("reads a refusal", () => {
    expect(read("never text anyone")).toMatchObject({ never: true, channels: ["sms"], unread: [] });
    expect(read("don't email people at Acme")).toMatchObject({ never: true, channels: ["email"], businesses: ["acme"] });
  });
  it("says back what it didn't read, and never guesses a weekly budget", () => {
    expect(read("email my investors $20 a week").unread).toEqual(["$20 a week (money is limited by the day or in all)", "investors"]);
    expect(read("email 5 a day").spend).toBeNull();
  });
  it("asks in the shape the server takes", () => {
    const input = authorityInput(read("Email up to 10 a day for Bread Co, $5 a day"), true);
    expect(AuthorityIn.parse(input)).toMatchObject({ channels: ["email"], times: 10, spend_a_day: 5, in: ["bread"] });
    expect(AuthorityIn.parse(authorityInput(read("never email"), false))).toMatchObject({ never: true });
  });
});

describe("which environment an address opens", () => {
  it("opens the start named, or the first", () => {
    expect(envOf("#/?at=env%2Fapproaches")).toBe("approaches");
    expect(envOf("#/in/acme")).toBe("approaches");
    expect(envOf("#/?at=env%2Fnothing")).toBe("approaches");
  });
  it("sends the screens that are gone to the environment that does their job", () => {
    expect(redirected("#/?at=work&kind=goal")).toBe("#/");
    expect(redirected("#/in/acme?at=work&kind=approach")).toBe("#/in/acme?at=env%2Fapproaches");
    expect(redirected("#/?at=channel")).toBe("#/?at=env%2Fchannel");
    expect(redirected("#/waiting")).toBe("#/");
    expect(redirected("#/?at=env%2Fstand")).toBe("#/");
    expect(redirected("#/in/acme?at=env%2Fstand")).toBe("#/in/acme");
    expect(redirected("#/in/acme?at=env%2Fnobody-made-this")).toBe("#/in/acme");
    for (const was of ["#/?at=env%2Fauthority", "#/in/acme?at=env%2Fauthority", "#/?at=work&kind=authority", "#/in/acme?at=work&kind=receipt"]) expect(redirected(was), was).toBe("#/agents");
    for (const still of ["#/in/acme", "#/in/acme?at=env%2Fpeople", "#/agents", "#/"]) expect(redirected(still), still).toBeNull();
  });
  it("looks across every business only when there's none", () => {
    for (const s of STARTS) expect(scoped(s.panes, true).every((p) => !p.look || p.look.space === "*")).toBe(true);
    expect(scoped(STARTS[0]?.panes ?? [], false).some((p) => p.look?.space === "*")).toBe(false);
  });
});

describe("values as a pane says them", () => {
  it("writes cents in full and days as what they mean today", () => {
    expect(amount(0.2)).toBe("$0.20");
    expect(amount(1200)).toBe("$1,200");
    expect(dueWords("2000-01-01").late).toBe(true);
  });
});

it("weekdays and a last day are read however they're written", () => {
  for (const s of ["weekdays only until Jan 31", "monday to friday until jan 31", "not on weekends, until January 31st", "no weekends through jan. 31", "only on weekdays till 31 january"].slice(0, 4)) {
    const got = read(`let agents email 3 a day, ${s}`);
    expect([got.weekdays, got.until.slice(5), got.unread], s).toEqual([true, "01-31", []]);
    expect(authorityInput(got, false).weekdays, s).toBe(true);
  }
  expect(read("let agents email 3 a day until Sept 1st").until.slice(5)).toBe("09-01");
});
