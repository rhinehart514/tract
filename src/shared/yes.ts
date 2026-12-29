// Where a person's yes came from, for the record each one leaves (src/truth/yeses.ts). Set once per
// surface: the app's API per request (src/server/http.ts), the CLI for its whole run (src/cli.ts).
// Code that calls the backend directly (tests, scripts) leaves it unset and its yes reads "code".
//
//   app       a request the browser marked as the app's own page (Sec-Fetch-Site same-origin)
//   api       a request to the API with no browser marks: curl, a script, an agent with the launch key
//   terminal  the cofork CLI, outside any agent harness (inside one it refuses: src/core/guardrails.ts)
//   before    an approval already in the file when Cofork first started recording (grandfathered once)
//   teammate  an approval a teammate's Cofork wrote, arrived through git in a commit by that teammate
//             (src/truth/team.ts); never written to the store, worked out on each read

import { AsyncLocalStorage } from "node:async_hooks";

export type YesVia = "app" | "api" | "terminal" | "before" | "teammate" | "code";
export type YesSource = { via: YesVia; flagged: boolean };

const here = new AsyncLocalStorage<YesSource>();

export const yesSource = (): YesSource => here.getStore() ?? { via: "code", flagged: false };
export const withYesSource = <T>(s: YesSource, fn: () => T): T => here.run(s, fn);
// For a process that is one surface from start to end (the CLI).
export const setYesSource = (s: YesSource): void => here.enterWith(s);
