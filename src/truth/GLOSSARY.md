# Product Truth

What you sell and who it's for, read from the product repo's committed `.tract` file and checked against the code.

## Language

**Offer**:
What a product sells, to whom, for how much, with exactly one primary promise per GTM. The product has a base offer (promise, buyer, offer line, price); each GTM can set its own promise, groups of buyers (subject ids), price and offer line over it, and takes the base for the rest (docs/adr/0013). Copy on a GTM is checked against that GTM's offer.
_Avoid_: positioning doc, brand book

**Primary promise**:
The one sentence all copy for a GTM's offer must be consistent with. One per GTM: the product's, unless the GTM sets its own.
_Avoid_: tagline, value prop, message

**Named value**:
A fact or an offer line that copy refers to by name instead of copying its words: `{fact-id}`, `{price}`, `{promise}`, `{offer}` for the copy's own GTM, `{price.<gtm>}` for another GTM's, and `{item.name}` for a template's item. It stays a reference in the `.tract` file and is filled in when the copy is read, checked, published or sent, so a change reaches every word that names it. An approval keeps what each named value said; when one changes, the copy needs a fresh look before it counts as approved again.
_Avoid_: variable, placeholder, token

**Work**:
One job a group of buyers does, step by step, as agents have learned it: the steps, the roles in it, and an agent's **view** of the step to enter at. Each detail keeps every version it has heard and how (`did`, `usually`, `told`, `written`, `guess`); the best supported one leads. In the `.tract` file's `work` (docs/adr/0031). Never a claim: copy can't state it. The app will call it "how they work".

