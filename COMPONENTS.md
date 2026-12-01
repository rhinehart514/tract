# Components

| Layer | Path | Notes |
|---|---|---|
| Tokens | web/src/styles.css | Neutrals, one accent (orange), success / warning / destructive. Dark and light. |
| Primitives | web/src/components/ui/{button,input,textarea,badge,separator,tabs,tooltip}.tsx | From 21st.dev, shadcn studio on Base UI. |
| Pattern | patterns/CardRow.tsx | Score, title, kind badge, max two meta items. Used by the phone list. |
| Pattern | patterns/EmptyState.tsx, ErrorState.tsx, Skeleton.tsx, SectionLabel.tsx | Required states. |
| Signature | signature/Composer.tsx | You write; checks beside; approval bound to exact text. The one signature component. |
| View | views/CanvasView.tsx | Board: stages as columns, products as rows, card opens in a drawer. |
| View | views/FlowView.tsx | Truth to sources to agents to cards to results, with an inspector rail. |
| View | views/MemoryView.tsx | Proposed rules, play stats with kill line, decided rules. |
