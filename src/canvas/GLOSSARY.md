# Strategy Canvas

Whether everything you say still agrees with the product, and what waits on a person.

## Language

**Copy**:
Words that go out for a product: the hero, pricing, a page, the changelog (published into a file in the repo), or a post or email (sent by the person). Kept in the .tract file; defined in Product Truth.
_Avoid_: frame, draft (as a thing), move, campaign

**Override**:
A person's recorded reason for approving copy past a word or length limit. A fact the code doesn't back can never be overridden.

**Flag**:
What a check found, or an agent's judgment, pinned to the card (or copy) it's about: a fact whose proof moved, copy that states a fact the code no longer backs, two frames saying one value two ways. Stored alerts folded into flags (docs/adr/0024).
_Avoid_: alert, coherence alert

**Gate**:
Everything that waits on a person for one product, most pressing first: a call on the bet, the bet itself, copy to read, send or publish, a fact nothing proves, something someone said, a rule Claude proposes, Claude's advice. Nothing outside the gate asks for a click.
_Avoid_: to-do list, inbox, today

**Board**:
A product's one view: its cards and frames on one canvas (docs/adr/0023), the gate beside them. Claude edits it directly; each of its changes can be undone, and it never changes a card a person wrote. The lines between cards (wires) are derived from what the cards point at, never drawn by hand.

**Block**:
Anything on the board: a card of one of four kinds (a value, a fact, copy in its frame, a number), each pointing at a real object, or a comment on one (docs/adr/0023).
_Avoid_: node (in words people see)

**Wire**:
A line the board draws, derived from pointers: a value to the copy that names it (uses), a fact to the copy that cites it (proves), copy to the number that reads its results (counts). Never stored, never drawn by hand.
_Avoid_: edge, link

**Brief**:
Claude's plain-words read on why a block, or the whole product, matters right now and what's weakest. A new brief replaces the old one. It explains the strategy; it isn't part of it.

**Note**:
A comment on the board from a person or an agent, always on a card or a frame (`on`). In words people see, a comment.
_Avoid_: sticky, idea card

**Live view**:
A larger block that shows one block as it really is: its page, its numbers over time, the finds behind it.

**Frame**:
A named region of the board; a card is in the frame that holds its corner. A frame can set its own promise, price or offer for the copy inside it (`values`), which is how a fork changes one value. Older boards' sections are plain frames.
_Avoid_: section, lane, area, campaign, group

