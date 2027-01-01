# An offer is tried on everyone on record before anyone is written to

Date: 2026-12-31

## What was wrong

Jacob decided on 2026-12-31 that Cofork is where a person thinks, shapes the business and sees the market's answers, with coding agents doing the work behind it. Shaping a business there was slow: a price was changed in one place, who it suits was worked out by asking an agent, and the letter was written again. The answer came minutes later, when it came.

The records of ADR 0056 already hold what real companies say about themselves. Nothing used them to answer "who would this be worth it to?" while the offer is still being shaped.

## The decision

**A tenth surface, `offer`.** It is a model, whose cases are the ways of selling it, and a rule for who comes out ahead. The rule reads the model's numbers and each record's own fields, so every company gets its own answer. `src/core/offer.ts` does the sums; the app runs it on each drag, and an agent reading the surface gets the same words.

**Pure arithmetic, so the answer is there in the same frame.** No model is called and nothing is looked up while a person drags.

**What nobody has read stays unknown.** A company with a missing field is "can't be told yet", with the field named. It is never counted as a yes or a no.

**It says "comes out ahead", never "would buy".** Inputs that rest on nobody's reading are marked as guesses, and the bars are hatched. A bar goes solid when that company has paid.

**What came back sits under it.** Each step is read from the record, and it says how often the ones the sums picked went further than the ones they didn't. That is the only thing that shows whether the sums mean anything.

**Nothing new can send.** Drafting uses the `draft` act, which waits for a person.

## What was considered

- *A screen made for the one business that asked.* Faster, and worth nothing to the next business.
- *A made surface, with an agent's own page inside.* It can't read every record on each drag, and each would do the sums its own way.
- *Asking a model to play each customer.* It would sound sure about people it has never met. Nothing in it could be checked.

## Not done

- There's no way to start one by hand. An agent sets it up, and a person shapes it.
- It reads one page of records. A list of thousands needs the sums done on the server.
- Marking somebody written to or paid is still done on their record.
