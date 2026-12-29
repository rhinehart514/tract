# What a capability says about itself

A capability is anything Cofork or a pack can do. Written once, it's in the app, the API, MCP and the CLI with no
further work. That part is true today: acts in `src/env/acts.ts` and packs
(`src/protocol/README.md`). What's missing is most of what an agent needs to choose well and a person needs to trust.

| Field | For `publish a page` | Today |
|---|---|---|
| Label, and what happens | "Put a page up" | Yes |
| Input | offer, words, address | Yes, JSON Schema |
| How to undo it | "Take it down", in seconds | Yes, as a sentence. **Add** the act that does it |
| Whether it spends | the most it may cost, each time | Yes, for packs, since goals |
| What it gives back | address, deployment id, tracking id | **Missing.** Add `gives`, JSON Schema. `did` carries it as `got` |
| What it needs | "website: write" | **Missing.** Add `needs`, names a person grants once and can take back |
| How to know it worked | the page answers; a test visit arrives | **Missing.** Add `proves` |
| How reliable it's been | 41 of 43 worked, $0.02 each | **Missing.** Worked out from what happened, never declared |

## Proof, not a report

`proves` names checks Cofork runs itself once the maker says it's done. A few kinds, none of them code from the
pack: an address answers; a page has these words; a test event arrives; a Stripe object exists and matches; a pull request is
merged. An act is **done** when its maker says so and **proven** when Cofork saw it. Both show. A goal counts the first and trusts
the second.

An act with no `proves` is still allowed. It says "nobody checked".

## Getting started

Seven areas from the direction, as packs over what exists and not as code in Cofork:

| Area | First pack |
|---|---|
| Research | Built in: ideas, quotes, finding people |
| Product | Built in: a change to the code as a pull request |
| Distribution | One paid channel |
| Experimentation | Built in with [live.md](live.md); PostHog where it's already used |
| Revenue | Stripe: payment links, receipts, refunds |
| Analysis | What PostHog, Vercel and Search Console already file |
| Operations | Resend, to people who opted in. Its rules forbid cold email |

## Done when

1. An agent that has never seen a pack picks the right act and fills it from `~` alone, in a scored run.
2. An act whose maker lied about finishing shows as not proven.
3. Adding a pack puts its acts in the app, API, MCP and CLI with no change to Cofork. *(True today.)*
