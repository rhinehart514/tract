# Tract learns how buyers work, and what it knows sharpens by itself

Builds on 0011 (no people in the file), 0012 (subjects) and 0027 (an agent environment). Bends 0012's "no
domain gets its own schema". Research: [buyer-workflows.md](../explorations/buyer-workflows.md).

Decided 2026-12-22. Jacob asked for Tract to learn buyers' workflows, to find where to enter and who matters;
for opinions to be welcome; and for it to get sharper over time.

1. **One record per job a group of buyers does**, under a new top-level key, `work`, in the `.tract` file: its
   steps in order, the roles in it, and an agent's view of where to enter. An ordered job doesn't fit a claim
   or a subject. The key is top-level because an older Tract keeps unknown keys only there.
2. **Every detail keeps everything it has heard and from whom.** Each source says how it was heard: `did` (someone
   who does it, about a real time), `usually` (someone in the business, in general), `told` (the product's
   owner), `written` (a page, and whose) or `guess`. The best supported version leads, by how it was heard,
   then in how many places, then the newest. So nobody sets a confidence, and nobody settles a guess by hand.
3. **Pages don't outvote people, and a seller's page ranks under every other source but a guess.** `did` and
   `usually` need a find (a person, an email in, a community post). `written` needs its page and whose it is.
4. **What people say differently stays.** Two first-hand versions are shown as heard two ways, and asked about.
5. **The agent has an opinion.** A view names the step to enter at, why, and what would prove it wrong. It counts
   what had been heard when it was written, so a later read says it's behind. A new view says what was learned
   and keeps the last. No score is computed: no evidence was found that any predicts which way in works.
6. **What's missing picks the next question**: the step the view enters at, then its neighbours and who pays or can
   stop it. Tract names the gap; the agent writes the question.
7. **It's learned while finding people, reading replies and choosing where to enter, never while writing copy**
   (told to learn on every job, agents drafted worse first touches). `begin_run` says what's most useful to learn next, `add_signal` says to add what
   someone's words show, and the finding prompt does too. `branch_from_main` can name the step it enters at, so
   the branch's results test the view.
8. **Agents write it without a yes**, unlike a belief: ten guessed steps would be ten decisions. It backs no copy,
   which only facts do. Undoing it is git's job: the app has no undo for it yet.

One new tool, `propose_work`; reading it is `get_subjects`. That makes 53, on a list 0027 wants shorter.

Limits:
- Whether a find is a real time or a page a seller's is the agent's reading. Tract checks only that the source
  exists and can be a person's words.
- The same thing said in different words is two versions until an agent sends one in the other's words.
- One source has one version of each detail: hearing it again in other words corrects it.
- If two git branches both change the same detail's lead, the merge is a conflict for the person.
