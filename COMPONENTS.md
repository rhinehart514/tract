# Components

| Layer | Path | Notes |
|---|---|---|
| Tokens | web/src/styles.css | Neutrals, one accent (orange), success / warning / destructive. Dark and light. |
| Primitives | web/src/components/ui/{button,input,textarea,badge,separator,tooltip}.tsx | From 21st.dev (shadcn studio, Base UI), reshaped as pills with soft lift. |
| Primitive | web/src/components/ui/segmented-control.tsx | Klyv UI via 21st.dev (MIT), with a sliding thumb. Main nav and Deep switch. |
| Visual vocabulary | web/src/lib/visual.tsx | Monogram, StrengthRing, SourceGlyph, KindGlyph, ChannelGlyph, factOf. Icons carry meaning only. |
| Pattern | patterns/EmptyState, ErrorState, Skeleton, SectionLabel | Required states. |
| Signature | views/FieldView.tsx (Find, Frame, YouFrame, OutFrame, AlertStrip) + core/territories.ts | The GTM map canvas: 3 x 3 territories, the offer in the middle with claim health, results in each corner, alerts in their own strip. Territories cap at 5 finds, then "N more". |
| Pattern | signature/FrameEditor.tsx, ChannelPreview.tsx | Channel fields, audience, live checks (hard and soft), override reason, "Always avoid / Just here", approved deliveries. Preview: inbox, post, hero, page. |
| View | views/SelectionBar.tsx, SignalInspector.tsx | One line: suggested draft (text), other channels (icons), Group, Not for us. Inspector: one find's evidence and who. |
| View | views/DraftsView.tsx (BatchReview) | Agent batches waiting (risk, 5 samples, blocked reasons, approve all), frames by status, the open frame with account and funnel. |
| View | views/DeepView.tsx (TruthPane), FlowView.tsx | Truth: alerts, claims with confirmed-vs-current diff and "Still true", rules, proposals, never-contact list. Flow: what fed what. |
