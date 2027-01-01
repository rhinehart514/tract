// The classes of sentence the reader got wrong, each said several ways: something left out, shorthand
// and slips, two things laid against each other, a period being planned (docs/adr/0055).

import { describe, expect, it } from "vitest";
import { readPanes } from "../src/core/panesaid.ts";

const BUSINESSES = [{ space: "atlas-bakery", name: "Atlas Bakery" }, { space: "river-clinic", name: "River Clinic" }];
const read = (s: string): string => {
  const got = readPanes(s, BUSINESSES);
  return !got ? "no place" : got.refuses ? "refused" : got.panes.map((p) => [p.kind, ...p.tags].join(" ")).join(" | ");
};
const each = (name: string, want: string, ways: string[]) =>
  describe(name, () => it.each(ways)("%s", (s) => expect(read(s)).toBe(want)));

each("leaving out the paused", "goal !state:paused", ["show goals but hide paused ones", "goals without the paused ones", "objectives that aren't paused", "all goals except paused", "goals excluding anything paused", "objectives, not the paused ones", "goals other than the paused ones"]);
each("leaving out the done", "goal !state:done", ["show all goals except done", "show objectives excluding the done ones", "objectives not done", "Kanban of objectives but only the done ones, no wait, not done ones", "everything done hidden? no: goals but not the finished ones", "objectives, leaving out anything finished"]);
each("who hasn't paid", "person !paid", ["everyone but the ones who paid", "people except those who paid", "people who haven't paid", "contacts, not the ones that paid", "leads without the paying ones"]);
each("who replied, by leaving out the quiet", "person replied", ["hide the ones that havent heard anything", "people, excluding the silent ones", "leave out people who never replied", "everyone except the ones who haven't answered", "people but not the ones with no reply"]);
each("both ways of one thing", "person paid | person !paid", ["paid and unpaid people", "people who paid and people who haven't"]);
each("short and slipped", "goal late", ["overdue objectives pls", "my overdue objectives, quickly", "overdue objectvies", "overdue objs rn", "shwo me late goals", "ovredue goals thx"]);
each("money both ways this quarter", "money way:in when:quarter | money way:out when:quarter", ["money in vs money out this qtr", "money coming in against money going out, this quarter", "revenue versus spend this quarter"]);
each("gone quiet", "person !replied", ["relationships that went quiet", "contacts gone silent", "leads that have gone cold", "people who went dark", "show me who's gone quiet"]);
each("laid against each other, however it starts", "goal | money way:in", ["what's coming in against what it's for, with the money", "what's coming in beside what we're aiming for", "what came in next to my objectives", "revenue against targets", "what's our revenue next to the goals"]);
each("chasing", "person replied | copy", ["chasing people who replied", "my follow-ups for people who replied", "who replied, and what did we send them", "people who wrote back with what we sent them", "chase the people who answered"]);
each("trouble and aims are looked into, not listed", "no place", ["why did revenue fall", "our traffic dropped last week", "get more customers", "sales are down this month", "we need more visitors"]);

describe("a period being planned", () => {
  it.each(["plan next quarter across my businesses: goals, money, and what to do each month", "plan next quarter for all my companies, month by month: objectives and budgets", "planning next quarter across everything: targets and spend by month"])("%s", (s) => {
    const got = readPanes(s, BUSINESSES);
    expect(got?.on).toBe("*");
    expect(got?.panes[0]).toMatchObject({ kind: "goal", as: "timeline", span: "@nextquarter", group: "business" });
    expect(got?.panes[0]?.where).toEqual([]);
    expect(got?.panes.some((p) => p.kind === "money")).toBe(true);
  });
});

it("never applies what it couldn't turn around", () => {
  expect(read("objectives without money")).toBe("refused");
});

