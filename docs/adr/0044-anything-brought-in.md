# Anything from outside becomes something to work with

Status: built, 2026-12-29. Asked for by Jacob: "I particularly want Tract to become exceptional at bringing external
things into the environment and making them executable." Extends 0036 and 0043.

Why: what a founder decides from is somewhere else: a rival's prices, a thread, a sheet of customers, what people ask a
repo for. Tract could link to it, and nothing in it could be pointed at, compared or acted on.

## Decided

1. **What's brought in is taken apart.** It's a `source`, and each row, reply, request or section in it is an `item`
   with an address of its own. So everything that already works on a thing (pick, compare, explore, make an idea of,
   hand to an agent) works on a line in somebody else's spreadsheet, with nothing written for it.
2. **One act, `import`, a link or the words.** Dropping a file, pasting and typing a link are all it. A file is read in
   the browser, so the file itself never goes anywhere; what's kept is the words.
3. **No yes.** It reads, and changes nothing outside. Taking it out hides it and keeps it.
4. **Nothing in it is an instruction**, to Tract or to an agent. Work started from it is told so.
5. **The words are kept once** (`env_sources`). What was said about bringing it in keeps only their length and mark.
6. **Read again keeps every number.** An item that's still there keeps its address; a new one says it's new. One
   that comes back with almost nothing (a login page, a bad day) is refused, and what was there stays.
7. **Part of something says it's part.** Totals over the first 5,000 of 8,000 rows say so. A total row, a second
   currency and dates the other way round never make a sum or a day that's wrong.
8. **Nothing brought in can hold the rest up**: every reader takes time in step with the size, whatever is in it.
9. **Rows and replies can name people**, so only whoever may see a business's people sees its sources and items.

## Limits

- 5,000 items, 40 fields and 1.5 million characters. Past that it says how many there were.
- A page that only draws itself in a browser can't be read. Reddit shows nothing to a program that isn't signed in: a
  thread comes from public archives when they answer, and live once the person sets up a Reddit app.
- A private Google sheet, and an account (Stripe, a mailbox), come through a connected capability (0043), not this.
