// Numbers and proof for the Strelva fixture, for the gallery (#/dev) and the e2e store only. Nothing
// here is reachable from a real product: no server code imports it. The e2e seeds it through
// gtm.readings.record, record_outcome and record_price, the way an agent with read-only tools would;
// the gallery builds its number and fact cards from it.
// Pure data, no Node: the web app imports it too.

import type { StripePrice } from "../../../src/core/stripe.ts";

// One tool's number on a card, oldest value first: each value is one reading.
export interface FixtureReading {
  nodeId: string;
  label: string;
  period: string;
  source: string;
  values: number[];
}

// A result by ref for a piece of copy.
export interface FixtureResult {
  ref: string;
  kind: "visit" | "signup" | "payment" | "reply";
  value: number;
  currency?: string;
  observed_at: string;
  source: string;
  source_ref: string;
}

export const READINGS: FixtureReading[] = [
  // Rising: the check tool's visits, week on week.
  { nodeId: "website-check", label: "visits", period: "this week", source: "Vercel", values: [120, 138, 131, 164, 190, 214, 236, 262, 301, 344] },
  // Falling: sign-ups from the waitlist page.
  { nodeId: "waitlist", label: "sign-ups", period: "this week", source: "PostHog", values: [41, 38, 36, 33, 29, 27, 22] },
  // Flat: replies to the guides.
  { nodeId: "guides", label: "readers", period: "this week", source: "PostHog", values: [58, 58, 58, 58, 58] },
];

// A post that went out with its ref, and what came back for it.
export const COPY = { id: "launch-post", card: "home", kind: "post" as const, title: "Launch note", body: "Client sites, checked before they break: https://strelva.com/check?ref=launch-post" };
export const RESULTS: FixtureResult[] = [
  { ref: "launch-post", kind: "visit", value: 64, observed_at: "2026-12-01", source: "PostHog", source_ref: "PostHog:visit:launch-post:2026-12-01" },
  { ref: "launch-post", kind: "visit", value: 81, observed_at: "2026-12-02", source: "PostHog", source_ref: "PostHog:visit:launch-post:2026-12-02" },
  { ref: "launch-post", kind: "signup", value: 9, observed_at: "2026-12-02", source: "PostHog", source_ref: "PostHog:signup:launch-post:2026-12-02" },
];

// The page a route fact rests on, and the Stripe price a pricing fact rests on.
export const PRICING_PAGE = { file: "app/(site)/pricing/page.tsx", text: 'export default function Pricing() {\n  return <h1>Pilot pricing, set with you</h1>;\n}\n' };
export const PRICE: StripePrice = { price: "price_1StrelvaPilot", amount: 4900, currency: "usd", interval: "month", count: 1, active: true };
