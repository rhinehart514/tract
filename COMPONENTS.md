# Components

| Layer | Path | Notes |
|---|---|---|
| Tokens | web/src/styles.css | Neutrals, one accent (orange), success / warning / destructive. Dark and light. |
| Primitives | web/src/components/ui/{button,input,textarea,badge,separator,tooltip}.tsx | From 21st.dev (shadcn studio, Base UI), reshaped as pills with soft lift. |
| Primitive | web/src/components/ui/segmented-control.tsx | Klyv UI via 21st.dev (MIT), with a sliding thumb. Main nav and Deep switch. |
| Visual vocabulary | web/src/lib/visual.tsx | Monogram, StrengthRing, SourceGlyph, KindGlyph, ChannelGlyph, factOf. Icons carry meaning only. |
| Pattern | patterns/EmptyState, ErrorState, Skeleton, SectionLabel | Required states. |
| Signature | views/FieldView.tsx (SignalTile, ClusterBox) | The canvas of signals. The one signature surface. |
| Pattern | signature/MoveEditor.tsx | Channel-driven fields, live checks, approval bound to exact text, deliveries. |
| View | views/SelectionBar.tsx, SignalInspector.tsx | Respond / theme / dismiss; one signal's evidence and history. |
| View | views/MovesView.tsx | Moves by status, the open move. |
| View | views/DeepView.tsx, FlowView.tsx | Flow trace with inspector; lenses, plug-ins and rules. |
