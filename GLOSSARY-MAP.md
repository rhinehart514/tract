# Glossary Map

gtm is the state, rules and execution layer for go-to-market: any agent plugs in, any person can read it in seconds.

## Contexts

- [Product Truth](./src/truth/GLOSSARY.md): what you sell and who it's for, verified against the code
- [Live Signal](./src/signal/GLOSSARY.md): reality outside the repo: signals, buyers, the market, results
- [Strategy Canvas](./src/canvas/GLOSSARY.md): channel content and whether it all still agrees
- [Execution & Safety](./src/execution/GLOSSARY.md): what may leave, to whom, when

## Relationships

- **Product Truth → Strategy Canvas**: `CodeClaimChanged` blocks every frame that uses the claim and raises an alert
- **Live Signal → Execution & Safety**: `ProspectReplied` marks the account replied and cancels everything queued for it
- **Live Signal → Strategy Canvas**: `ObjectionSpiked`, `ConversionDropped` and `CompetitorShifted` become coherence alerts
- **Live Signal → Product Truth**: `SignalsDismissed` (the same reason three times) becomes a rule proposal
- **Execution & Safety → Live Signal**: `FrameLive` marks the signals a frame answered
- **Shared**: contexts reference each other by id only (signal, entity, frame, batch); queries go through narrow ports

## Words people see

The app uses plain words for someone new to GTM: a Signal is a **find**, a Frame is a **draft**, dismissing is **not for us**, a claim that is verified is **backed**.
