# Dogfood first, agent first, the pipeline in the file

Builds on 0023. Narrows its order of work; changes none of its rules.

Six days after 0023, every step in docs/done.md was built and covered by `e2e/stranger.spec.ts`. Still no
real first touch had gone out through Tract, for any product, and no real reply or payment had come back. The npm
package (0.1.0, Dec 7) predates most of the loop. The last four PRs (#80 to #83) polished the board,
which done.md parks until v1. Building was standing in for the market.

Decided, from an interview with Jacob on 2026-12-14:

- **Jacob is the first user, on RodentRadar.** Tract has to be the best place for him to do GTM before it
  is anyone else's. The first real branch is a RodentRadar branch with the prediction "6 of 20 reply,
  1 pays by 2027-01-10". The stranger milestones in done.md stay; this one comes first.
- **Agent first.** Claude Code over MCP is where the work happens and where Jacob reads what's waiting,
  replies and checks. The app shrinks toward a review inbox. Approval stays a person's act (0001): no MCP
  tool approves. Claude shows the draft and the exact command. The person gives the yes themselves: they run
  `tract approve` (Claude Code's `!` prefix runs it as the person) or click a link. That opens the composer
  with the words in.
- **The pipeline is in the file.** Each branch's pipeline lives in the `.tract` file: where to find
  people, who qualifies, the first touch, the follow-up, what an ask does, which checks count. Agents
  read and write it like any other field. The visual is drawn from that file, like a CI run graph: the
  stages, the people at each one, checks against the prediction. It is not a free canvas. The file is
  the source of truth, and the picture always matches it.
- **The two things to make excellent are finding real people and the pipeline checked against code.**
  Everything else is borrowed or minimal.
- **The board is frozen.** It keeps working and its Claude tools keep working. It gets no new work until
  a real branch shows it's needed. Retiring any of it still needs Jacob's yes.

Order of work:

1. RodentRadar: branch with prediction, 20 people found and quoted, first touches approved and sent by
   Jacob. First touches carry no link, so this doesn't wait on attribution.
2. In parallel, in RodentRadar's repo: keep `?ref` through checkout and put it on the Stripe session as
   `client_reference_id`. Until a read-only Stripe connector exists, a payment is recorded with
   `tract said`.
3. The pipeline fields in the file and the drawing of them, driven by what step 1 needed by hand.
4. A fresh npm release once Jacob has run the loop himself (needs his yes).

Why: the only checks a coding agent can't fake come from real people. The fastest real people Tract can
reach are Jacob's buyers. Doing that by hand first shows which parts of the pipeline belong in the file.

The cost: the stranger test stays green but stops being the measure of progress for now. Board work
stops. Anything in done.md that isn't on RodentRadar's path waits.

Decided 2026-12-14.
