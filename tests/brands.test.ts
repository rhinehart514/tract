import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { brandAt, BRAND_IDS, brandName, brandOf, brandsIn, brandsOn, onceEach, uses } from "../src/core/brands.ts";
import { builtFrom, missingFrom, toolsOf, type Sign } from "../src/core/found.ts";

const FILES = join(import.meta.dirname, "../web/src/logos/files");

describe("which tool it is", () => {
  it.each([
    ["stripe", ["Stripe", "stripe", "stripe-mcp", "The Stripe API", "Stripe account", "https://buy.stripe.com/abc", "dashboard.stripe.com"]],
    ["reddit", ["Reddit", "reddit.com/r/webdev", "https://old.reddit.com/r/webdev/comments/1", "www.reddit.com", "redd.it/abc", "reddit.com/asked"]],
    ["x", ["X", "Twitter", "x.com", "https://twitter.com/someone", "https://x.com/intent/post?text=hi"]],
    ["hacker-news", ["Hacker News", "hacker-news", "HN", "Show HN", "https://news.ycombinator.com/item?id=1"]],
    ["gmail", ["Gmail", "claude.ai Gmail", "gmail", "https://mail.google.com/mail/u/0", "Gmail connector"]],
    ["claude-code", ["Claude Code", "claude-code", "claude code", "CLAUDE CODE", "Claude-Code"]],
    ["vercel", ["Vercel", "Vercel Analytics", "pantry.vercel.app", "https://vercel.com/new", "vercel mcp"]],
    ["google-sheets", ["Google Sheets", "google-sheets", "google_sheets", "sheets.google.com", "Google Sheets connector"]],
  ])("%s, however it's written", (id, ways) => {
    for (const w of ways) expect(brandOf(w), w).toBe(id);
  });
  it("leaves what it doesn't know alone", () => {
    for (const w of ["", "Nodemailer", "A database", "stripes", "notstripe.com", "stripe.com.evil.example", "mystripe", "pantry.app", "next.config", "Tract", "you", "constructor", "__proto__", "1.5"]) expect(brandOf(w), w).toBeNull();
    expect(brandAt("https://evil.example/stripe.com")).toBeNull();
    expect(brandAt("someone@gmail.com")).toBe("gmail");
  });
  it("finds the ones a sentence names, in order, once each", () => {
    expect(brandsIn("Answer people on Reddit, then post it on Threads and in r/webdev")).toEqual(["reddit", "threads"]);
    expect(brandsIn("Show HN, a LinkedIn post and https://www.producthunt.com/posts/x")).toEqual(["hacker-news", "linkedin", "product-hunt"]);
    expect(brandsIn("Paid through Square, sent with Resend")).toEqual(["square", "resend"]);
    expect(brandsIn("Google Search Console shows clicks from Google")).toEqual(["search-console", "google"]);
    expect(brandsIn("buy me a coffee, on buymeacoffee.com/me")).toEqual(["buy-me-a-coffee"]);
  });
  it("never takes an everyday word for a name", () => {
    for (const s of ["Resend the letter to whoever went quiet", "On square tiles", "Render the page in linear order", "From medium to large", "Pull the threads together", "To Xan X. about it later", "the clerk at the counter", "It should fly", "Talk to Square One Bakery", "A plausible reason", "Turn the cursor on", "on slack days"]) expect(brandsIn(s), s).toEqual([]);
  });
  it("knows a box by where what starts it comes from, before its words", () => {
    expect(brandsOn({ title: "Someone asks", sort: "reddit.com/asked" })).toEqual(["reddit"]);
    expect(brandsOn({ title: "Someone asks", sort: "asked" })).toEqual([]);
    expect(brandsOn({ title: "Writer", job: "Reply on LinkedIn" })).toEqual(["linkedin"]);
  });
});

describe("the logos", () => {
  it("has one for every brand, and none that's nobody's", () => {
    expect(readdirSync(FILES).map((f) => f.replace(".svg", "")).sort()).toEqual([...BRAND_IDS].sort());
  });
  it("only draws: nothing runs and nothing is fetched", () => {
    for (const id of BRAND_IDS) {
      const svg = readFileSync(join(FILES, `${id}.svg`), "utf8");
      expect(svg.startsWith("<svg"), id).toBe(true);
      expect(/<script|<foreignObject|<image|\son\w+=|javascript:|(?:href|src)\s*=\s*["'](?!#)|url\(\s*["']?https?:|@import/i.test(svg), id).toBe(false);
    }
  });
  it("says where each came from", () => {
    const from = readFileSync(join(FILES, "../SOURCES.md"), "utf8");
    for (const id of BRAND_IDS) expect(from, id).toContain(`| ${brandName(id)} | https://`);
    expect(existsSync(join(FILES, "../SOURCES.md"))).toBe(true);
  });
});

describe("what a project is built with", () => {
  const signs: Sign[] = [
    { is: "live", what: "pantry.app", from: "layout.tsx", on: "Vercel" },
    { is: "price", what: "$9/month", from: "pricing.tsx" },
    { is: "pays", what: "Stripe", from: "package.json" },
    { is: "accounts", what: "a database", from: "package.json" },
  ];
  it("lists its tools with the file that says so, and never a price or its own address", () => {
    expect(toolsOf(signs).map((t) => [t.name, t.brand, t.does, t.from, t.read])).toEqual([
      ["Vercel", "vercel", "Hosts it", "layout.tsx", false],
      ["Stripe", "stripe", "Takes payment", "package.json", false],
      ["Database", null, "Keeps people", "package.json", false],
    ]);
    expect(toolsOf([{ is: "live", what: "pantry.app", from: "CNAME" }])).toEqual([]);
    expect(builtFrom({ signs, missing: missingFrom(signs, "web") }).has).toHaveLength(3);
  });
  it("is one tool however many times it's named, and what was read from stands", () => {
    expect(onceEach([uses("Stripe", "Takes payment", "package.json"), uses("stripe", "Takes payment", "4 payments", true), uses("Resend", "Sends email", "package.json")]).map((u) => [u.brand, u.read])).toEqual([["stripe", true], ["resend", false]]);
  });
});