describe("more ways of saying a condition or a kind", () => {
  const spec = (s: string) => readPanes(s)?.panes.map((p) => `${p.kind}:${p.where.map((w) => `${w.field}=${w.is ?? ""}${w.over ?? ""}`).join(",")}`);
  const kinds = (s: string) => readPanes(s)?.panes.map((p) => p.kind);
  it("drafts not out yet", () => {
    for (const s of ["drafts that haven't gone out", "emails that have not been sent", "drafts never sent", "emails waiting to be approved", "drafts that need approval", "messages not yet gone out"]) expect(spec(s), s).toEqual(["copy:state=draft"]);
  });
  it("came to something", () => {
    for (const s of ["approaches that got a payment", "approaches that got paid", "approaches which have gotten payments", "experiments that got paid", "ideas that got a payment"]) expect(spec(s), s).toEqual(["approach:paid=yes"]);
    for (const s of ["approaches that got a reply", "approaches that got an answer", "experiments that got replies", "ideas that got a response", "bets that got answers"]) expect(spec(s), s).toEqual(["approach:heard=yes"]);
  });
  it("due next week", () => {
    for (const s of ["goals due next week", "objectives for next week", "next week's targets", "show me goals due next week", "milestones due next week"]) expect(spec(s)?.[0], s).toContain("due=@nextweek-1");
  });
  it("authority, outside and waiting, by other names", () => {
    for (const s of ["who can act without me", "what can happen without me", "what may send without asking", "what can run on its own"]) expect(kinds(s), s).toEqual(["authority"]);
    for (const s of ["things we did outside this month", "what we sent outside", "stuff agents did outside", "what went outside", "things i did out there"]) expect(kinds(s), s).toEqual(["receipt"]);
    for (const s of ["stuff that needs my ok", "things waiting on my approval", "what needs my sign-off", "anything that is waiting for my yes", "everything needing my approval".replace("needing", "that needs")]) expect(kinds(s), s).toEqual(["waiting"]);
  });
  it("who gets what, and what's been looked into", () => {
    for (const s of ["who gets what", "how the budget is split", "show me how everything is shared out", "what each approach gets", "allocations", "how resources are allocated"]) expect(kinds(s)?.[0], s).toBe("share");
    for (const s of ["what's been looked into", "what we already know", "everything agents researched", "show our research", "open questions", "what agents found out", "what is still uncertain"]) expect(kinds(s), s).toEqual(["research"]);
    expect(kinds("show research and quotes")).toEqual(["evidence"]);
  });
  it("still being tried", () => {
    for (const s of ["approaches i'm still testing", "experiments we're testing", "approaches still being tried", "ideas we are still trying", "approaches i am testing"]) expect(spec(s), s).toEqual(["approach:state=going"]);
  });
  it("refuses to delete, or to filter by what's missing, and says so", () => {
    for (const s of ["delete all my objectives", "please erase the old drafts", "wipe my approaches", "get rid of done goals", "remove all paused objectives", "objectives with no money set", "goals without a due date", "targets that have no budget", "objectives missing a deadline", "goals with no owner"]) expect(readPanes(s)?.refuses, s).toMatch(/^Nothing was/);
  });
});

it("reads a paid invoice as money in, and says it can't tell who was never written to", () => {
  for (const s of ["invoices paid in q4", "paid invoices", "paid invoices this month", "invoices that were paid", "invoices that have been paid last month"]) expect(readPanes(s)?.panes.map((p) => `${p.kind}:${p.tags[0]}`), s).toEqual(["money:way:in"]);
  for (const s of ["leads we never contacted", "people we haven't written to", "contacts not yet emailed", "prospects we never reached out to", "customers we have yet to message", "people never messaged"]) expect(readPanes(s)?.refuses, s).toMatch(/never having been written to/);
});

it("still refuses a delete said with a word in front", () => {
  for (const s of ["oops delete all my objectives", "ok, delete my approaches", "now erase the drafts", "can you just delete paused goals", "please, wipe my objectives"]) expect(readPanes(s)?.refuses, s).toMatch(/^Nothing was deleted/);
});
