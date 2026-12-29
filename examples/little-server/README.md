# A little server

A whole server for the [Cofork protocol](../../src/protocol/README.md) in [one file](server.ts), with no dependencies. It was written from that page, and shares only its types with Cofork. Read it to build your own, in any language.

```sh
node examples/little-server/server.ts
```

It has one product, `acme`, with nothing in it. It prints a key, and the command that checks it against every rule that can be checked from outside:

```
47 passed, 0 failed, 0 couldn't be checked, in 1.5 seconds.
```

Point the same command at your server, whatever it's written in:

```sh
node scripts/conform.ts <url> --key <key>
```

Give it `--other` (a second key) and `--outsider` (one that can't see the product), and it checks more. What follows a person's yes needs a person's key. It asks for one at `POST /api/key`, with the server's launch key in `x-tract-key`, which is how Cofork does it. That part isn't in the protocol yet, so if yours gives keys out another way, call `conform()` from [conform.ts](../../src/protocol/conform.ts) yourself.

It prints what it's about to write before it writes it, and takes back what it can.

## What it leaves out

- It remembers nothing when it stops.
- It takes a day's numbers as they are and compares two weeks before with two weeks after. Cofork also allows for what the rest of the site did.
- It checks an act's `input` against the simple parts of JSON Schema: `type`, `properties`, `required` and `additionalProperties`.
