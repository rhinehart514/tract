# Hosted Cofork: how it's built

The direction is [adr 0048](./adr/0048-hosted-and-the-business-stays-theirs.md). This is what's in `src/hosted` today, and
what isn't yet. Nothing here is online.

## The shape

```
a person's browser ──┐                      ┌── process for Ann ── Ann's folder
                     ├── the gate ──────────┤
an agent, anywhere ──┘   (keeps no business) └── process for Ben ── Ben's folder
```

- **A workspace is one folder.** Its database, its businesses' `.tract` files and its connected tools' passwords are all
  in it (`shelf.ts`). Moving one is moving a folder; erasing one is erasing a folder.
- **A workspace runs in a process of its own** (`cells.ts`, `cell.ts`): the same app and protocol as on a computer. Node
  holds it to that folder: it can't read another workspace or the gate's records, and can't start a program. It
  connects only to the public web (`seal.ts`). It starts when somebody comes and sleeps after ten quiet minutes.
- **The gate** (`gate.ts`) knows who is signed in to which workspace and passes them through. It keeps the workspace's
  name and hashes of sign-in links and sessions, and nothing else.

## The principles, and what holds each one today

| Principle | What holds it | Still open |
|---|---|---|
| No training on private data by default | Nothing sends a workspace's data to a model: the agents are the person's own | Say so in terms people can read |
| No unnecessary duplication of external data | A file brought in is kept once; a page is kept as what it said on the day it was evidence | Reading a connected source live instead of keeping rows from it |
| Export everything | One plain JSON file (`src/carry.ts`), from the workspace's page or `tract pack`, opened again with `tract unpack` | |
| Revoke at once | A key is checked on every request, and again before an answer that waited goes out | |
| Every agent's access and actions auditable | Every look and statement through `look` and `say` is kept with who and when: kind `access`, and the workspace's page | The older MCP tools a local agent has beside those two aren't in it. The hosted app doesn't have them |
| Credentials isolated from agents | A connected tool's password goes in and is never given back; keys are kept as hashes | Encrypting the folder where it's hosted |
| Deleting removes the data | Out of reach at once, erased after 7 days (`KEPT_DAYS`) | Whatever backups the host makes must follow the same days |
| Keep your own tools | Any agent that speaks MCP connects with a link and a key | Signing in with OAuth, for agents that can't send a key |

## The boundaries that let the other two ways come later

- **Who asks:** the protocol (`src/protocol`), over HTTP or MCP. The same wherever it runs.
- **Where rows live:** `WorkspaceStore` (`src/core/store.ts`).
- **Where workspaces live:** `Shelf` (`src/hosted/shelf.ts`).
- **What moves between them:** the packed file (`src/carry.ts`). A `.tract` file is still read from the folder its
  database names; a store that isn't on the same disk needs a boundary there too.

## Not done

- Signing in is a link that works once, made by whoever runs it. There's no email or password yet.
- One person a workspace.
- Agents work from outside. Nothing here runs one, so the jobs a local Cofork's own agents do wait for a connected one.
- Node's lock is one wall. Where it's hosted, each process also needs the host's own (a container or a user apiece), and
  a limit on memory: an awake workspace takes about 400 MB, a sleeping one none.
- One gate a set of workspaces.

## Try it

```
node src/hosted/main.ts new "My businesses"            # makes one and prints a sign-in link
node src/hosted/main.ts new "Moved" --from packed.json # from `tract pack`
node src/hosted/main.ts serve                          # http://127.0.0.1:4400
```

`COFORK_ROOT` is where workspaces are kept, `COFORK_ORIGIN` the address people open, `COFORK_PORT` and `COFORK_BIND` where
it listens.
