// A copy's ref (its id) rides along in its links (?ref=launch-post) so a visit can be
// traced back to the words that caused it in your own analytics. A Stripe Payment Link
// also carries it as client_reference_id, which Stripe hands back on the completed
// Checkout Session, so a payment lands on the copy that sold it (docs/adr/0005, 0014).

// Stripe keeps client_reference_id only when it's alphanumeric, dashes or underscores, at
// most 200 characters; anything else it silently drops (docs.stripe.com/payment-links/url-parameters,
// checked 2026-12-06). Copy ids are lowercase-with-dashes, so every one fits.
export const REF = /^[A-Za-z0-9_-]{1,200}$/;
export const isRef = (s: string): boolean => REF.test(s);

// A link Cofork will open or hand on: http or https only. A javascript: or data: address opened in a
// window the app made would run with the app's origin.
export const isWebUrl = (s: string): boolean => {
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
};
// The link as it may be shown and opened: http or https, nobody's name before the host, and written out
// when what was typed isn't what would be opened (a look-alike letter, a line break).
export const webLink = (s: string): string | null => {
  if (!isWebUrl(s)) return null;
  const u = new URL(s);
  if (u.username || u.password) return null;
  return u.href === s || u.href === `${s}/` ? s : u.href;
};

const STRIPE_LINK = /^(?:buy|checkout)\.stripe\.com$/i;
export const isPaymentLink = (u: URL): boolean => STRIPE_LINK.test(u.hostname);

// Punctuation that ends a sentence, not the link: "see https://a.com." keeps its period outside.
const TRAILING = /[.,;:!?'"]+$/;

// One link, tagged. Idempotent: a link that already has a ref (or a client_reference_id)
// keeps it, so tagging twice never doubles a parameter or overwrites someone else's.
export const tagUrl = (url: string, ref: string): string => {
  if (!isRef(ref)) return url;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return url;
  let changed = false;
  if (!u.searchParams.has("ref")) {
    u.searchParams.set("ref", ref);
    changed = true;
  }
  if (isPaymentLink(u) && !u.searchParams.has("client_reference_id")) {
    u.searchParams.set("client_reference_id", ref);
    changed = true;
  }
  return changed ? u.toString() : url;
};

// Add ?ref= to every link in a text, keeping any query string it already has.
export const tagLinks = (text: string, ref: string): string =>
  text.replace(/https?:\/\/[^\s)>\]<"']+/g, (match) => {
    const tail = TRAILING.exec(match)?.[0] ?? "";
    const url = tail ? match.slice(0, -tail.length) : match;
    return tagUrl(url, ref) + tail;
  });

// The refs a text's links carry, in order, once each.
export const refsIn = (text: string): string[] => {
  const out = new Set<string>();
  for (const m of text.matchAll(/https?:\/\/[^\s)>\]<"']+/g)) {
    try {
      const u = new URL(m[0].replace(TRAILING, ""));
      const r = u.searchParams.get("ref") ?? u.searchParams.get("client_reference_id");
      if (r && isRef(r)) out.add(r);
    } catch {
      // not a URL
    }
  }
  return [...out];
};
