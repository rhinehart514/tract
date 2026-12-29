# One record a person

Status: built, 2026-12-29. Asked for by Jacob: "constrain the rebuild to data integrity, evidence, identity and
interoperability." Keeps 0001, 0036 and 0042.

In the three-way test (EVALS.md, evals/BASELINE.md) agents found people and Tract scattered them: a find made a person,
words read made a statement with no place for who said them, and an event made a signal. One business handed over 30
quotes and no names.

## Decided

1. **Everybody whose words were kept is one record, under kind `person`,** however they were kept and however often.
   It's worked out on read from what was kept (`src/core/whose.ts`), so nothing is merged away and a wrong join is put
   right by a better rule.
2. **Two names are one person only when that's sure:** the same handle on the same site, or the same name from the same
   place when there's no page. A display name, with a space in it, takes the same page. Unsure stays two.
3. **Every word keeps its proof:** who said it, where it was read, the link, and the address of what was kept. A list
   never cuts their words.
4. **`words` takes `who` and `note`.** Words with a name are told only to whoever may see people.
5. **The receipt says when they were already here,** so the next agent learns it when it matters.
6. **One statement that doesn't read is refused alone.** What was said with it is kept.

## Limits

- One person on two sites is two records: nothing here proves they're the same.
- Words kept with nobody named aren't a person. They keep where they came from.
- Handles are compared without capitals. A site that tells `Dana` from `dana` would have them joined.
