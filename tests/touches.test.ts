// What a typed change is about, however it's said (src/core/touches.ts).
import { describe, expect, it } from "vitest";
import { NO_WORDS } from "../src/core/pagewords.ts";
import type { Piece, Sort } from "../src/core/picture.ts";
import { touchesOf } from "../src/core/touches.ts";

const piece = (key: string, name: string, is: Sort, on: string[] = [], more: Partial<Piece> = {}): Piece => ({ key, name, is, at: [], code: [], on, ...more });
const PIECES = [
  piece("home", "Home", "page", [], { at: ["/"], page: { count: 1, words: { ...NO_WORDS, head: "Requests handled the day they arrive", button: "Start a request" } } }),
  piece("order", "Orders", "page", ["data:order", "code:email"], { at: ["/orders", "/orders/[id]"] }),
  piece("member", "Members", "page", ["data:member"], { at: ["/members"], page: { count: 1, words: { ...NO_WORDS, price: "$85" } } }),
  piece("billing", "Billing", "page", ["service:Stripe"], { at: ["/billing"] }),
  piece("sign-in", "Sign in", "page", [], { at: ["/login"] }),
  piece("code:email", "Email", "code", ["service:Resend"]),
  piece("data:order", "Order", "data"),
  piece("data:member", "Member", "data"),
  piece("service:Stripe", "Stripe", "service"),
];
const on = (text: string) => touchesOf(text, PIECES).on.map((p) => p.key);

describe("which parts a sentence touches", () => {
  it("finds billing however a price is said", () => {
    for (const t of ["charge $95 a request", "raise the price to 95", "make checkout simpler", "add a yearly plan", "let people pay by invoice"]) expect(on(t), t).toContain("billing");
  });
  it("finds the front page however it's called", () => {
    for (const t of ["rewrite the home page", "the front page is too long", "shorter hero", "landing page needs a photo", "change “Start a request” to “Begin one”"]) expect(on(t)[0], t).toBe("home");
  });
  it("finds signing in however it's said", () => {
    for (const t of ["fix login", "let people sign in with Google", "logging in takes two tries", "sign-up is slow", "add password reset"]) expect(on(t), t).toContain("sign-in");
  });
  it("finds a part by its name or its address", () => {
    for (const t of ["orders load slowly", "sort /orders by date", "show the order number"]) expect(on(t), t).toContain("order");
  });
  it("says what stands on what's touched, and never the same part twice", () => {
    const t = touchesOf("the email should say the pickup time", PIECES);
    expect(t.on.map((p) => p.key)).toEqual(["code:email"]);
    expect(t.may.map((p) => p.key)).toEqual(["order"]);
  });
  it("places nothing it can't", () => {
    for (const t of ["", "make it better", "something feels off", "translate everything to French"]) expect(on(t), t).toEqual([]);
  });
});
