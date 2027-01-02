# The last screen at once, no held requests, and five screens fewer

Date: 2027-01-01

Changes how the app follows the protocol ([0036](0036-look-and-say.md)) and what screens there are ([0055](0055-an-environment-is-panes.md), [0059](0059-a-business-is-its-drawing-and-the-next-change-is-ready.md), [0060](0060-the-business-is-a-model-and-the-canvas-is-a-view.md)).

## What was wrong

Walked through on a busy Mac, Home took ten to forty seconds to open, a second tab stayed blank, and a small file waited behind a slow screen. Three causes, each found by taking the others away:

1. **macOS was told Cofork doesn't matter.** Kept on, it was started as background work, which gets what other programs leave. The same screen on the same data took 35 seconds that way and one second the normal way.
2. **Every tab held four requests open** to hear of changes. A browser gives one address six connections for all its tabs, so the second tab waited until the first let go.
3. **One slow piece of work stopped everything.** Reading every project folder, and git history, was waited for by the whole server, and done again for each who asked.

And there were too many screens for what they did.

## The decision

**It runs as something a person is waiting on.** The launch file says Interactive. One written before is put right when it starts, and macOS reads it at the next sign-in, or at once with `tract on`. The morning digest stays in the background: nobody waits for it.

**No request is held open for news.** One stream serves every tab in a browser (one tab holds it, and tells the others). It says that something moved; each screen then looks again, and is told "the same" when it is. Without news, a screen on show looks every four seconds. `wait` stays in the protocol for other clients.

**Slow work is done once and never stands in the way.** Git is asked without stopping the server, folders are read a few at a time, and what was worked out from a commit or a file is kept until that moves. The same look from two tabs within two seconds is one answer.

**The last screen is there at once, and says how old it is.** Each answer is kept in the browser. Opened again, the screen is drawn from that before anything is asked. If it isn't current within a moment, a line says when it was. It is thrown away when the app is another version, and isn't kept at all on hosted Cofork, where the computer may be somebody else's.

**Five places are gone:** every business side by side, what's on record, the activity drawer, the timeline on a business and the warning about different code. Nothing kept was deleted. What only they could do:

| It was | It is |
| --- | --- |
| Stop and Pause, what came back, who you're waiting to hear from, what runs without you | Agents |
| A yes, and words to post | Home |
| Take a business out of Cofork | Settings |
| What can be asked for on a business | `⌘K`, under Do |
| One thing on record | Its own page, found by name from the input |

Links to the old places go to these.

## What was considered

- *More connections (HTTP/2).* Browsers only speak it over an encrypted connection, which a local address doesn't have without a certificate on every computer.
- *Only keeping the last screen.* It would have hidden the wait and left every press after it as slow.
- *A server that keeps every screen ready.* Work all day for screens nobody opens.

## What it costs

- A change made where the server can't hear it (git, a file nobody watches) shows within four seconds, not at once.
- What was last on screen is in the browser's storage on this computer, as the data itself is in a folder on it.
- Everything of one kind on a business, and its readings day by day, have no screen of their own until the next design. Each is still one page away by name, and agents and the protocol list them as before.
