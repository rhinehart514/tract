// Gallery states for the lens cards of track B: copy in each real frame, within its limits and over them,
// a value card at rest and while it's typed in (the ripple live in the copy beside it), and a proposal's
// ripple as the Inbox shows it. Fixture words only: none of this is reachable from a real product.

import type { ReactNode } from "react";
import { countedFit, type CopyCard, type NamedCard } from "@core/cards.ts";
import { FRAME_SPECS, FRAMES, type FrameId } from "@core/distribution.ts";
import { ripple, type RippleInput } from "@core/ripple.ts";
import type { OfferLines } from "@core/offers.ts";
import { CopyFace } from "../story/lens/Copy";
import { NamedFace } from "../story/lens/Named";
import { RippleReview } from "../story/lens/RippleReview";
import { RippleValue, type RippleState } from "../story/lens/ripple";

type Words = { title: string; body: string };
const WITHIN: Record<FrameId, Words> = {
  "hero-desktop": { title: "Your agent builds it. Your client says yes.", body: "Strelva sits between your agent and each client's tools.\n- The owner says yes to the exact version\n- Strelva checks it is live\n- Undo on every change" },
  "hero-mobile": { title: "Your agent builds it. Your client says yes.", body: "Strelva sits between your agent and each client's tools.\n- The owner's yes\n- The live check\n- Undo on every change" },
  "email-inbox": { title: "A yes for every client change", body: "Nothing goes live without the owner's yes on the exact version they saw." },
  "email-open": { title: "A yes for every client change", body: "Hi Ana,\n\nNothing goes live without the owner's yes on the exact version they saw. Want to try it on one client site?\n\nJacob" },
  "x-post": { title: "", body: "Your agent builds the change. Your client says yes to the exact version. Strelva checks it's live, and keeps an undo." },
  "bluesky-post": { title: "", body: "Your agent builds the change. Your client says yes to the exact version. Strelva checks it's live, and keeps an undo." },
  "linkedin-post": { title: "", body: "Every week our clients ask for the same small things: new hours, a new photo, a holiday notice. Each one is quick to make and slow to get a yes on.\n\nStrelva puts the owner's yes on the exact version, checks it's live, and keeps an undo." },
  "reddit-post": { title: "Home services: how do you handle \"add a service area\" requests?", body: "The asks are always small: a service area, the seasonal promo, a phone number. The owner's yes is the slow part.\n\nHow do you handle it today?" },
  "video-script": { title: "Change the hours? The owner's yes is the slow part.", body: "- The ask: change the hours and swap the menu\n- The slow part: the owner's yes\n- With Strelva: the owner says yes to the exact version\nThe link: strelva.com" },
  listing: { title: "Strelva", body: "The owner's yes for every change your agent makes\nStrelva sits between your agent and each client's tools: the owner's yes, the live check and undo on every change." },
  "search-result": { title: "Strelva: the owner's yes for every agent change", body: "Strelva sits between your agent and each client's tools: the owner's yes, the live check and undo on every change." },
  "link-card": { title: "Strelva: the owner's yes for every agent change", body: "The owner's yes, the live check and undo on every change." },
  onboarding: { title: "Connect your first client site", body: "Strelva checks it in a minute.\n- Add the site\n- Connect your agent\n- Send the owner a yes" },
  "ai-answer": { title: "Letting an agent change client sites safely", body: "Strelva sits between your agent and each client's tools: the owner says yes to the exact version, and it checks the change is live." },
};
const LONG = "Strelva sits between your agent and each client's tools, so the owner says yes to the exact version, Strelva checks it is live on the real site, and every change keeps an undo you can use any time, from any device, for any client you run on a monthly care plan, without handing anyone your keys or passwords.";
const OVER: Record<FrameId, Words> = {
  "hero-desktop": { title: "Your agent builds every client exactly what they need, and your client says yes to it", body: `${LONG}\n- The owner says yes to the exact version\n- Strelva checks it is live\n- Undo on every change\n- Keys stay with Strelva` },
  "hero-mobile": { title: "Your agent builds every client exactly what they need, and your client says yes", body: `${LONG}\n- The owner's yes\n- The live check\n- Undo on every change\n- Keys stay with Strelva` },
  "email-inbox": { title: "A yes from the owner for every change your agent makes", body: LONG },
  "email-open": { title: "A yes from the owner for every change your agent makes", body: `${LONG} ${LONG} ${LONG}` },
  "x-post": { title: "", body: LONG },
  "bluesky-post": { title: "", body: `${LONG} 🎉🎉` },
  "linkedin-post": { title: "", body: `${LONG} ${LONG}` },
  "reddit-post": { title: `How do you handle small client changes when ${LONG}`, body: `${LONG} ${LONG}` },
  "video-script": { title: "Change the hours, swap the menu, add a notice, the owner's yes is always the slow part of the job", body: `- The ask: ${LONG}\n- The slow part: ${LONG}\n- With Strelva: ${LONG}\nThe link: strelva.com` },
  listing: { title: "Strelva", body: `The owner's yes for every change your agent makes\n${LONG} ${LONG}` },
  "search-result": { title: "Strelva: the owner's yes, the live check and undo for every change your agent makes", body: `${LONG} ${LONG}` },
  "link-card": { title: "Strelva: the owner's yes, the live check and undo for every change your agent makes", body: LONG },
  onboarding: { title: "Connect your first client site and send the owner a yes for every change your agent makes", body: `${LONG}\n- Add the site\n- Connect your agent\n- Invite the owner\n- Send the owner a yes\n- Check it went live\n- Set up undo` },
  "ai-answer": { title: "Strelva", body: `${LONG} ${LONG}` },
};