**Becoming**:
What the product is and could become (docs/adr/0032), in the `.tract` file's `becoming`: the **mission** (where the person says it's going), the **line** (what it does today, what it's becoming), its **areas** today and then, a **dive** (one area taken all the way down), **ideas** open or turned down, and **versions** (branches where the product is something else). The mission and the line change only on a person's yes. Never a claim: copy can't state it.
_Avoid_: roadmap, vision, backlog, gap

**Subject**:
A real thing the go-to-market is about that isn't a person: a group of buyers (audience), a rival, a partner, a channel or a market. Kept once in the `.tract` file's `subjects`, with a stable id, a name, one line about it, external ids where known (a rival's or partner's domain, a channel's id in the distribution index) and `mergedFrom`, the subjects folded into it. Cards, a surface's `audience`, rule scopes (`audience:<id>`) and claims reference it by id; none of them owns it. Editing a card that shows it edits it; deleting the card leaves it. Two that turn out to be one are merged: every reference moves and the old id still resolves. People are never subjects in the file (docs/adr/0002, 0011).
_Avoid_: entity (that's Live Signal's record of a person or company), object, node

**Audience**:
A group of buyers an offer speaks to: a subject of kind audience. The offer's audiences are the audience subjects, with the same ids. The app says "group of buyers"; a rival is "an alternative".
_Avoid_: persona, segment, ICP

**Claim**:
A fact copy may state about the product, with an id and an anchor. One proven by code is checked automatically the first time Cofork sees it; one only docs back waits for a person.
_Avoid_: copy, proof point

**Claim kind**:
What a claim is. A **fact** is proven by code or a page (the only kind copy may state); a **belief** is about buyers or the market, backed by evidence ids; an **assumption** is a number used in math, with its unit; a **decision** is a call a person locked. Kept together in the `.tract` file's `facts`; unset `kind` is a fact. Only a person confirms a fact or locks a decision; agents propose any kind. Claude's brief on a card is also kept as a belief by Claude (`brief.<card>`).

**Since / by / was**:
When a claim's current words started, who made them ("you", or an agent's name), and its earlier versions with their own since, until and by. A change supersedes: the old version ends and stays under the claim. A dropped claim moves to `dropped` with its history. Older files have no `since` or `by`: read as the day it was confirmed (else the file's date), by you.
_Avoid_: valid_from, valid_to (the architecture's names; the file says since and until)

**Anchor**:
Where in the product repo a claim is true: a file, lines, or the line containing a phrase.

**Claim lock**:
The fingerprint of each claim's anchor at the moment a person last confirmed it.

**Verified / stale / removed / unverified**:
A claim's status: its anchor matches the lock, changed since, can't be found, or was never confirmed.

**Strategy rule**:
A versioned, deterministic constraint (avoid a phrase, say one word instead of another, a word or item budget) or a note for agents, scoped to everything, one audience or one channel.
_Avoid_: guideline, preference

**Copy** (asset):
Public words that speak for the product: the homepage hero, pricing, a page, a launch post, an onboarding email, the changelog. Kept in the `.tract` file so every change is a git diff; a person edits and approves it, an agent only suggests.
_Avoid_: content, collateral

**Template** (copy):
One post or email filled in for many items, each with its recipient and its own words (`{item.name}`). A person approves it once, after reading a sample of filled-in items (up to three: the first, the middle and the last) and a line saying what the yes touches and that sends can't be undone. Every item is still checked on its own, and any that fails comes back by itself. Only a person approves a template (docs/adr/0010).

**Pull request** (publishing):
The other way copy publishes into the repo: Cofork writes the file on a new branch and opens a pull request through the person's own `gh`. Merging it is the person's yes for that file; Cofork never merges and never pushes to the default branch. The pull request's link is kept on the copy.

**Suggestion** (on copy):
An agent's words beside the copy, waiting for a person to accept or reject them. Stale when the copy changed after it was written.

**Publish**:
Writing a piece of copy's approved words to its file inside the repo, for the site to pick up.

**Quote**:
What a buyer said, word for word, pinned to the card it's about, with where it came from. The material copy is written from.
_Avoid_: insight, testimonial

**Proposal**:
A rule, offer or claim change an agent or the system suggests; only a person accepts it. A claim change (`propose_claim_change`; a fact change is the older, narrower form) gives a claim new words, proof, evidence, number or confidence, drops it, or adds a new one of any kind; accepting it supersedes the old version, and a changed fact is checked again from scratch (`ClaimRevised`).

**Play**:
A saved view over signals, the sources that feed it, and the channel it usually calls for.
_Avoid_: campaign, sequence

**Distribution architecture**:
How a product reaches people: who, what they need, the surfaces they meet it on, the promise, the sign-up and the loops that bring the next person, joined by links.
_Avoid_: funnel, sitemap, GTM plan

**Surface**:
A place someone meets the product: the product's own site, pages made at scale, someone else's site, something agents read, something inside the product, something made per person, people talking, or word of mouth.
_Avoid_: channel (a channel is how copy is delivered)

**Change (by Claude)**:
One edit Claude made to the board, with what it added, changed and removed, and the board as it was before, so it can be undone. Claude never changes a card a person wrote or edited.
_Avoid_: branch, version, suggestion set, proposal (on the map)

**Gap**:
A part of the architecture that isn't built, isn't connected, leads nowhere, or has no proof behind it.

**Request**:
What a person asks Claude to do, about a card, a piece of copy or the whole product. Claude answers with a change to the board, new copy to read, or a sentence. Asking the same thing twice while the first is on its way files it once.
_Avoid_: prompt, task, job

**Cofork file**:
The one file at a product repo's root that holds its whole go-to-market: offer, facts, bet, rules, the board and Claude's last changes to it, and the copy.
_Avoid_: config, spec, gtm folder

**Bet**:
What has to be true for a product to work, the test that decides it (a date and what passing means), and the one number to watch. A person's call.
_Avoid_: goal, OKR, hypothesis

**Stage**:
Where a product stands: testing (proving the bet), holding (passed; give it time), scaling (keeps growing; put effort here) or killed.

**You**:
What every product shares: the buyer, where you post every ship, the communities your buyer is in, your voice.
_Avoid_: profile, account

