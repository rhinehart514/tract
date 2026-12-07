# Domain model: distribution and creative

Round two, formal modeling. Round one ([distribution.md](../distribution.md), [creative.md](../creative.md))
listed ideas; this file doesn't repeat them. It models the two domains as entities, rules, states and
events, tests round one's 13-object kernel ([synthesis.md](../synthesis.md) section 5) against them, and
draws the line between what code must enforce and what agents may discover. Nothing here is a roadmap.

Claims are marked **verified** (file or source), **assumption** or **speculation**.

## 1. The model in one paragraph

Creative makes **words a person approved**. Distribution puts those words **somewhere a buyer meets them**.
Between the two sit two objects the code doesn't have yet: a **rendition** (the approved words turned into a
format: an image, a caption, a listing's fields, structured data) and a **placement** (a rendition put on a
surface, through a delivery path, with a ref). Approval belongs to the words. Hard limits belong to the
place. Legal duties belong to the recipient and the kind of message. Today all three are bolted onto one
object, `Asset`, and one enum, `ChannelId`, which is why the listing gap, the cooldown that never got
built and the mis-set hard limits all exist.

## 2. What the code models today

All verified by reading the files named.

| Concept | Where | What it really is | Problem found |
|---|---|---|---|
| Channel | `CHANNEL_DEFS`, `src/core/channels.ts` | Six entries mixing three ideas: a delivery path (email, post), a slot on a page (hero), a format (listing, page) and a log entry (note) | One enum carries three axes |
| Hard limit | `Check.hard`, `limit()` in `channels.ts` | One boolean | Inverted. X's real 280 limit is `hard: false`; the 35-character email subject (a taste heuristic) and the 70-character page title (Google has no fixed limit) are hard |
| Copy | `Asset`, `src/truth/assets.ts` | Words + approval by hash + where it goes (`file`, `to`) + delivery record | Words and placement fused: the same words on two surfaces are two assets with two approvals |
| Delivery | `deliverAsset(via: "gmail" \| "copied")` | The person says they sent it | Asserted, never observed; nothing checks the live text |
| Publish | `publishAsset` | Writes markdown into a repo file, refuses to overwrite others' words | Doesn't know whether the site reads the file |
| Asset kinds | `ASSET_KINDS`, `ASSET_CHANNEL` | hero, pricing, page, post, email, changelog | No `listing` kind though the channel exists |
| Rules | `StrategyRule`, `src/core/rulecheck.ts` | avoid, replace, max_words, max_items, note; scope global, audience or channel | No scope for a venue (a subreddit), no cadence, no time |
| Surface | `ArchNode.surface`, `SURFACE_TYPES` | Eight descriptive types on a board card | Nothing places copy on it, measures it or checks it |
| Ref | `tagLinks`, `src/core/ref.ts` | `?ref=<copy id>` on every link | Per copy, not per placement, so one post on three venues can't be told apart |
| Consent, suppression, disclosure | none | | Searched `src`: no consent, suppression or opt-out exists |

## 3. Ubiquitous language (proposed)

Established industry words only, per [exploration.md](../../exploration.md).

| Term | Meaning | Plain word in the app |
|---|---|---|
| **Message** | The promise, pillars and proof points an offer says, as a tree. Exists as `primaryPromise`, `pillars`, claims; not yet a tree | what you say |
| **Copy** | Format-neutral words a person approved, with every sentence typed by what backs it | copy |
| **Statement** | One sentence of copy and what backs it: a claim, a quote, the offer, or nothing (opinion) | (hidden) |
| **Rendition** | Copy turned into one format by a named renderer, with a derivation record | version for X, image, card |
| **Surface** | A place someone meets the product (exists). Now also the target of placements | where |
| **Venue** | A surface that holds others and has its own rules: a subreddit, Product Hunt, the MCP Registry, Google Search, an inbox provider | place with rules |
| **Venue profile** | A venue's limits, fields, counting method, cadence and conduct rules, each with a source and a date | the rules there |
| **Placement** | One rendition on one surface through one delivery path, with its own ref and state | out / live |
| **Delivery path** | How a placement leaves: a repo merge, a compose link, a draft in the person's account, a form packet | how it goes out |
| **Recipient** | A person a one-to-one placement goes to, with the lawful basis and source of their address | who |
| **Consent** | A person's recorded permission to use their words or likeness, with its scope | OK to quote |
| **Disclosure** | Text a placement must carry because of what it is: a paid or material connection, AI-made realistic media | label |
| **Observation** | What a surface actually shows, read at a time: live page text, a listing, an AI answer | what it says now |
| **Budget** | A spend ceiling a person set for a paid placement | budget |