const copyCard = (frame: FrameId, shown: Words, over: boolean, state: CopyCard["state"] = "approved"): CopyCard => ({ id: `g-${frame}-${over ? "over" : "within"}`, at: [0, 0], pinned: false, by: "you", flags: [], kind: "copy", asset: `g-${frame}`, frame, title: shown.title, shown, fit: countedFit(frame, shown), state });

const main: OfferLines = { promise: "Your agent builds it. Your client says yes.", offer: "The owner's yes, the live check and undo on every change.", price: "$49 a month per agency", audiences: [] };
const offer: RippleInput["offer"] = { name: "Strelva", primaryPromise: main.promise, offer: main.offer, price: main.price, pillars: [], audiences: [], claims: [], rules: [], bet: null };
const priced = [
  { id: "g-hero", kind: "hero" as const, title: "Your agent builds it. Your client says yes.", body: "{price}, every client site included.\n- The owner's yes\n- The live check\n- Undo on every change", approved: { hash: "h", on: "2026-12-01" } },
  { id: "g-inbox", kind: "email" as const, title: "{price}, every site included", body: "Nothing goes live without the owner's yes.", approved: { hash: "h", on: "2026-12-01" } },
  { id: "g-post", kind: "post" as const, title: "", body: "Strelva is {price}. The owner says yes to the exact version, and every change keeps an undo.", approved: null },
];
const board = { nodes: [{ id: "g-hero-card", kind: "copy" as const, label: "", status: "idea" as const, copy: "g-hero", frame: "hero-mobile" as const }, { id: "g-inbox-card", kind: "copy" as const, label: "", status: "idea" as const, copy: "g-inbox", frame: "email-inbox" as const }, { id: "g-post-card", kind: "copy" as const, label: "", status: "idea" as const, copy: "g-post", frame: "x-post" as const }] };
const fill = (t: string) => t.replaceAll("{price}", main.price);
const priceCard: NamedCard = { id: "g-price", at: [0, 0], pinned: false, by: "you", flags: [], kind: "named", value: "price", label: "Price", reads: main.price, usedBy: priced.map((a) => a.id), proof: null };
const live = ripple({ offer, assets: priced, board }, { value: "price", to: "$59 a month per agency" });
const proposal = ripple({ offer, assets: priced, board }, { value: "price", to: "$39 a month per agency" });
const base: RippleState = { brand: "Strelva", handle: "@strelva", draft: null, setDraft: () => {}, live: null, proposed: new Map(), save: async () => {} };

function Row({ children }: { children: ReactNode }) {
  // A laptop frame is wider than a phone: the row scrolls instead of the page.
  return <div className="flex max-w-full items-start gap-4 overflow-x-auto pb-2">{children}</div>;
}
function Card({ children }: { children: ReactNode }) {
  return <div className="w-fit shrink-0 rounded-xl bg-background shadow-card">{children}</div>;
}

export function FramesGallery({ Section, State }: { Section: (p: { title: string; note?: string; children: ReactNode }) => ReactNode; State: (p: { label: string; children: ReactNode; className?: string }) => ReactNode }) {
  const pricedCards = priced.map((a) => {
    const n = board.nodes.find((x) => x.copy === a.id);
    const shown = { title: fill(a.title), body: fill(a.body) };
    return { ...copyCard(n?.frame ?? "x-post", shown, false, a.approved ? "approved" : "draft"), id: n?.id ?? a.id, asset: a.id };
  });
  return (
    <>
      <RippleValue value={base}>
      <Section title="Copy, in the place it's read" note="Each frame is the real place at its real size, scaled onto the board: the fold where the screen ends, the subject cut at the phone's width, the post's count. Left within its limits, right over them.">
        {FRAMES.map((f) => (
          <State key={f} label={FRAME_SPECS[f].label} className="min-w-0 space-y-2">
            <Row>
              <Card>
                <CopyFace card={copyCard(f, WITHIN[f], false)} />
              </Card>
              <Card>
                <CopyFace card={copyCard(f, OVER[f], true, "lapsed")} />
              </Card>
            </Row>
          </State>
        ))}
      </Section>
      </RippleValue>
      <Section title="A value, and its ripple" note="A value card at rest; while its price is typed, every copy card that names it re-reads in its frame, and the approvals that would lapse say so. Below, Claude's proposed price as the Inbox shows it, tracked in each frame.">
        <RippleValue value={base}>
          <State label="At rest">
            <Card>
              <div className="w-[220px]">
                <NamedFace card={priceCard} onOpen={() => {}} />
              </div>
            </Card>
          </State>
        </RippleValue>
        <RippleValue value={{ ...base, draft: { card: "g-price", value: "price", to: "$59 a month per agency" }, live }}>
          <State label="Typed in: the copy that names it re-reads">
            <Row>
              <Card>
                <div className="w-[220px]">
                  <NamedFace card={priceCard} onOpen={() => {}} />
                </div>
              </Card>
              {pricedCards.map((c) => (
                <Card key={c.id}>
                  <CopyFace card={c} />
                </Card>
              ))}
            </Row>
          </State>
        </RippleValue>
        <RippleValue value={base}>
          <State label="Claude proposes a price: the Inbox shows it in every frame">
            <div className="max-w-[360px] rounded-xl bg-background p-4 shadow-card">
              <RippleReview ripples={[proposal]} />
            </div>
          </State>
        </RippleValue>
      </Section>
    </>
  );
}
