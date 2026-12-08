# A yes only from a person, and the yes comes to them

ADR 0001 keeps every approve, confirm, commit and send out of the MCP tool list. That held the tool list,
not the agent: the coding agents Tract is built for have a shell. One could run `tract facts confirm --all`,
or `curl -XPOST 127.0.0.1:4317/api/products/x/assets/y/approve`, and say the person's yes for them. A helpful
agent would, because the commit hook told it to open Tract and fix the fact.

Decided:
- **Writes to the app's API come from its own page.** Every write needs `Sec-Fetch-Site: same-origin` and, when
  there's an Origin, the server's own host (`personOnly` in `src/server/http.ts`). Browsers stamp that header and
  no script can set it, so curl, a script or another website gets 403 `person_only`, which says where the yes
  lives. Adding a repo and reading a page's preview stay open; neither is a yes. Forging the header is possible;
  it is then a deliberate act, not a helpful one. A local process with the person's shell can always edit the
  `.tract` file by hand; the Activity feed names that ("The file changed outside Tract").
- **The terminal's yeses need a person at a terminal.** `tract facts confirm` and `tract changes --start` refuse
  without a TTY and ask the person to type yes. An agent's shell has no TTY; it's told the link to hand over.
- **The yes comes to the person.** Every suggestion and proposal over MCP returns `decide`: a link that opens it
  in the app with its one yes (`?inbox=<item>`). The tool posts one notification that opens it (none for asks
  made from the app, which the person is already watching), and `tract context` lists what waits with those links
  at the start of every coding session. MCP elicitation, where the client asks the person directly, was
  considered and not taken: a client can let an agent answer it.
- **Agents' board changes land kept.** The board never leaves the machine and every change undoes, so a Keep step
  protected nothing; Undo stays. Copy, facts, the bet and anything that goes out still wait (ADR 0001).
- **A post is out when a result comes back on its link.** Its ref rides only on the words the person approved, so
  the first result by that ref marks an approved post or email out (`delivered.via: seen`). "Yes, it's out" stays
  for when the person knows first.
