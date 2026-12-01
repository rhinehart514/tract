# Components

| Layer | Path | Notes |
|---|---|---|
| Tokens | web/src/styles.css | Neutrals, one accent (orange), success / warning / destructive. Dark and light. |
| Primitives | web/src/components/ui/{button,input,textarea,badge,separator,tooltip}.tsx | From 21st.dev (shadcn studio, Base UI), reshaped as pills with soft lift. |
| Primitive | web/src/components/ui/segmented-control.tsx | Klyv UI via 21st.dev (MIT), with a sliding thumb. Main nav and Deep switch. |
| Visual vocabulary | web/src/lib/visual.tsx | Monogram, StrengthRing, SourceGlyph, KindGlyph, ChannelGlyph, factOf. Icons carry meaning only. |
| Pattern | patterns/EmptyState, ErrorState, Skeleton, SectionLabel | Required states. |
| Signature | components/signature/ArchCanvas.tsx | The distribution map: pan, zoom, drag (20px snap), pull from a node's right edge to link, shift-click to select several, click a link to remove it. Overlays: Map, Built, Proof, Agents, Gaps. Branch marks: New, Changed. Node slots: glyph, label, status mark, kind or gap, one mark. |
| Primitive | web/src/components/ui/menu.tsx | 21st.dev (shadcn studio, Base UI) dropdown menu. Add menu, branch switch. |
| View | views/CanvasView.tsx, Inspector.tsx, AgentBar.tsx | Canvas workspace: overlays and Add on top, Properties on the right (map scores and gaps when nothing is selected), agent bar at the bottom with the request queue. |
| View | views/Proposal.tsx (ProposalStrip, ProposalNote, GhostCard) + hooks/useProposal.ts | An agent branch on the map: one-line strip (who, counts, Discard, Keep all; Compare from 2xl), the agent's reasoning on the rail, and a Keep / Skip card for each dashed change. |
| View | views/GalleryView.tsx | Every surface as people meet it: share image or a type-set face, status or gap, the belief it should leave. Filter by surface type. |
| View | views/CompareView.tsx, IndexView.tsx | Compare: scores and the exact diff between two branches, merge (person only). Index: every object, searchable, opens where it lives. |
| View (Intelligence) | views/FieldView.tsx (Find, Frame, YouFrame, OutFrame, AlertStrip) + core/territories.ts | The GTM map canvas: 3 x 3 territories, the offer in the middle with claim health, results in each corner, alerts in their own strip. Territories cap at 5 finds, then "N more". |
| Pattern | signature/FrameEditor.tsx, ChannelPreview.tsx | Channel fields, audience, live checks (hard and soft), override reason, "Always avoid / Just here", approved deliveries. Preview: inbox, post, hero, page. |
| View | views/SelectionBar.tsx, SignalInspector.tsx | One line: suggested draft (text), other channels (icons), Group, Not for us. Inspector: one find's evidence and who. |
| View | views/DraftsView.tsx (BatchReview) | Agent batches waiting (risk, 5 samples, blocked reasons, approve all), frames by status, the open frame with account and funnel. |
| View | views/DeepView.tsx (TruthPane), FlowView.tsx | Truth: alerts, claims with confirmed-vs-current diff and "Still true", rules, proposals, never-contact list. Flow: what fed what. |
