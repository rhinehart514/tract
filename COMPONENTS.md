# Components

| Layer | Path | Notes |
|---|---|---|
| Tokens | web/src/styles.css | Neutrals, one accent (orange), success / warning / destructive. Dark and light. |
| Primitives | web/src/components/ui/{button,input,textarea,badge,separator,tooltip}.tsx | From 21st.dev (shadcn studio, Base UI), reshaped as pills with soft lift. |
| Primitive | web/src/components/ui/segmented-control.tsx | Klyv UI via 21st.dev (MIT), with a sliding thumb. Main nav and Deep switch. |
| Visual vocabulary | web/src/lib/visual.tsx | Monogram, StrengthRing, SourceGlyph, KindGlyph, ChannelGlyph, factOf. Icons carry meaning only. |
| Pattern | patterns/EmptyState, ErrorState, Skeleton, SectionLabel | Required states. |
| Signature | components/signature/ArchCanvas.tsx | Node cards after 21st.dev's AI Agent Workflow Node Card (themeocean): 40px icon tile, title + type, status chip, the belief line, footer (a reading with its trend, else who it's for or paths in/out; agents, proof), ports level with the icon. 280 x 140, columns 360 apart. The distribution map: pan, zoom, drag (20px snap), pull from a node's right edge to link, shift-click to select several, click a link to remove it. Overlays: Map, Built, Proof, Agents, Gaps. Branch marks: New, Changed. Node slots: glyph, label, status mark, kind or gap, one mark. |
| Primitive | web/src/components/ui/switch.tsx | Base UI switch. Connectors, "Agents can use it". |
| View | views/ConnectorsView.tsx | Your Claude connectors per product: monogram, name, one status line, a switch (or Sign in). Ready / Not signed in groups; tools already on first, order holds while flipping. Pull numbers files an agent request and shows its live step and answer inline. Loading, empty, error states. |
| Primitive | web/src/components/ui/menu.tsx | 21st.dev (shadcn studio, Base UI) dropdown menu. Add menu, branch switch. |
| View | views/CanvasView.tsx, Inspector.tsx, AgentThread.tsx | Canvas workspace: overlays and Add on top; side panel with two tabs. Properties: the selected node, a proposed change's Keep / Skip card, or map scores and gaps. Agent: the conversation (your message with what was selected, the agent's live steps and answer, its branch link), composer at the bottom; a new run opens this tab. |
| View | views/Proposal.tsx (ProposalStrip, ProposalNote, GhostCard) + hooks/useProposal.ts | An agent branch on the map: one-line strip (who, counts, Discard, Keep all; Compare from 2xl), the agent's reasoning on the rail, and a Keep / Skip card for each dashed change. |
| View | views/GalleryView.tsx | Every surface as people meet it: share image or a type-set face, status or gap, the belief it should leave. Filter by surface type. |
| View | views/CompareView.tsx, IndexView.tsx | Compare: scores and the exact diff between two branches, merge (person only). Index: every object, searchable, opens where it lives. |
| View (Intelligence) | views/FieldView.tsx (Find, Frame, YouFrame, OutFrame, AlertStrip) + core/territories.ts | The GTM map canvas: 3 x 3 territories, the offer in the middle with claim health, results in each corner, alerts in their own strip. Territories cap at 5 finds, then "N more". |
| Pattern | signature/FrameEditor.tsx, ChannelPreview.tsx | Channel fields, audience, live checks (hard and soft), override reason, "Always avoid / Just here", approved deliveries. Preview: inbox, post, hero, page. |
| View | views/SelectionBar.tsx, SignalInspector.tsx | One line: suggested draft (text), other channels (icons), Group, Not for us. Inspector: one find's evidence and who. |
| View | views/DraftsView.tsx (BatchReview) | Agent batches waiting (risk, 5 samples, blocked reasons, approve all), frames by status, the open frame with account and funnel. |
| View | views/DeepView.tsx (TruthPane), FlowView.tsx | Truth: alerts, claims with confirmed-vs-current diff and "Still true", rules, proposals, never-contact list. Flow: what fed what. |
| Pattern | App.tsx NavGroup | After Caliper UI's Animated Sidebar (21st.dev): one highlight glides to the active view. |
| Pattern | views/AgentThread.tsx Steps | After affectUI's Tool Call Card group (21st.dev): stacked step icons on one line, opens into each step with live and done state. |
