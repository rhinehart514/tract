# Strategy in git; people, evidence and outcomes in Postgres

Supersedes the storage half of 0002 and the "people stay in SQLite" line of 0007. One product's whole go-to-market stays in its `.tract` file (0007 stands). That covers the offer, claims, subjects that aren't people (rivals, segments, channels), links, assumptions, bets, rules, the board, copy, and outcome totals with no people in them.

Everything else lives in Postgres:
- people
- per-customer relationship state
- immutable evidence (page snapshots, quotes, readings)
- outcomes by ref
- runs and decisions with who made them
- embeddings

**Where Postgres runs:**
- **A studio team** shares one Postgres.
- **One person** runs it embedded on their machine through PGlite, which supports pgvector and persists to a local directory. So there is one SQL dialect everywhere.

**What 0002's rule becomes:** people data stays inside your studio and never goes in git.

Why: team scale needs shared state, and splitting by people data keeps strategy diffable and portable while personal data stays private. One dialect is cheaper to maintain than SQLite locally plus Postgres for teams.

The cost: today's `node:sqlite` calls are synchronous (about 76 call sites), and PGlite is async.

Decided 2026-12-06.
