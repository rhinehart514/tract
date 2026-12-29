import { describe, expect, it } from "vitest";
import { broughtSays, dayIn, MOST_ITEMS, numberIn, sections, sumsOf, takeApart, tellsOf, thread } from "../src/core/brought.ts";

describe("numbers and days as people write them", () => {
  it.each([["$1,200.50", 1200.5, "$"], ["12%", 12, "%"], ["(300)", -300, undefined], ["-$45", -45, "$"], ["1.2k", 1200, undefined], ["€9", 9, "€"], [".5", 0.5, undefined]] as const)("%s", (s, value, unit) => {
    expect(numberIn(s)).toEqual({ value, ...(unit ? { unit } : {}) });
  });
  it.each(["01234", "call us", "", "$", "10-20", "1,2"])("%s isn't an amount", (s) => expect(numberIn(s)).toBeNull());
  it.each([["2026-12-01", "2026-12-01"], ["12/1/2026", "2026-12-01"], ["31/12/2026", "2026-12-31"], ["Dec 1, 2026", "2026-12-01"], ["1 December 2026", "2026-12-01"], ["2026-12-01T10:00:00Z", "2026-12-01"]])("%s", (s, d) => expect(dayIn(s)).toBe(d));
  it.each(["2026-02-31", "soon", "12"])("%s isn't a day", (s) => expect(dayIn(s)).toBeNull());
});

describe("a spreadsheet", () => {
  const csv = 'Company,Contact,Spend,Signed up,Site,Note\n"Acme, Inc.",Ann,"$1,200",12/1/2026,https://acme.example,"Said ""call me"""\nBeta,Bo,$300,12/3/2026,https://beta.example,"two\nlines"\n';
  it("reads a row's name, money, day and link, with quotes and line breaks kept", () => {
    const b = takeApart(csv, "customers.csv");
    expect(b.shape).toBe("table");
    expect(b.fields).toEqual([{ id: "contact", label: "Contact" }, { id: "spend", label: "Spend", unit: "$" }, { id: "note", label: "Note" }]);
    expect(b.items[0]).toMatchObject({ n: 1, name: "Acme, Inc.", day: "2026-12-01", url: "https://acme.example", values: { contact: "Ann", spend: 1200, note: 'Said "call me"' } });
    expect(b.items[1]?.text).toContain("two\nlines");
    expect(sumsOf(b)).toEqual([{ id: "spend", label: "Spend", unit: "$", n: 2, total: 1500, middle: 750, low: 300, high: 1200 }]);
  });
  it("is the same pasted from a spreadsheet, split by semicolons, or as a markdown table", () => {
    for (const t of ["Name\tVisits\nHome\t12\nPrices\t4", "Name;Visits\nHome;12\nPrices;4", "| Name | Visits |\n|---|---|\n| Home | 12 |\n| Prices | 4 |", '[{"Name":"Home","Visits":12},{"Name":"Prices","Visits":4}]', '{"data":[{"Name":"Home","Visits":12},{"Name":"Prices","Visits":4}]}'])
      expect(takeApart(t, "pages").items.map((i) => [i.name, i.values.visits])).toEqual([["Home", 12], ["Prices", 4]]);
  });
  it("without a row of headings still has a name for each column", () => {
    const b = takeApart("Home,12\nPrices,4\nAbout,1", "x.csv");
    expect(b.items).toHaveLength(3);
    expect(b.fields).toEqual([{ id: "column-2", label: "Column 2" }]);
  });
  it("never lets a column take a name a look uses for something else", () => {
    const b = takeApart("Title,State,Day,From\nA,open,Monday,Web\nB,shut,Friday,Mail", "x.csv");
    expect(b.fields.map((f) => f.id)).toEqual(["state-is", "day-is", "from-is"]);
  });
  it("keeps the first of too many and says so", () => {
    const b = takeApart(`Name,N\n${Array.from({ length: MOST_ITEMS + 10 }, (_, i) => `r${i},${i}`).join("\n")}`, "big.csv");
    expect(b.items).toHaveLength(MOST_ITEMS);
    expect(broughtSays(b)).toBe("The first 5,000 of 5,010 rows.");
  });
});

describe("words", () => {
  it("a document is its headings", () => {
    const b = takeApart("# Plan\nWhy we do it.\n\n## Prices\nStarts at $49 a month.\n", "plan.md");
    expect(b.items.map((i) => [i.name, i.values.price])).toEqual([["Plan", undefined], ["Prices", 49]]);
  });
  it("prose with commas isn't a table, a paragraph at a time", () => {
    const b = takeApart("We asked people, and they said no, mostly.\n\nThen we asked again, and some said yes, at last.", "notes");
    expect(b.shape).toBe("document");
    expect(b.items.map((i) => i.name)).toEqual(["We asked people, and they said no, mostly.", "Then we asked again, and some said yes, at last."]);
  });
  it("a pasted list is one thing a line", () => expect(sections("- mice\n- ants\n- bats\n- rats", "l").items.map((i) => i.name)).toEqual(["mice", "ants", "bats", "rats"]));
  it("a thread keeps who said it, when, and what others made of it", () => {
    const b = thread("Mice", [{ by: "ann", text: "They come in\nby the pipe.", score: 40, day: "2026-12-01" }, { by: "bo", text: "Steel wool.", score: 7 }]);
    expect(b.items[0]).toMatchObject({ name: "They come in by the pipe.", by: "ann", day: "2026-12-01", values: { score: 40 } });
    expect(broughtSays(b)).toBe("2 replies.");
  });
});

describe("what it comes to in one line", () => {
  const item = (n: number, name: string, values: Record<string, string | number>) => ({ n, name, text: name, values });
  it("a sheet's money adds up, a page's prices are a range, and requests name the most wanted", () => {
    expect(tellsOf({ shape: "table", fields: [{ id: "a", label: "Orders" }, { id: "spent", label: "Spent", unit: "$" }], items: [item(1, "Ana", { a: 2, spent: 1200 }), item(2, "Bo", { a: 1, spent: 300 })] })).toBe("2 rows. Spent: $1,500 in all, $750 in the middle.");
    expect(tellsOf({ shape: "table", fields: [{ id: "a", label: "Margin", unit: "%" }], items: [item(1, "Ana", { a: 20 }), item(2, "Bo", { a: 40 })] })).toBe("2 rows. Margin: 30% in the middle.");
    expect(tellsOf({ shape: "page", fields: [{ id: "price", label: "First price", unit: "$" }], items: [item(1, "Free", {}), item(2, "Pro", { price: 29 }), item(3, "Max", { price: 199 })] })).toBe("3 parts, prices from $29 to $199.");
    expect(tellsOf({ shape: "issues", fields: [{ id: "votes", label: "Votes" }], items: [item(1, "Dark mode", { votes: 4 }), item(2, "Offline", { votes: 90 })] })).toBe("2 requests. Most wanted: Offline (90).");
    expect(tellsOf({ shape: "thread", fields: [{ id: "score", label: "Points" }], items: [item(1, "The post", { score: 500 }), item(2, "Too dear", { score: 12 })] })).toBe("2 replies. Most agreed with: Too dear (12).");
  });
});
