// Fills web/src/logos with a logo for every brand in src/core/brands.ts: `node scripts/logos.ts`, by hand, when
// one is added. From svgl (https://svgl.app, what 21st.dev uses too), and Simple Icons (CC0) in each
// brand's own colour for what svgl hasn't got. The app never fetches one: they're kept here.
//   node scripts/logos.ts          only what's missing
//   node scripts/logos.ts --all    every one again

import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND_IDS, brandName, type BrandId } from "../src/core/brands.ts";

const DIR = fileURLToPath(new URL("../web/src/logos/files", import.meta.url));
const SIMPLE = "16.42.0";
// What svgl calls it, where that isn't its name here.
const THERE: Partial<Record<BrandId, string>> = { plausible: "Plausible Analytics", x: "X (formerly Twitter)", npm: "NPM", claude: "Claude AI", ebay: "Ebay", devto: "Devto" };
// Not at svgl, or better here: by its name at Simple Icons.
const ICON: Partial<Record<BrandId, string>> = {
  // The letter and the star people know, rather than the slab and the written name svgl has.
  stripe: "stripe", trustpilot: "trustpilot",
  paddle: "paddle", revenuecat: "revenuecat", square: "square", razorpay: "razorpay", braintree: "braintree", gumroad: "gumroad", "ko-fi": "kofi", quickbooks: "quickbooks", xero: "xero",
  mixpanel: "mixpanel", umami: "umami", fathom: "fathom", "simple-analytics": "simpleanalytics", mailgun: "mailgun", brevo: "brevo", mailchimp: "mailchimp", substack: "substack",
  "search-console": "googlesearchconsole", "google-ads": "googleads", "google-maps": "googlemaps", "hacker-news": "ycombinator", "indie-hackers": "indiehackers", quora: "quora", medium: "medium",
  etsy: "etsy", kickstarter: "kickstarter", g2: "g2", yelp: "yelp", meetup: "meetup", airtable: "airtable", hubspot: "hubspot", intercom: "intercom", zapier: "zapier",
};
interface Listed {
  title: string;
  route: string | { light: string; dark: string };
}
const get = async (url: string): Promise<string> => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} from ${url}`);
  return r.text();
};
// Only what draws: nothing that runs, nothing from anywhere else.
const clean = (svg: string): string => svg.replace(/<\?xml[\s\S]*?\?>|<!DOCTYPE[\s\S]*?>|<!--[\s\S]*?-->|<metadata[\s\S]*?<\/metadata>|<title[\s\S]*?<\/title>|<desc[\s\S]*?<\/desc>|<script[\s\S]*?<\/script>/gi, "").replace(/\son\w+="[^"]*"/gi, "").replace(/>\s+</g, "><").trim();
const unsafe = (svg: string): string | null => (!svg.startsWith("<svg") ? "isn't an svg" : /<script|<foreignObject|<image|javascript:|(?:href|src)\s*=\s*["'](?!#)|url\(\s*["']?(?!#|["']?#)/i.test(svg) ? "reaches outside itself" : svg.length > 24_000 ? `is ${svg.length} long` : null);

mkdirSync(DIR, { recursive: true });
const listed = JSON.parse(await get("https://api.svgl.app")) as Listed[];
const colours = JSON.parse(await get(`https://cdn.jsdelivr.net/npm/simple-icons@${SIMPLE}/data/simple-icons.json`)) as { title: string; hex: string; slug?: string }[];
const from: Record<string, string> = {};
const bad: string[] = [];
const one = async (id: BrandId): Promise<void> => {
  const file = join(DIR, `${id}.svg`);
  const icon = ICON[id];
  const row = icon ? undefined : listed.find((l) => l.title.trim().toLowerCase() === (THERE[id] ?? brandName(id)).toLowerCase());
  const url = icon ? `https://cdn.jsdelivr.net/npm/simple-icons@${SIMPLE}/icons/${icon}.svg` : row ? (typeof row.route === "string" ? row.route : row.route.light) : null;
  if (!url) { bad.push(`${id}: nowhere to get it`); return; }
  from[id] = url;
  if (existsSync(file) && !process.argv.includes("--all")) return;
  let svg = clean(await get(url));
  if (icon) {
    const title = /<title>([^<]+)/.exec(await get(url))?.[1];
    const hex = colours.find((c) => c.title === title || c.slug === icon)?.hex;
    if (!hex) { bad.push(`${id}: no colour for ${title}`); return; }
    svg = svg.replace("<svg", `<svg fill="#${hex}"`);
  }
  const why = unsafe(svg);
  if (why) { bad.push(`${id}: ${why}`); return; }
  writeFileSync(file, `${svg}\n`);
};
for (let i = 0; i < BRAND_IDS.length; i += 12) await Promise.all(BRAND_IDS.slice(i, i + 12).map(one));
for (const f of readdirSync(DIR)) if (!(BRAND_IDS as string[]).includes(f.replace(/\.svg$/, ""))) rmSync(join(DIR, f));
writeFileSync(join(DIR, "..", "SOURCES.md"), `# Where each logo is from\n\nWritten by \`scripts/logos.ts\`. Each logo belongs to its owner and is shown only to name the tool it belongs to. svgl's files are\ngathered under MIT; Simple Icons' are CC0.\n\n| Logo | From |\n|---|---|\n${BRAND_IDS.filter((id) => from[id]).map((id) => `| ${brandName(id)} | ${from[id]} |`).join("\n")}\n`);
console.log(`${Object.keys(from).length} of ${BRAND_IDS.length}.`);
if (bad.length) {
  console.error(bad.join("\n"));
  process.exitCode = 1;
}
