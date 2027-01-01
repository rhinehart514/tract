// Made-up projects in a made-up home folder, as somebody who has been building with agents would have
// them: for the demo, the browser tests and pictures. Nothing in here is anybody's.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { addDays, localDay } from "../src/core/dates.ts";

interface Made {
  dir: string;
  files: Record<string, string>;
  // Days ago a change was made, the oldest first.
  days: number[];
}
const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
export const MADE_UP: Made[] = [
  {
    dir: "Projects/shiftboard",
    days: [64, 63, 61, 50, 49, 48, 36, 35, 30, 22, 21, 20, 14, 9, 8, 3, 2, 1],
    files: {
      "package.json": json({ name: "shiftboard", dependencies: { next: "16", "@supabase/supabase-js": "2", resend: "6" } }),
      "vercel.json": "{}\n",
      "README.md": "# Shiftboard\n\nA rota that small cafes fill in by text message.\n",
      "app/layout.tsx": 'export const metadata = { metadataBase: new URL("https://shiftboard.cafe"), title: "Shiftboard", description: "The week\'s rota for small cafes, filled in by text message" };\n',
      "app/pricing/page.tsx": "export default function Pricing() {\n  return <p><strong>$19</strong><span>/month</span> for every cafe</p>;\n}\n",
    },
  },
  {
    dir: "Projects/tinybatch-web",
    days: [90, 88, 60, 41, 40, 39, 12, 11, 6],
    files: {
      "package.json": json({ name: "tinybatch-web", dependencies: { vite: "7", react: "19", "@vercel/analytics": "1" } }),
      "index.html": '<!doctype html><title>Tinybatch | Labels for home bakers</title><meta name="description" content="Allergen labels home bakers can print before the market opens">\n<link rel="canonical" href="https://tinybatch.shop">\n',
    },
  },
  { dir: "Projects/tinybatch-api", days: [44, 43, 12], files: { "package.json": json({ name: "tinybatch-api", dependencies: { hono: "4", stripe: "20" } }) } },
  {
    dir: "code/plotpoint",
    days: [19, 18, 17, 15, 10, 4],
    files: {
      "package.json": json({ name: "plotpoint", dependencies: { expo: "55", "react-native-purchases": "9" } }),
      "README.md": "# Plotpoint\n\nA garden planner for renters with a balcony.\n",
    },
  },
  { dir: "code/fern-notes", days: [200, 199, 160], files: { "package.json": json({ name: "fern-notes", dependencies: { vite: "7", react: "19" } }), "README.md": "# Welcome to your Lovable project\n" } },
  { dir: "code/rename-photos", days: [140], files: { "package.json": json({ name: "rename-photos", bin: { rename: "x.js" } }), "README.md": "# rename-photos\n\nRenames a folder of photos by the day they were taken.\n" } },
  { dir: "Projects/dotfiles", days: [300, 30], files: { "README.md": "# dotfiles\n", zshrc: "alias g=git\n" } },
];
export const makeHome = (home: string, made = MADE_UP): void => {
  for (const m of made) {
    const at = join(home, m.dir);
    for (const [path, text] of Object.entries(m.files)) {
      mkdirSync(dirname(join(at, path)), { recursive: true });
      writeFileSync(join(at, path), text);
    }
    const git = (date: string, ...a: string[]) => execFileSync("git", ["-C", at, "-c", "user.name=Sam", "-c", "user.email=sam@example.com", "-c", "core.hooksPath=/dev/null", ...a], { stdio: "ignore", env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
    git("", "init", "-q");
    m.days.forEach((d, i) => {
      if (!i) git("", "add", "-A");
      git(`${addDays(localDay(), -d)}T12:00:00`, "commit", "-q", "--allow-empty", "-m", i ? "More" : "Start");
    });
  }
};
