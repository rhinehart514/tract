# Four bounded contexts, joined by events and narrow ports

gtm is split into Product Truth, Live Signal, Strategy Canvas and Execution & Safety. Each owns its tables in the one local SQLite file and its own module; state changes cross contexts only as domain events (persisted, then handled in the same transaction), and reads cross through ports the composition root (`src/app.ts`) passes in. We chose one process and one database over services because a solo founder runs this on a laptop; the boundaries are in the code so the contexts can be split later without rewriting their rules.
