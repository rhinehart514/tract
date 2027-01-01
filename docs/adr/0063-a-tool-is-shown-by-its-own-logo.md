# A tool is shown by its own logo

Date: 2027-01-01

Builds on [0061](0061-one-model-of-a-business.md) and [0062](0062-open-knowing-what-theyve-built.md).

## What was wrong

A business runs on other companies' tools: it's found on Reddit, paid through Stripe, hosted on Vercel. Cofork named them in small gray words, or as "card payments", and drew a plain icon. Somebody looking at their own business didn't recognize it.

Jacob, 2027-01-01: "Can we use actual visualizations and icons from these from external different things? ... where we understand and use their logos in visualizations that make it more coherence for the user that is using this tool."

## The decision

**Which tool something is, is known in one place** (`src/core/brands.ts`). An address, a name or a sentence goes in and a tool comes out, or nothing. A tool named with an everyday word (Square, Linear, Notion) only counts in a sentence that uses it as a place or a means: "through Square", never "a square box".

**It's part of the model, not of the drawing.** Each part of a business carries what it leans on (`Part.uses`), what that does there, where it was seen, and whether anything was ever read from it. The picture, the list beside it and what an agent is told all come from that.

**A dashed tile is a tool nothing was read from.** Stripe in the code is not money from Stripe. Beside a sum, a logo is solid only when a payment in it came through that tool. Anything else would look like proof.

**One look everywhere** (`web/src/logos/Logo.tsx`): the logo in its own colours on a small white tile with a hairline. One we don't know gets a plain icon, never an invented logo.

**The files are in the app.** Showing a logo asks nobody for it, so no outside company learns which tools a business runs on. `scripts/logos.ts` fetches them by hand, from Simple Icons and svgl, and refuses a file with a script or an outside link in it. Where each is from is written beside them.

## What was considered

- *A logo service or each site's own favicon.* It covers everything, and tells an outside company what each person runs on, every time a page opens. It also fails offline.
- *One-colour logos, to keep the screen quiet.* Calmer, and harder to recognize, which was the point.
- *A page of logos to connect.* A gallery. What was wanted was the business itself, recognizable.

## Not done

- 122 tools are known. Any other gets a plain icon. Three with only a written-out wordmark (Cal.com, Typeform, Nextdoor) can't be read at this size and were left out.
- A business's own logo isn't read from its project yet.