Retired: **channel** as a user-facing concept. It splits into delivery path (code), venue (data) and
format (rendition). Round one's glossary already warned "a channel is how copy is delivered"; this makes it
literally that.

## 4. Creative: entities and value objects

| Object | Kind | Key attributes | Lives in |
|---|---|---|---|
| Offer, promise, pillars | Entity (exists) | Promise is one sentence; pillars are its reasons | `.tract` |
| Message node | Value object | parent (promise or pillar), claim ids, audience, rank | `.tract`, derived view (see 9) |
| Copy | Entity | id, title, body, statements, audience, bet arm, hash, approval | `.tract` |
| Statement | Value object | sentence span, backing: `claim(id)` / `quote(id)` / `offer` / `opinion`, how (cited, matched, paraphrased: exists as `ClaimUse.how`) | Derived from text + explicit cites |
| Quote | Entity (exists as `Quote`) | words, source url, speaker entity, consent | words in `.tract` only once consented; speaker in SQLite |
| Consent | Value object on a quote | scope (`private-reference` / `public-anonymous` / `public-named` / `likeness`), given on, how (written reply, form), revoked on, material connection (paid, free product, employee) | SQLite (it names a person) |
| Rendition | Entity | copy id + copy hash, format, renderer id + version, template id + version, params, output hash, `deterministic: bool`, approval | Artifact in repo; record in `.tract` |
| Voice | Rules (exist) + notes | avoid/replace are checks; voice notes guide agents only | `.tract`, `you.tract` |
| Brand tokens | Data | DTCG tokens: color, type, logo files | Product repo |
| Disclosure | Value object | kind (`material-connection`, `ai-realistic-media`, `ad`), required text, required position | Attached by checks, not by hand |

**Statement backing is the creative domain's core value object.** Today `claimsUsed` finds claims inside
text; it can't say "this sentence is opinion" or "this sentence is a customer's quote". Typing every
sentence lets the checks answer the questions that matter legally and commercially: is every factual
sentence backed, is every quote consented, is any opinion dressed as a number. *Assumption:* sentence
splitting plus explicit `{claim}` and `{quote:n}` cites is enough; matching by paraphrase stays a soft
check because it is a model-grade judgment done with word overlap.

## 5. Distribution: entities and value objects

| Object | Kind | Key attributes | Lives in |
|---|---|---|---|
| Surface | Entity (exists as card) | kind (`SURFACE_TYPES`), url, venue, owner (`own` / `third-party` / `machine`), agent-readable | `.tract` board |
| Venue | Entity | name, host, kind (search, answer engine, community, directory, registry, marketplace, social, inbox, ad network, partner site), profile | `you.tract` (shared across products) |
| Venue profile | Value object, versioned | limits (with unit and counting method), fields schema, cadence, conduct rules, compose template, source url, verified on, verified by | `you.tract` |
| Placement | Entity | rendition ids, surface, delivery path, ref, recipient (one-to-one only), budget (paid only), state, observed text hash | `.tract` (people-free); recipient link in SQLite |
| Recipient | Entity (exists as `Entity` person) | address, source of address, lawful basis, Article 14 notice given, suppressed | SQLite |
| Suppression | Value object | address or domain, reason (opt-out, bounce, complaint, asked), on | SQLite, never in git |
| Partner | Entity | company entity, terms (rev share, coupon), material connection, their surfaces | `.tract` + SQLite for the person |
| Referral program | Surface of kind `embedded` + offer term | reward, who earns it, disclosure owed by referrers who post | Product code + `.tract` |
| Query | Entity (exists as entity kind `query`) | text, audience, intent | SQLite / `.tract` |
| Answer observation | Value object | engine, query, date, product named, cited urls, statements about the product, contradicts claim ids | SQLite as evidence item |
| Budget | Value object | amount, currency, period, cap behavior, set by person | `.tract` |

