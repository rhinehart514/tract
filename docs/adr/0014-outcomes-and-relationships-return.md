# Outcomes and relationships come back

Reverses the part of the v3 migration that dropped `results`, `accounts` and `touches`, and gives 0005 a working path. Storing what happened isn't sending.

**What comes back:**
- **Results tied to a ref:** links carry `?ref=`, and Stripe payment links carry `client_reference_id`.
- **Per-customer relationship state:** asked, told, trialed, paid, left. It's derived from evidence, copy sent, refs, Stripe and PostHog, and never typed in.

**Where it lives** (0011):
- People-level rows live in Postgres.
- Totals per piece, channel and bet, with no people in them, go in the `.tract` file.

Why: without outcomes nothing can be judged. Attribution, the bet's chance of passing, the learning portfolio, and revenue and customers without a CRM all depend on it. Commercial feedback arrives days later, so it has to be wired back to the objects that caused it.

Decided 2026-12-06.
