import { describe, expect, it } from "vitest";
import { FACE_WORDS, faceName } from "../src/core/shapes.ts";

describe("a card's name at a glance", () => {
  it("keeps the head before the first aside", () => {
    expect(faceName("Local press weekend roundups (Buffalo News, Buffalo Rising, TV station “things to do”)")).toBe("Local press weekend roundups…");
    expect(faceName("Job pages by town, role, employer, and shift")).toBe("Job pages by town…");
    expect(faceName("Every open job and event in WNY on one free map, checked daily, tied to its source")).toBe("Every open job and event in WNY on one free map…");
    expect(faceName("Guides (Buffalo jobs, AI events, learn AI)")).toBe("Guides (Buffalo jobs, AI events, learn AI)");
  });
  it("always ends a cut name with an ellipsis", () => {
    expect(faceName("Small shop owners who need quick closed, same-day fixes")).toBe("Small shop owners who need quick closed…");
  });
  it("leaves a short name alone", () => {
    expect(faceName("Show HN post")).toBe("Show HN post");
    expect(faceName("Tuesday night check-ins")).toBe("Tuesday night check-ins");
  });
  it("keeps quotes quoted", () => {
    expect(faceName("“Who's hiring near me right now, and what does it pay?”")).toBe("“Who's hiring near me right now…”");
  });
  it("never runs past the word budget", () => {
    const long = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen";
    expect(faceName(long).replace("…", "").split(" ")).toHaveLength(FACE_WORDS);
  });
});
