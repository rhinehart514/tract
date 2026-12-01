# Product Truth

What you sell and who it's for, read from the product repo's committed `gtm/` folder and checked against the code.

## Language

**Offer**:
What a product sells, to whom, for how much, with exactly one primary promise.
_Avoid_: positioning doc, brand book

**Primary promise**:
The one sentence every frame for this offer must be consistent with.
_Avoid_: tagline, value prop, message

**Audience**:
A group of buyers an offer speaks to.
_Avoid_: persona, segment, ICP

**Claim**:
A fact a frame may state about the product, with an id and an anchor.
_Avoid_: copy, proof point

**Anchor**:
Where in the product repo a claim is true: a file, lines, or the line containing a phrase.

**Claim lock**:
The fingerprint of each claim's anchor at the moment a person last confirmed it.

**Verified / stale / removed / unverified**:
A claim's status: its anchor matches the lock, changed since, can't be found, or was never confirmed.

**Strategy rule**:
A versioned, deterministic constraint (avoid a phrase, a word or item budget) or a note for agents, scoped to everything, one audience or one channel.
_Avoid_: guideline, preference

**Proposal**:
A rule or offer change an agent or the system suggests; only a person accepts it.

**Play**:
A saved view over signals, the sources that feed it, and the channel it usually calls for.
_Avoid_: campaign, sequence

**Distribution architecture**:
How a product reaches people: who, what they need, the surfaces they meet it on, the promise, the sign-up and the loops that bring the next person, joined by links.
_Avoid_: funnel, sitemap, GTM plan

**Surface**:
A place someone meets the product: the product's own site, pages made at scale, someone else's site, something agents read, something inside the product, something made per person, people talking, or word of mouth.
_Avoid_: channel (a channel is how a frame is delivered)

**Production**:
The architecture that exists today.

**Branch**:
A possible future architecture. Agents and people can write one; only a person merges it into production.
_Avoid_: draft, scenario

**Gap**:
A part of the architecture that isn't built, isn't connected, leads nowhere, or has no proof behind it.

**Request**:
What a person asks agents to do from the map, against what they selected. An agent answers it with a branch or a sentence.
_Avoid_: prompt, task, job

**Proposal (on the map)**:
An agent's branch shown as dashed changes on production. Keeping a change writes it to production; skipping takes it out of the branch.
