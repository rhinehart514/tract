// The smallest client: look, say, and the two things built from them that everyone writes wrong once
// (waiting for a change, and saying yes). Everything Cofork's own app does goes through here.

import { signAnswer } from "./sign.ts";
import type { Look, Receipt, Seen, Statement, Told } from "./types.ts";

export class Refused extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// `key`: a person's, when this client may answer for them.
export interface ClientOptions {
  url: string;
  token: string;
  key?: CryptoKey;
  fetch?: typeof fetch;
}

export const newId = (): string => crypto.randomUUID();

export const createClient = (o: ClientOptions) => {
  const send = async <T>(verb: "look" | "say", body: unknown, signal?: AbortSignal): Promise<T> => {
    const r = await (o.fetch ?? fetch)(`${o.url.replace(/\/$/, "")}/${verb}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${o.token}` }, body: JSON.stringify(body), ...(signal ? { signal } : {}) });
    const v = (await r.json().catch(() => ({ says: `Cofork answered ${r.status}.` }))) as T & { says?: string };
    if (!r.ok) throw new Refused(v.says ?? `Cofork answered ${r.status}.`, r.status);
    return v;
  };
  const look = (q: Look = {}, signal?: AbortSignal) => send<Seen>("look", q, signal);
  const say = async (...say: Statement[]): Promise<Receipt[]> => (await send<Told>("say", { say })).receipts;
  return {
    look,
    say,
    // Calls back with the answer now, then each time it's different, until aborted. A dropped
    // connection is asked again, slower each time, and `down` is told so nobody reads old as new.
    async watch(q: Look, see: (s: Seen) => void, signal: AbortSignal, down: (e: Error | null) => void = () => undefined): Promise<void> {
      let version: string | undefined;
      let slow = 500;
      while (!signal.aborted) {
        try {
          const s = await look({ ...q, ...(version ? { unless: version, wait: 25 } : {}) }, signal);
          down(null);
          slow = 500;
          if (s.thing) see(s);
          version = s.version;
        } catch (e) {
          if (signal.aborted) return;
          down(e as Error);
          await new Promise((r) => setTimeout(r, slow));
          slow = Math.min(slow * 2, 15_000);
        }
      }
    },
    // A person's word on what they were shown. Pass the receipt or the waiting thing's plan and digest.
    async answer(w: { space: string; at: string; digest: string }, yes: boolean, words?: string): Promise<Receipt> {
      if (!o.key) throw new Refused("This client has no key of a person's, so it can't answer for one.", 403);
      const a = { to: w.at, yes, digest: w.digest };
      const [r] = await say({ id: newId(), space: w.space, is: "answer", ...a, ...(words ? { words } : {}), signed: await signAnswer(o.key, a) });
      if (!r) throw new Refused("Cofork gave no receipt.", 502);
      return r;
    },
  };
};
export type Client = ReturnType<typeof createClient>;

export const addressOf = (space: string, kind?: string, id?: string): string => [space, kind, id].filter((x): x is string => x !== undefined).map(encodeURIComponent).join("/");
export const partsOfAddress = (at: string): { space: string; kind: string; id: string } => {
  const [space = "", kind = "", id = ""] = at.split("/").map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  return { space, kind, id };
};
