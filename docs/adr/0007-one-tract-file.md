# One .tract file per product

Supersedes where truth lives in 0002 (the split between git and the machine stands). A product's whole go-to-market sits in one YAML file at its repo root, `<product>.tract`: the promise, buyer and offer, the facts with their proof in the code and the confirmations (the old claim lock), rules and plays, the bet with its test and primary number, the board, versions waiting for a yes, and the notes, areas and briefs around the board. It replaced the `gtm/` folder (`gtm.md`, `claims.md`, `claims.lock`, `rules.yaml`, `voice.md`, `plays/`, `architecture.yaml`, `branches/`) and the database tables that briefly held board notes.

Why one file: the folder looked like project docs, so coding agents read and grepped it during unrelated work, and its names were engineering words. One file is one diff to review, opening it is the switch into go-to-market work, and setup adds `*.tract` to the repo's `.ignore` so coding agents' searches skip it. The app and the tract MCP are the only writers, so the format stays valid. `tract migrate` moves a repo once and deletes `gtm/`; git keeps its history. Tool permissions, readings and anything about people stay in SQLite.

The portfolio file, `~/.tract/you.tract`, holds what every product shares: the buyer, where you post, your voice.
