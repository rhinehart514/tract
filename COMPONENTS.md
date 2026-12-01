# Components

| Layer | Path | Notes |
|---|---|---|
| Tokens | web/src/styles.css | Neutrals, one accent (orange), success / warning / destructive. Dark and light. |
| Primitives | web/src/components/ui/{button,input,textarea,badge,separator,tooltip}.tsx | From 21st.dev (shadcn studio, Base UI), reshaped as pills with soft lift. |
| Primitive | web/src/components/ui/segmented-control.tsx | Klyv UI via 21st.dev (MIT), with a sliding thumb. Main nav and Deep switch. |
| Visual vocabulary | web/src/lib/visual.tsx | Monogram, StrengthRing, SourceGlyph, KindGlyph, ChannelGlyph, factOf. Icons carry meaning only. |
| Pattern | patterns/EmptyState, ErrorState, Skeleton, SectionLabel | Required states. |
| Signature | views/FieldView.tsx (Find, Frame, YouFrame, OutFrame) + lib/map.ts | The GTM map canvas: 3 x 3 territory frames, you in the middle. Frames cap at 5 finds, then "N more". Find card: monogram, name, ring, max 1 quote, max 1 fact. |
| Pattern | signature/MoveEditor.tsx | Channel-driven fields, live checks, approval bound to exact text, deliveries. |
| View | views/SelectionBar.tsx, SignalInspector.tsx | One line: suggested draft (text), other channels (icons), Group, Not for us. Inspector: one find's evidence and who. |
| View | views/MovesView.tsx | Moves by status, the open move. |
| View | views/DeepView.tsx, FlowView.tsx | Flow trace with inspector; lenses, plug-ins and rules. |