**Placement is the missing join.** It is what a ref should point at, what an observation checks, what a
venue's cadence counts, what an outcome lands on and what a stale fact must find. Each of those is a
separate gap in round one; they are one gap.

## 6. Constraints by venue (current, with sources)

These are the inputs a venue profile holds. They change, which is the argument of section 11.

| Venue | Constraint | Kind | Status |
|---|---|---|---|
| X | 280 characters for non-paying accounts; no automated keyword replies; no duplicate or substantially similar posts across accounts you run | Platform limit, conduct | Verified ([X automation rules](https://help.x.com/en/rules-and-policies/x-automation), [authenticity](https://help.x.com/en/rules-and-policies/authenticity)) |
| Bluesky | 300 graphemes (code says 280) | Platform limit, counting by grapheme | Verified in round one |
| Threads | 500, counted in UTF-8 bytes per some docs, UTF-16 units per others | Platform limit, counting method disputed | Verified conflict ([Buffer](https://developers.buffer.com/guides/character-limits.md), [Ayrshare](https://www.ayrshare.com/docs/help-center/technical-support/character-limits.md)) |
| LinkedIn | 3,000 characters, ~140 before "see more"; bots that send messages or add contacts break section 8.2 of the User Agreement | Limit, conduct | Verified ([LinkedIn help](https://www.linkedin.com/help/linkedin/answer/a1341387)) |
| Reddit | Title 300; subreddit rules override site rules; no official 10% ratio found | Limit, per-venue conduct | Partly verified ([redship summary](https://redship.io/blog/reddit-self-promotion-rules-2026), secondary) |
| Product Hunt | Asking for upvotes, incentives or paid upvotes is banned; can remove the product and ban the maker | Conduct | Verified ([PH guidelines](https://help.producthunt.com/en/articles/3615694-community-guidelines)) |
| Google Search | Scaled content abuse applies however content is made; site reputation abuse; self-serving review markup earns no stars | Policy | Verified ([spam policies](https://developers.google.com/search/docs/essentials/spam-policies), [review snippets](https://developers.google.com/search/blog/2019/09/making-review-rich-results-more-helpful)) |
| Gmail (bulk, ~5,000/day) | SPF, DKIM, DMARC; one-click unsubscribe for marketing mail; spam rate under 0.3% | Inbox rule | Verified ([Google FAQ](https://support.google.com/mail/answer/14229414)) |
| Google and Meta ads | AI labels on AI-made image and video ads (Google, July 2026); synthetic realistic media disclosure in political ads | Ad policy | Verified ([Google](https://support.google.com/adspolicy/answer/17257106), [Meta](https://transparency.meta.com/policies/ad-standards/SIEP-advertising/SIEP/)) |

Law, which doesn't vary by venue and so doesn't belong in a profile:

| Law | Duty | Status |
|---|---|---|
| CAN-SPAM (US) | Commercial email, B2B included: no deceptive header or subject, identify as an ad, valid postal address, a working opt-out honored within 10 business days and live 30 days; up to $53,088 per email | Verified ([FTC guide](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business)) |
| FTC Consumer Reviews and Testimonials Rule, 16 CFR 465 | No fake or AI-invented reviews or testimonials, no buying them, no undisclosed insider reviews; civil penalties for knowing violations; warning letters sent December 2025 | Verified ([FTC Q&A](https://www.ftc.gov/business-guidance/resources/consumer-reviews-testimonials-rule-questions-answers), [Venable](https://www.venable.com/insights/publications/2025/12/ftc-signals-heightened-enforcement-of-new)) |
| FTC Endorsement Guides, 16 CFR 255 (2023) | Material connections (payment, free product, family, employment) disclosed clearly and conspicuously, in each post, on mobile too | Verified ([Federal Register](https://www.federalregister.gov/documents/2023/07/26/2023-14795/guides-concerning-the-use-of-endorsements-and-testimonials-in-advertising)) |
| GDPR Art. 6(1)(f), 14 | B2B outreach usually rests on documented legitimate interest; people whose data wasn't collected from them must be told the source within a month or at first contact | Verified as practice, from vendor guides ([tomba](https://tomba.io/blog/gdpr-cold-email)); assumption for any given regulator |
| EU AI Act Art. 50 | Deepfakes and AI text on matters of public interest labelled from 2 August 2026 | Verified ([Sidley](https://datamatters.sidley.com/2026/06/24/eu-ai-act-transparency-obligations-preparing-for-compliance-by-2-august-2026/)) |

## 7. Invariants

Numbered so later docs can cite them. "Enforced" says where. None of these may be decided by a model.

| # | Invariant | Enforced by | Exists? |
|---|---|---|---|
| I1 | An approval counts only for the exact words it was given to (hash) | `approveAsset` | Yes |
| I2 | A placement's approval also binds the surface and recipient: same words, new place, new yes, unless the rendition is deterministic and the venue is on a list the person pre-approved | Placement hash | No (today: recipient only) |
| I3 | No factual statement goes out unless its claim is verified; no number without a claim or the offer | `checkCopy` | Yes |
| I4 | A deterministic rendition of approved copy inherits the approval; its text must be a subset of the approved text (template text excluded); a generative rendition (AI image, voice, video with invented scenes) needs its own yes | Renderer contract + text extraction | No |
| I5 | Editing copy revokes its approval and every rendition's; placements not yet out fall back to waiting | Hash cascade | Partly (copy only) |
| I6 | A quote placed publicly needs consent whose scope covers it (named vs anonymous, likeness); revoked consent flags every live placement | Consent check | No |
| I7 | A quote from a person with a material connection carries the disclosure in the same placement | Disclosure check | No |
| I8 | No invented testimonial, rating or review; a statement typed `quote` must resolve to a stored quote with a source url | Statement backing | No |
| I9 | Commercial email has a postal address, an opt-out and an honest subject; a suppressed recipient blocks approval with no override | Email checks + SQLite suppression | No |
| I10 | A one-to-one placement to a scraped address records the source and the notice line (GDPR Art. 14) | Recipient record | No |
| I11 | A placement that would break a venue's platform limit can't be approved (the venue would reject or truncate it) | Venue profile limits | Inverted today |
| I12 | A venue's cadence rule counts past placements there; breaking it needs a reason | Cadence check | No (ADR 0001 names a cooldown; code has none) |
| I13 | Nothing commits money: a paid placement is created paused or as a draft in the person's account, under a budget the person set | Delivery path | No |
| I14 | A live placement whose observed text differs from what was approved raises an alert | Observation | No |
| I15 | A fact going stale flags every placement that states it, with the surface and the fix | `ClaimRevised` + placements | Partly (copy only) |
| I16 | Realistic AI-made people, voices or events carry the AI label where law or the venue requires it | Disclosure check | No |
| I17 | Agents never approve, deliver, publish, spend or record consent (ADR 0001) | MCP name test | Yes for names |

I6 to I10 are why **consent, suppression and recipient basis live in SQLite**: they name people (ADR 0002).
The `.tract` file only ever holds a consent id and its scope, never the person.

## 8. Lifecycles

**Copy** (format-neutral words):

| From | To | Caused by | Notes |
|---|---|---|---|
| none | suggested | agent | `suggestAsset` (exists) |
| suggested | draft | person accepts | exists |
| draft | approved | person, with all hard checks passing or limits overridden with a reason | exists |
| approved | draft | any edit | hash mismatch (exists) |
| approved | stale | system: a claim it states changes, consent it uses is revoked, a rule it breaks is added | new: today only alerts, copy keeps "approved" |
| any | retired | person | new; keeps history, ends placements |

**Placement** (where most new states live):

| From | To | Caused by | Notes |
|---|---|---|---|
| none | planned | agent or person | a surface and a rendition chosen |
| planned | ready | system | copy approved, renditions derived, venue checks pass |
| ready | handed off | person clicks the delivery path (opens compose, opens PR, opens portal) | handing off isn't being out |
| handed off | out | person confirms, or a merge lands, or an API read finds it | today's `delivered` |
| out | live | system observes the surface and the text matches | new: the first state Tract proves |
| live | drifted | observation: text differs, listing edited by the venue, page 404 | new |
| live | stale | a fact, consent or venue rule it depends on changed | new |
| drifted, stale | ready | person approves the fix | the fix is a new rendition, same placement and ref |
| any | withdrawn | person removes it | for posts, a person deletes it; Tract records it |

"Observed" and "stale" are states of the **placement**, not of copy: the same approved words can be live
on the site and drifted in a directory at once.

## 9. Domain events

Today four events exist (`DomainEvent`, `src/core/types.ts`). These are the ones the two domains need.
Each crosses a context boundary; that's the test for being an event rather than a function call.

| Event | Raised by | Consumed by | Effect |
|---|---|---|---|
| `CopyApproved` | Truth | Creative renderers | derive deterministic renditions |
| `CopyRevoked` | Truth | Placements | renditions and unsent placements fall back |
| `RenditionDerived` | Renderer port | Placements | placement can become ready |
| `PlacementHandedOff` | Canvas | Signal (cadence count, recipient touch) | starts the clock for observation |
| `PlacementObserved` | Signal | Canvas | live, or drifted with the diff |
| `ConsentGiven` / `ConsentRevoked` | Signal (person data) | Truth, Canvas | quote usable / live placements flagged |
| `RecipientOptedOut` | Signal | Canvas | suppress; open drafts to them blocked |
| `VenueProfileChanged` | Portfolio | every product's placements there | re-check; tighter rules apply at once |
| `AnswerObserved` | Signal | Truth (as evidence), Canvas | an AI answer that contradicts a claim opens a page fix |
| `OutcomeRecorded` (by ref) | Signal | Experiments, Performance | lands on the placement, so on surface and copy |
| `BudgetSet` / `SpendObserved` | Canvas / Signal | Canvas | pause suggestion when spend nears the cap |
| `CodeClaimChanged`, `ClaimRevised` | Truth (exist) | placements via copy | I15 |

## 10. Evidence and provenance chain

```
outcome ──ref──▶ placement ──▶ rendition(s) ──hash──▶ copy (approved hash)
                    │                 │                   │
                 surface          renderer+version     statements
                 venue profile    template+version       ├─ claim ─▶ anchor fingerprint (code, Stripe, url)
                 recipient basis                          ├─ quote ─▶ signal source url ─▶ consent (SQLite)
                 (SQLite)                                 ├─ offer
                                                          └─ opinion (no proof, flagged if it holds a number)
```

Every link is a hash or an id, so any public sentence can be walked back to the commit, the person's yes,
the customer's words and their permission. *Assumption:* this chain, not the generation, is what a buyer,
a regulator or a platform reviewer would ask for, and no marketing tool holds it.

## 11. Channels: code, data or discovered? The line

**Evidence that hardcoding drifts:** the code says Bluesky stops at 280 (it's 300); Threads' counting
method is disputed between bytes and code units; Reddit rules differ per subreddit and change without
notice; Google's July 2026 AI-label setting didn't exist a year earlier. A list of channels in TypeScript
can't keep up with a few hundred venues, and AGENTS.md's "new channels go in `channels.ts`" turns every new
venue into a code change.

**Evidence that discovery alone is dangerous:** a model that reads a help page can loosen a limit by
misreading it, can invent a compose URL that sends text to the wrong host, and can't be held to CAN-SPAM.

**The line:** split what a channel is today into three layers, by what happens when it's wrong.

| Layer | What's in it | Form | Who changes it | When wrong |
|---|---|---|---|---|
| 1. Invariants | I1 to I17: approval binding, facts, consent, suppression, legal email fields, disclosures, no spend, no send | Code in `src/core`, tested | Engineers, through review | Legal or irreversible harm. Never discovered |
| 2. Delivery paths | A closed set: `repo-merge`, `compose-link`, `draft-in-account` (Gmail, Stripe, ads paused), `form-packet` (fields to paste into a portal), `log` (a call, in person) | Code, one adapter each | Engineers | Something leaves without a yes. Never discovered |
| 3. Venue profiles | Limits with unit and counting method, field schema, compose URL template, cadence, conduct rules, disclosure needs, each with source url and verified date | Data in `you.tract`, seeded from code defaults | Agents propose; a person confirms; re-verified on a schedule | A rejected or removed post, a ban. Discovered and kept fresh |

Four rules keep layer 3 safe:

1. **Tighten freely, loosen with a person.** A discovered rule that adds a constraint (a lower limit, a
   cadence, "no links") applies at once as a proposal-in-force. One that removes or raises a limit waits for
   a person's yes. Safety only moves one way without a human.
2. **A profile is a claim with a url proof.** It goes stale like a fact, and re-reading the source page
   must fingerprint the page's content, not its address (the url-anchor flaw in `readAnchor`, synthesis
   section 2).
3. **Compose templates only point at the venue's own host,** which the person confirmed once. A
   discovered template can't introduce a new host.
4. **Unknown venue, safest defaults.** A placement on a venue with no profile gets the strictest generic
   limits, no cadence override and a `form-packet` path: the person pastes it by hand.

**Where each limit in `channels.ts` lands:**

| Today | Becomes |
|---|---|
| `post_len` 280, soft | Venue limits per venue (X 280, Bluesky 300 graphemes, Threads 500), hard: the venue enforces them |
| `subject_len` 35, hard | Craft advice, soft |
| `body_len` 150 words, hard | Craft advice or a rule the person set |
| `title_len` 70, hard | Craft advice: Google truncates by pixel width, no fixed limit (assumption, widely documented) |
| `listing_len` 500, hard | Per-directory field schema from the venue profile |
| hero rules | Rules on the homepage surface's hero slot, owned by the person |

So `Check.hard: boolean` becomes `Check.tier`: `law` and `invariant` (never overridden), `venue` (never
overridden: the venue will reject it), `rule` (the person's own, overridable with a reason), `craft`
(advice). Today's single flag conflates them, which is how the one real platform limit ended up soft.

## 12. Responsibility classification

| Responsibility | Deterministic | Reasoned | Discovered | Generated | External | Observed | Learned |
|---|---|---|---|---|---|---|---|
| Approval binding, hash cascade | ● | | | | | | |
| Fact, number, quote, consent, suppression checks | ● | | | | | | |
| Legal email fields, disclosures present | ● | | | | | | |
| Statement typing (cited) | ● | | | | | | |
| Statement typing (paraphrase, contradiction) | soft | ● | | | | | |
| Message hierarchy fit (does this copy serve the promise) | | ● | | | | | |
| Venue limits and conduct rules | enforced | | ● | | | | |
| Which venues an audience uses | | ● | ● | | | | ● |
| Copy drafts, variants, angles per audience | | | | ● | | | |
| Deterministic renditions (OG card, caption, JSON-LD, listing fields) | ● | | | | ● (Satori, renderers) | | |
| Generative renditions (images, voice, video) | | | | ● | ● | | |
| Delivery handoff | ● | | | | ● (Gmail, GitHub, ad accounts) | | |
| Live text, listing state, AI answers | | | | | ● | ● | |
| Search impressions, referral visits, outcomes by ref | | | | | ● | ● | |
| Which surface, angle and format work | | | | | | | ● |
| Cadence and timing advice | enforced rule | ● | | | | | ● |

**Never left to a model:** whether a claim is verified; whether consent covers a use; whether a recipient
is suppressed or has a lawful basis; whether commercial email has its legal fields; whether a disclosure
is present; whether words changed since approval; whether a limit may be loosened; whether money is
spent; whether anything leaves. A model may *flag* any of these; it may never *clear* one.

## 13. Pressure-testing the 13-object kernel

Verdicts for these two domains only.

| Kernel object | Verdict | Why |
|---|---|---|
| product | Holds | |
| offer per GTM | Holds, and absorbs the message hierarchy | Promise, pillars and claims already form the tree; a "messaging framework" is a view |
| audience | Holds; gains venues | An audience's venues (where they talk, search, ask AI) belong on it |
| person/company | Holds; gains recipient basis, consent, suppression | All people data, SQLite |
| claim with typed proof | Holds; venue profiles reuse it | A venue rule is a claim about a third party with a url proof |
| evidence item | Holds; absorbs quote, answer observation, live-text observation | One shape for "something seen, with a source and a date" |
| copy with delivery | **Split** | Copy keeps words, statements, approval. Delivery moves to placement |
| surface | Holds; gains venue as a surface that contains surfaces | No separate venue table needed in the kernel |
| bet with arms | Holds | A copy variant is an arm; the arm's placements carry refs |
| decision | Holds | Approve, override with reason, consent recorded by person, budget set |
| outcome | Holds; lands on placement | Not on copy: copy is in many places |
| run | Holds | |
| rule | Holds; scope extends to `venue:<id>` and time (cadence) | |

**Genuinely new primitives:**

| Primitive | Needed because | Removes |
|---|---|---|
| **Placement** | The join every gap points at: refs per place, cadence, observation, outcomes, stale-fact reach, the listing kind, partner pages | `Asset.file`, `.to`, `.delivered`, `.published`, `.replies`; `ASSET_CHANNEL`; the separate listing gap; per-surface refs as a special case |
| **Rendition** | Approval inheritance needs a derivation record; without it every format is a fresh yes or an unchecked one | Per-format copy duplicates; "is this image true" as an unanswerable question |

Consent, suppression, disclosure, budget and venue profile are **value objects** on existing primitives,
not primitives. The coherence test in [exploration.md](../../exploration.md): two added, and the copy/delivery
fusion, `ChannelId` as a user concept, and four special cases removed.

**Compositions, not objects:**

| Word people use | Is | Composed of |
|---|---|---|
| Campaign | A view | one bet arm + its copy + its placements over a time window |
| Launch | A view | placements created from one `CopyApproved` for a shipped change |
| Channel | Split | delivery path (code) + venue profile (data) + rendition format |
| Listing | A placement | rendition (`listing-fields`) on a directory surface, delivery `form-packet` |
| Registry entry | A placement | rendition (`server.json`) on a registry surface, delivery `repo-merge` + CI |
| SEO page | A placement | rendition (page + JSON-LD) on an owned surface, delivery `repo-merge` |
| Ad | A placement + budget | delivery `draft-in-account`, created paused |
| Outbound sequence | Several placements | each one-to-one, each its own yes or one template yes (open decision) |
| Partner program | Company + terms + placements | placements on their surfaces, disclosure I7 on their posts |
| Referral loop | A surface of kind `embedded` | code in the product; offer term; disclosure owed by posting referrers |
| Testimonial | A statement | quote + consent + optional likeness rendition |
| Messaging framework, brand book | Views | offer tree; voice rules; brand tokens |
| AI visibility report | A view | answer observations per query over time |

## 14. Human and agent affordances

| Action | Person | Agent |
|---|---|---|
| Draft copy, variants, angles | yes | yes, as suggestion |
| Approve copy; override a `rule` tier limit with a reason | yes | never |
| Derive deterministic renditions | automatic on approval | trigger only |
| Make generative renditions | approve each | generate |
| Plan placements | yes | yes |
| Hand off (open compose, open portal, open PR) | yes | never |
| Merge a PR of placements | yes (the yes) | open the PR |
| Record consent, mark opt-out | yes (or by the recipient's own reply, parsed) | propose only; never record |
| Propose a venue profile | yes | yes; tightening applies at once |
| Loosen a venue rule | yes | never |
| Set a budget, start spend | yes | never; may draft paused |
| Observe surfaces, ask answer engines | | yes, scheduled |
| Read outcomes by ref | | yes |

## 15. External capability requirements

| Need | Capability | Delivery path | Notes |
|---|---|---|---|
| Image renditions | Satori (verified in round one), Canva, Figma via MCP | file in repo | deterministic when from a template |
| Video | Remotion (verified round one) | file | generative parts need their own yes |
| Structured data, llms.txt, sitemap, IndexNow | code in the repo | `repo-merge` | ping in the person's CI |
| Email | Gmail drafts (exists) | `draft-in-account` | bulk sending stays outside Tract |
| Social | Intent and compose URLs | `compose-link` | X, Bluesky exist; LinkedIn, Reddit, HN as profiles |
| Directories, marketplaces | Their portals | `form-packet` | few APIs; an agent may fill a browser form only up to the submit button (assumption, needs a policy) |
| Registries | MCP Registry publisher CLI (round one) | `repo-merge` + CI | |
| Ads | Google Ads, Meta via person's account | `draft-in-account`, paused | read spend through connectors |
| Observation | Fetch, Playwright, Search Console, answer-engine queries | read | Playwright snapshot is blocked by today's read-only filter (synthesis section 2) |
| Outcomes | PostHog, Stripe `client_reference_id` (verified round one) | read | |

## 16. Cross-domain relationships

| Other domain | Gives these two | Takes from these two |
|---|---|---|
| Research | Quotes, venues where buyers talk, queries, rival snapshots for comparisons | Answer observations, drift as evidence |
| Strategy | Offer, promise, pillars, audiences, rules | Which messages fail in the market |
| Product truth | Verified claims | Pressure to back sentences buyers respond to |
| Revenue and customers | Recipients, lifecycle stage, suppression | Placements to one-to-one recipients, refs |
| Experiments | Bet arms | Placements per arm, refs, outcomes |
| Portfolio | Venue profiles shared in `you.tract` | Which venues and formats work across products |

## 17. Composition opportunities

Not new features; consequences of the model.

- **One yes, many places.** `CopyApproved` → deterministic renditions → placements on every venue whose
  profile accepts them. A launch becomes one approval and N handoffs. Risk: the yes is weaker per place,
  which I2's pre-approved venue list bounds.
- **Venue profiles compound across the portfolio.** A subreddit's rules learned for product A apply to
  product B, and cadence counts the founder's placements across both: r/SaaS sees one person, not two
  products. *Assumption:* most bans for solo founders come from cross-product over-posting.
- **Observation closes I14, I15 and AI visibility with one mechanism.** Reading a surface and comparing to
  the approved hash, and reading an answer engine and comparing to claims, are the same job.
- **Consent turns support replies into testimonials.** A reply that says "love it" becomes a quote; asking
  permission is a one-to-one placement; the "yes" reply is parsed and the person records it.
- **The provenance chain is itself a surface.** A public page listing each claim on the site with its proof
  (round one's "public proof") is a rendition of the chain. *Speculation:* also a compliance artifact
  under 16 CFR 465.

## 18. Open questions for Jacob

1. Does a deterministic rendition inherit approval (I4), or does each format need a look? The model says
   inherit; the yes gets weaker.
2. Does a pre-approved venue list (I2) count as the yes for posting the same approved words there?
3. Is one template yes allowed for one-to-one outbound, with a sample shown? Round one left this open; I9
   and I10 still apply per recipient.
4. Should `you.tract` hold venue profiles (shared, in git, people-free), or should they live in a public
   shared registry across Tract users? The second compounds more and needs hosting.
5. Can an agent fill a directory's form up to, but not including, the submit button?
6. Should copy have a `stale` state, or stay "approved" with an alert as today?

## What I'd test first

Split `Check.hard` into tiers and move the six channels' limits to the right tier. It's a day's change,
fixes the inversion found in section 2, and tells us quickly whether `venue` as a data-backed tier holds up
when a second venue (Threads, LinkedIn) is added as a profile rather than as code. If adding a venue still
needs a TypeScript change, the line in section 11 is in the wrong place.

## Sources

- FTC: [CAN-SPAM guide](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business), [Reviews and Testimonials Rule Q&A](https://www.ftc.gov/business-guidance/resources/consumer-reviews-testimonials-rule-questions-answers), [Endorsement Guides 2023](https://www.federalregister.gov/documents/2023/07/26/2023-14795/guides-concerning-the-use-of-endorsements-and-testimonials-in-advertising), [Venable on Dec 2025 letters](https://www.venable.com/insights/publications/2025/12/ftc-signals-heightened-enforcement-of-new)
- Google: [spam policies](https://developers.google.com/search/docs/essentials/spam-policies), [self-serving reviews](https://developers.google.com/search/blog/2019/09/making-review-rich-results-more-helpful), [sender guidelines](https://support.google.com/mail/answer/14229414), [AI labels in ads, July 2026](https://support.google.com/adspolicy/answer/17257106)
- Meta: [political and social issue ads](https://transparency.meta.com/policies/ad-standards/SIEP-advertising/SIEP/)
- X: [automation rules](https://help.x.com/en/rules-and-policies/x-automation), [authenticity](https://help.x.com/en/rules-and-policies/authenticity)
- LinkedIn: [prohibited software](https://www.linkedin.com/help/linkedin/answer/a1341387)
- Product Hunt: [community guidelines](https://help.producthunt.com/en/articles/3615694-community-guidelines)
- Limits: [Buffer](https://developers.buffer.com/guides/character-limits.md), [Ayrshare](https://www.ayrshare.com/docs/help-center/technical-support/character-limits.md); Reddit: [redship](https://redship.io/blog/reddit-self-promotion-rules-2026) (secondary)
- GDPR outreach: [tomba](https://tomba.io/blog/gdpr-cold-email) (vendor, secondary)
- EU AI Act Art. 50: [Sidley](https://datamatters.sidley.com/2026/06/24/eu-ai-act-transparency-obligations-preparing-for-compliance-by-2-august-2026/)
