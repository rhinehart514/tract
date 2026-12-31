// What a yes is made of: the plan as bytes everyone writes the same way, its digest, and a signature
// over the digest and the answer. Web Crypto, so it runs in a browser, on a phone and in Node alike.

import type { Address, Plan, Want } from "./types.ts";

// JSON with its keys in order and no spaces, so two writers of the same thing write the same bytes.
export const canonical = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(",")}}`;
  return JSON.stringify(v ?? null);
};

const bytes = (s: string) => new TextEncoder().encode(s);
export const toBase64 = (b: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(b)));
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const digestOf = async (plan: Plan): Promise<string> => `sha256:${toBase64(await crypto.subtle.digest("SHA-256", bytes(canonical(plan))))}`;

// The answer is signed with what it answers, so a yes can't be replayed on another want or turned into a no.
export const answerBytes = (a: { to: Address; yes: boolean; digest: string }) => bytes(`tract/0 answer\n${a.to}\n${a.yes ? "yes" : "no"}\n${a.digest}`);

// P-256: what every browser and phone keeps in hardware or out of a page's reach.
const ALG = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGN = { name: "ECDSA", hash: "SHA-256" } as const;

export const makeKey = async (extractable = false): Promise<{ key: CryptoKeyPair; public: string }> => {
  const key = await crypto.subtle.generateKey(ALG, extractable, ["sign", "verify"]);
  return { key, public: toBase64(await crypto.subtle.exportKey("spki", key.publicKey)) };
};

export const signAnswer = async (key: CryptoKey, a: { to: Address; yes: boolean; digest: string }): Promise<string> => toBase64(await crypto.subtle.sign(SIGN, key, answerBytes(a)));

export const verifyAnswer = async (publicKey: string, a: { to: Address; yes: boolean; digest: string; signed: string }): Promise<boolean> => {
  try {
    const key = await crypto.subtle.importKey("spki", fromBase64(publicKey), ALG, false, ["verify"]);
    return await crypto.subtle.verify(SIGN, key, fromBase64(a.signed), answerBytes(a));
  } catch {
    return false;
  }
};

// A person's own ask, signed, is their yes to it: over everything in it, so none of it can be changed.
export const wantBytes = (w: Omit<Want, "signed">) => {
  const rest = Object.fromEntries(Object.entries(w).filter(([k]) => k !== "signed"));
  return bytes(`tract/0 want\n${canonical(rest)}`);
};
export const signWant = async (key: CryptoKey, w: Omit<Want, "signed">): Promise<string> => toBase64(await crypto.subtle.sign(SIGN, key, wantBytes(w)));
export const verifyWant = async (publicKey: string, w: Want): Promise<boolean> => {
  try {
    const key = await crypto.subtle.importKey("spki", fromBase64(publicKey), ALG, false, ["verify"]);
    return await crypto.subtle.verify(SIGN, key, fromBase64(w.signed ?? ""), wantBytes(w));
  } catch {
    return false;
  }
};
