// Who may talk to the local API. The server binds to 127.0.0.1, but any web page the person has open
// can still aim a request at it, and a page whose domain is re-pointed at 127.0.0.1 (DNS rebinding)
// can read the answers. So every /api request must:
//   - name this machine as its Host (127.0.0.1 or localhost, on this port): a rebound domain doesn't;
//   - not come from another site: a write whose Origin isn't the app's own, or any request the
//     browser marks Sec-Fetch-Site: cross-site, is refused;
//   - send a body as application/json when it sends one, so a plain HTML form can't post;
//   - carry the launch key, made fresh each time the server starts, held only in the page the
//     server serves (never on disk, never in an env var an agent inherits).
//
// This stops other web pages. It doesn't stop a program on this machine: anything that can run
// curl can read the page and its key. What stops an agent from saying yes is that every yes is
// recorded with who said it (the app or a terminal), and `tract check` flags a yes nobody recorded.

import { randomBytes, timingSafeEqual } from "node:crypto";
import type { MiddlewareHandler } from "hono";

export const KEY_HEADER = "x-tract-key";
export const KEY_META = "tract-key";

export type Guard = {
  // The launch key the app must send. Null (tests) skips the key and the Host port check.
  key: string | null;
  // The port the server listens on, for the Host check. Null accepts any port on loopback.
  port: number | null;
};

// A fresh key per launch. TRACT_LAUNCH_KEY lets the browser tests know it; it's read once and taken
// out of this process's environment, so nothing the server spawns (agent runs) inherits it.
export const launchKey = (): string => {
  const given = process.env.TRACT_LAUNCH_KEY;
  delete process.env.TRACT_LAUNCH_KEY;
  return given && given.length >= 16 ? given : randomBytes(24).toString("base64url");
};

const LOOPBACK = new Set(["127.0.0.1", "localhost"]);

const hostOk = (host: string | undefined, port: number | null): boolean => {
  if (!host) return false;
  const m = /^([^:]+)(?::(\d+))?$/.exec(host.toLowerCase());
  if (!m || !LOOPBACK.has(m[1] ?? "")) return false;
  return port === null || Number(m[2] ?? 80) === port;
};

const originOk = (origin: string, port: number | null): boolean => {
  try {
    const u = new URL(origin);
    return u.protocol === "http:" && hostOk(u.host, port);
  } catch {
    return false;
  }
};

const same = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// The app's own origin, when the request names one that is this server (PUT /view keeps it to
// picture the view). Anything else is "".
export const ownOrigin = (origin: string | undefined, port: number | null): string => (origin && originOk(origin, port) ? new URL(origin).origin : "");

// Reads the browser can't send a header with (the live stream, a page's picture in an <img>): they're
// same-origin reads only, and the Host and Sec-Fetch-Site checks cover them.
const KEYLESS = /^\/api\/(events|shots\/\d+)$/;

const refuse = (status: 403 | 415, code: string, error: string) => new Response(JSON.stringify({ error, code }), { status, headers: { "content-type": "application/json" } });

export const guard = (g: Guard): MiddlewareHandler => async (c, next) => {
  const read = c.req.method === "GET" || c.req.method === "HEAD";
  const host = c.req.header("host") ?? new URL(c.req.url).host;
  if (!hostOk(host, g.port)) return refuse(403, "bad_host", "Tract only answers requests made to 127.0.0.1 or localhost on its own port.");
  const site = c.req.header("sec-fetch-site");
  if (site === "cross-site" || (site === "same-site" && !read)) return refuse(403, "cross_site", "Tract doesn't take requests from other websites.");
  if (KEYLESS.test(c.req.path) && read && site !== undefined && site !== "same-origin" && site !== "none") return refuse(403, "cross_site", "Tract doesn't take requests from other websites.");
  const origin = c.req.header("origin");
  if (!read && origin !== undefined && !originOk(origin, g.port)) return refuse(403, "cross_site", "Tract doesn't take requests from other websites.");
  if (g.key !== null && !(read && KEYLESS.test(c.req.path))) {
    const sent = c.req.header(KEY_HEADER) ?? "";
    if (!same(sent, g.key)) return refuse(403, "no_key", "This request didn't come from the Tract app open now. Reload the app.");
  }
  if (!read) {
    const type = (c.req.header("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
    const length = Number(c.req.header("content-length") ?? "0");
    const hasBody = type !== "" || length > 0 || c.req.header("transfer-encoding") !== undefined;
    if (hasBody && type !== "application/json") return refuse(415, "not_json", "Send the body as application/json.");
  }
  return next();
};

// The key, written into the app's page as <meta name="tract-key">.
export const withKey = (html: string, key: string | null): string => (key === null ? html : html.replace("<head>", `<head>\n    <meta name="${KEY_META}" content="${key}" />`));
