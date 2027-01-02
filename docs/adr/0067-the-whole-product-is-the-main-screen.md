# The whole product and its state is the main screen

Date: 2027-01-02

Status: built on a branch. How the picture is laid out is being designed again for a product that is mostly the work its agents do. Replaces Home as an inbox ([0059](0059-a-business-is-its-drawing-and-the-next-change-is-ready.md)) and the business drawing as the first thing a product opens on ([0060](0060-the-business-is-a-model-and-the-canvas-is-a-view.md)).

## The decision

**A product opens on itself.** What it's made of, what's known of each part, the one thing that needs the person, and who's working where are one screen. `#/` is every product, each small. An address that names nothing opens the product they were on last.

**What it's made of is read from its code, and a part is not always a page.** `src/core/picture.ts` gives each part a sort: page, agent, workflow, call, review, code, data, timer or service. Only a Next.js product's pages, its code, its tables, its timers and its services have a reader today. Nothing else in the product asks for a page: facts, sentences, agents' words and typed changes work on any sort.

**Only a source says something is so.** Changed is git, checked and live are GitHub, visits and errors are a counter or somebody who filed them, and money is a payment. Each is said with whose it is. What no source says is unknown, with the way to connect it. Payments read and not confirmed are shown as that, apart from paid. Nothing is ever called stuck or half built, and no change is said to have caused anything.

**An agent is shown as its own word.** It's on the part it says ([0066](0066-an-agent-says-which-part-its-on.md)), or the one the person moved it to, which holds until it says something new. One that hasn't said stands beside the parts. Whether it's running, waiting or idle is what `claude agents` and `t3 thread` print; neither tool's settings are touched. Stop and Pause are there only on work Cofork started.

**One thing leads.** Somebody who wrote, then something failing, then an agent's question, then the rest of what waits, then who's next. Their words are shown before the answer, which can be changed. One press is a yes to exactly those words, copies them and opens where they go. Cofork still sends nothing.

**The layout is apart from everything it draws.** `web/src/whole/layout/` is the only place that says where a part goes, behind the three names in its `index.ts`. The data, the facts, the lead card, the typed line and the sheets don't know how it's arranged.

## Where things went

| It was | It is |
| --- | --- |
| What's ready, on Home | The lead card of the product it's about, with all of them behind its count. What's about no one product is on every product |
| The business drawing | `?at=business/now`, from Kept and from what was paid |
| Who they're waiting on | Waiting to hear, by name, with They replied and They paid |
| What goes on without them, for one product | Without you. Agents keeps it for all of them until each job has a better place |
| Everything on record | Kept, with the numbers day by day |

## Not done

- No reader for the agents, workflows, model calls and reviews inside a product.
- Agents still aren't told to say which part they're on.
- One product is read at a time, and only Next.js ones have pages.
