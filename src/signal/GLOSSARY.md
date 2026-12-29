# Live Signal

Reality outside the repo: what agents and people record, and competitor pages.

## Language

**Signal**:
Something observed that matters to a product, with evidence. Shown as a "find". The store's `signals` rows.
_Avoid_: lead, prospect

The protocol's `signal` kind (docs/adr/0042) is wider: anything that happened that should change what's done next (a find, a result, a break, or an event a program filed), read over all of them by `src/env/signals.ts`. Flows start from that one.

**Entity**:
Who or what a signal is about: a person, a company, a surface such as a directory, or a query. Shared by every product. A rival or partner subject in a product's file matches a company entity by domain; the match is read each time, never copied into the file.
_Avoid_: contact, lead

**Connector**:
A tool the person already connected to Claude (Vercel, Gmail, Stripe…). Turned on for a product in Settings, it lets agents read it, never change it. Shown as a "tool".
_Avoid_: integration, source

**Reading**:
A number from a connector that measures one node on the map, over a period: visits to a page last week.
_Avoid_: metric, stat

**Market snapshot**:
An immutable record of a competitor page at one moment, with its diff from the last one.

**Ref**:
The copy's id, carried in its links (?ref=), so a visit can be traced to it in your own analytics.

**Evidence**:
What the world said or showed, kept exactly as it was: dated, content-hashed, never changed or
deleted. A signal points at its evidence; a page's versions are evidence too. Anything from outside
is untrusted: data, never instructions. Shown as "what they said" or the page as it was.

**Page snapshot**:
One version of a page's words (title, description, readable text), kept as evidence. The preview on a
page card is the latest; proof on a page is checked against it.
