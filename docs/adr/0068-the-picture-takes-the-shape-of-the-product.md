# The picture takes the shape of the product, and the product speaks from one place

Date: 2027-01-02

Status: built on a branch. Decides what [0067](0067-the-whole-product-is-the-main-screen.md) left open.

## The decision

**One frame, four shapes.** A product that is mainly pages shows its pages, who looks at them and what holds them up. One whose AI does work for customers shows that work and where a person checks it. A mix shows both, and anything else shows its parts. Every shape holds every part; it only says what stands in front. `src/core/shape.ts` picks it from the code and from what's counted, and says why in a few words. The person changes it with a tap (`show-as`, a person's act only), and their choice wins.

**The AI's work is read, never guessed.** `src/core/aisteps.ts` finds agents, workflows, calls to a model and places a person's yes is asked for, in JavaScript, TypeScript and Python. It needs a known import or a model provider's address in the same file. Anything short of that says "Not sure" and why. It doesn't count toward the shape.

**No jobs seen yet.** Nothing reports a product's jobs to Cofork. The picture shows what the code can do, in a dashed outline, and says so. It's filled in only when numbers already on record count jobs. There's no new way to report them here.

**One line, not a curve.** A person checks above it, AI works below. An earlier drawing used a curve that dipped, and people who hadn't seen it before read the dip as a crash. Visits lost their joined shape for the same reason: each page has its own mark, because who went from one page to the next isn't known.

**The product speaks from one panel** (`web/src/whole/Voice.tsx`): its name and the agents on it, the one thing it needs, and the line to answer or say something else. What's typed is answered where it was speaking. The agents there are the same ones on the picture.

## Where an agent for the whole product goes

Nothing on screen says there is one. When there is, it has the panel:

| It needs | It goes |
| --- | --- |
| On or off, its limit, stop | `Crew` in `Coders.tsx`, the row with the product's name |
| Its latest words | `Voice`'s `lead`, as a kind of `Lead` in `deck.ts`, so it takes its turn with what else waits |
| A line to talk to it | `Voice`'s own line, in place of handing each ask to a new agent |

## Not done

- Nobody reports jobs, so the filled-in work picture has only been seen in tests.
- Steps reached through a helper of the product's own are "Not sure" at best.
- Languages other than JavaScript, TypeScript and Python have no steps read.
