# Truth lives in git; people live on the machine

Everything that describes the product (`gtm/`: message, claims, claim lock, voice, plays) is committed next to the code so any person or agent can read it without the app. Everything about people (entities, signals, moves, touches, exclusions, results) lives in a local SQLite file outside every repo, because it is personal data and must never be pushed. Exclusion lists stay in SQLite for the same reason, even though they read like configuration.
