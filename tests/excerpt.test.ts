// The code's words a person reads on a fact: markup read as text, code left as it is.

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readable, readAnchor } from "../src/truth/anchors.ts";

describe("the excerpt a proof shows", () => {
  it("reads a line of HTML as its text, with a stop between blocks", () => {
    expect(readable("<div><strong>RodentRadar 8-sensor kit</strong><p>Base station, eight wireless sensors &amp; an app.</p></div>")).toBe(
      "RodentRadar 8-sensor kit. Base station, eight wireless sensors & an app.",
    );
    expect(readable("<li>One</li><li>Two!</li><li>Three</li>")).toBe("One. Two! Three");
    expect(readable("<h2>Pricing</h2>\n   <p>$49 &mdash; a month</p>")).toBe("Pricing. $49 — a month");
  });

  it("leaves code that only looks like markup alone", () => {
    expect(readable("  const [n, setN] = useState<string>(\"\"); if (a < b && c > d) go();  ")).toBe('const [n, setN] = useState<string>(""); if (a < b && c > d) go();');
  });

  it("is what a phrase proof on a markup line says", () => {
    const repo = mkdtempSync(join(tmpdir(), "tract-excerpt-"));
    writeFileSync(join(repo, "kit.html"), "<main>\n  <div><strong>RodentRadar 8-sensor kit</strong><p>Base station, eight wireless sensors</p></div>\n</main>\n");
    const read = readAnchor(repo, { kind: "phrase", raw: "kit.html#8-sensor kit", path: "kit.html", phrase: "8-sensor kit" });
    expect(read).toMatchObject({ found: true, excerpt: "RodentRadar 8-sensor kit. Base station, eight wireless sensors" });
  });
});
