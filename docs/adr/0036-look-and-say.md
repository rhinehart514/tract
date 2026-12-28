# Tract is a protocol with two verbs, and its app is one client of it

Status: building on `t3/protocol`, 2026-12-27. Waiting on Jacob.

Why: 58 agent tools, 88 app routes and 40 commands each said in their own way what a thing is, and the app
could do things nothing else could. Every new capability had to be built four times. Someone outside
couldn't build on Tract at all: there was no key to give them.

Decided:

1. **Two verbs.** `look` reads a place, `say` adds statements. Six verbs were tried on paper and folded into
   these. The contract is `src/protocol` (no imports but its own); `src/env` answers it over the contexts,
   which stay as they were.
2. **Things say themselves.** Every thing carries its sentence, state in words, numbers with how they were
   made, and what can be asked for. A client needs no code for a kind it has never seen, whatever it
   speaks through. A new kind is one entry in `src/env/kinds.ts`.
3. **Statements are only added**, under an id their speaker makes. Who spoke comes from the key.
4. **A yes is a signature over the exact plan**, by a key only a person's client holds. The first answer is
   the answer. This makes adr 0001 hold outside MCP too.
5. **Only numbers from a source a person trusted can judge a change**, and a change written down after its
   numbers could be seen isn't judged. Before this, an agent could file the numbers it was graded on, or
   pick a good day to have done something.
6. **Packs are data.** They add numbers and acts; whoever made one does its work outside Tract.
7. **A day nobody read is unknown.** It used to count as zero, which could make a missed read look like a fall.

What trying it said (2026-12-27):

- Two agents that saw only README.md each built something that works: a terminal client in Python, and a pack
  with an act that survives being killed half way. What they had to guess is in README.md now, and what they
  found wrong is fixed: a want carries its act and input as data (`asks`), and `did` can say it `failed`.
- Agents answered and acted on a made-up shop three ways, 6 questions and then 7 tasks twice, on one model. Asked how things
  are going, `look` and `say` alone got 6 of 6 and the 58 tools 3 of 6: they often never found the one that knew. Over
  the tasks, the full set with these two in front got 14 of 14, the old set 13, the two alone 12, since they can't
  write copy. Small numbers, one shop. So the two lead the full set, in place of `what_happened` and
  `record_happened`, and `tract mcp --two` serves only them.
- `conform.ts` checks every rule against a running server. Tract and `examples/little-server` both pass, and a
  little server broken on purpose in any of two dozen ways is caught.

Left out on purpose: the log as the only truth, hash chains, passing on part of a key's rights, a formula
language, running a pack's code, a pack store, syncing between servers, sending.

What isn't on the protocol yet, and so still only in the app: the board's cards, templates and batches of
replies, sending email, settings (starting a product came with adr 0038). (Predictions, versions, copy and the bet came with
[adr 0037](0037-a-yes-given-ahead.md).)

What would change this: agents doing worse with two tools than with the 58; an independent client that
needs something README.md doesn't say; a kind that needs its own code in a client.
