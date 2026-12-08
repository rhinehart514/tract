// The ripple, live on the board (docs/explorations/visual-canvas.md, section 3). A person typing in a value
// card sets the draft here; every copy card that names the value reads the ripple and re-renders in its
// frame in the same frame of animation. An agent's proposal that changes a value carries its ripple in
// the Inbox item (GateItem.ripple), and the copy it reaches shows the proposed words as tracked changes.
// The board holds no unsaved words past the one edit: the value saves once, on blur or Enter.

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { NamedValueId } from "@core/cards.ts";
import { ripple, type Ripple, type RippleCopy } from "@core/ripple.ts";
import type { Offer, Workspace } from "@core/types.ts";
import { api } from "@/lib/api";

export interface Draft {
  // The value card being typed in.
  card: string;
  value: NamedValueId;
  to: string;
}

export interface RippleState {
  // The product's name, for the frames that show who it's from (an inbox row, a post).
  brand: string;
  handle: string;
  draft: Draft | null;
  setDraft: (d: Draft | null) => void;
  // The draft's ripple, against the board and copy this page holds.
  live: Ripple | null;
  // Words an open proposal would put in each piece of copy, by asset id: shown as tracked changes.
  proposed: Map<string, { copy: RippleCopy; by: string }>;
  // Save the value once (blur or Enter): an offer line through the GTM's offer, a fact through its words.
  save: (value: NamedValueId, to: string) => Promise<void>;
}

const NONE: RippleState = { brand: "", handle: "", draft: null, setDraft: () => {}, live: null, proposed: new Map(), save: async () => {} };
const Ctx = createContext<RippleState>(NONE);
export const useRipple = (): RippleState => useContext(Ctx);
// The gallery draws frames with a ripple of its own.
export const RippleValue = Ctx.Provider;

// What one copy card reads from the ripple: the draft's words, else a proposal's.
export const liveFor = (s: RippleState, asset: string, card: string): { copy: RippleCopy; source: "draft" | "proposal"; by?: string } | null => {
  const d = s.live?.copy.find((c) => c.asset === asset && (c.card === card || c.card === null)) ?? s.live?.copy.find((c) => c.asset === asset);
  if (d) return { copy: d, source: "draft" };
  const p = s.proposed.get(asset);
  return p ? { copy: p.copy, source: "proposal", by: p.by } : null;
};

const handleOf = (name: string): string => `@${name.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;

export function RippleProvider({ ws, offer, onSaved, children }: { ws: Workspace; offer: Offer | null; onSaved: () => void; children: ReactNode }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const live = useMemo(() => {
    if (!draft || !offer) return null;
    return ripple({ offer, assets: ws.assets, board: ws.architecture }, { value: draft.value, to: draft.to, gtm: draft.value.startsWith("fact:") ? null : ws.page });
  }, [draft, offer, ws.assets, ws.architecture, ws.page]);
  const proposed = useMemo(() => {
    const out = new Map<string, { copy: RippleCopy; by: string }>();
    for (const t of ws.waiting) for (const r of t.ripple ?? []) for (const c of r.copy) if (!out.has(c.asset)) out.set(c.asset, { copy: c, by: t.title });
    return out;
  }, [ws.waiting]);
  const brand = offer?.name || ws.product;
  const value = useMemo<RippleState>(
    () => ({
      brand,
      handle: handleOf(brand),
      draft,
      setDraft,
      live,
      proposed,
      save: async (v, to) => {
        if (v.startsWith("fact:")) await api.rewordClaim(ws.product, v.slice(5), to);
        else await api.setGtmOffer(ws.product, ws.page, v === "promise" ? { message: to } : v === "price" ? { price: to } : { offer: to });
        onSaved();
      },
    }),
    [brand, draft, live, proposed, ws.product, ws.page, onSaved],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
