# It arranges itself around the job

## Interaction model
- No pages or tabs. Twelve-odd live parts (the night, what waits, agents, a business, why it moved, the model, the offer, receipts, the agent's view) sit on one stage. Each job is an arrangement of them; a part keeps its identity and glides from one to the next.
- Parts that aren't on stage wait on the shelf with a live number. Nothing is destroyed.
- The place only moves because of something you did. Agent news appears as a button ("Codex finished. Show it").
- See the move first: rest the pointer on anything that leads elsewhere and dashed outlines show where every part will go and what comes up from the shelf.
- Your hand wins: drag to swap, pull a corner, drop on the shelf, or use a part's menu (also by keyboard: arrows move, Shift+arrows resize). That job then keeps your layout ("Yours · reset").
- Words are a change, not a chat: one box, one line of result, Undo. Rules ("show me the words first", "never show agents") stay and can be removed.
- "Why these" puts each part's reason on it. "Hold still" freezes the arrangement.

- A part's heading, and its chip on the shelf, open the job it is the centre of; dragging the chip adds it to what's here. Chips that don't fit wait behind '+n'.
- One sentence may ask for several changes; they undo together.

## The ten jobs
1. Start: a site or a sentence; findings arrive as separate parts, then the new business joins the others.
2. Come back: one view, business by business: money, the night on a clock, what needs you. An agent's wait is a line that runs since 1:40.
3. Understand: click Lessons; 9 of 21 and 5 of 42 as people, the two sentences, the one-press fix.
4. Hand over: limits beside the computed model; the agent appears and starts.
5. Watch: stop, redirect, or drag an agent's tag onto another business.
6. Decide: piles of like things with exact words; first messages one yes each; money is press-and-hold. J K Y N.
7. Reshape: hand, words, or an agent moving parts in front of you; one Undo; use it in another business.
8. Diverge: the offer splits into three flyers; drop two, keep one, and it becomes the offer.
9. Check: proven is solid, a claim is hollow, a guess is broken and amber; each opens to what backs it.
10. Agent's side: the same parts as look output; a say adds a comparison on screen.

## What the malleability rests on
- A part: id, what it shows, how it draws at a given size, why it is here. It holds no copy of any data.
- An arrangement: a list of {id, x, y, w, h}. The system writes one per job; the person's overrides and rules are applied over it.
- Every change (answer, move, rule, fork) is one snapshot on one undo stack.

## Onto what exists
- A part is a `Surface` (src/core/workspace.ts); its shows values cover nearly all of them (run, proof, model, compare, preview, list, loop, made).
- An arrangement is `layOut` with x and y kept. Moves are `arrange` ops with `back` for undo. Agents do it with `say` `want arrange`, read it with `look`.
- New: a job name on a workspace layout (or one workspace per job), standing rules as data, a `why` per surface, and parts that live above one business (the night, waiting).

## Worst at
- The composer is hand-written rules for ten known jobs. It does not yet work out an arrangement for a job nobody foresaw; that is the hard part and it is unproven.
- Words are matched by patterns, not understood.
- The move preview needs a pointer or keyboard focus; on a phone there is none, and the phone is mostly a re-ordered column.
- Some arrangements leave a lot of empty card. Parts fill their slot less well than a designed page would.
- At 40, only the four original businesses have anything happening (the brief asked for three needing someone; dropping one of the given facts seemed worse).
- Agent progress and the cents it costs are simulated. Keeping a layout is per browser. Not tried with real people, a screen reader, or a real phone.
