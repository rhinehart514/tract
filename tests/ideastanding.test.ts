import { expect, test } from "vitest";
import { stronger, whyFirst, type Standing } from "../src/core/standing.ts";

const s = (f: number, against: number, left: number | null = null): Standing => ({ for: f, against, left });
const order = (...all: Standing[]) => [...all].sort(stronger);

test("pages for it less pages against come before money", () => {
  expect(order(s(1, 3, 9000), s(2, 1, 10), s(0, 0, 500))).toEqual([s(2, 1, 10), s(0, 0, 500), s(1, 3, 9000)]);
  // As far ahead, the one with more pages for it.
  expect(order(s(1, 0), s(3, 2))[0]).toEqual(s(3, 2));
});

test("with nothing checked it's money on paper, then the order they came in", () => {
  expect(order(s(0, 0), s(0, 0, -40), s(0, 0, 330))).toEqual([s(0, 0, 330), s(0, 0, -40), s(0, 0)]);
  const [a, b] = [s(0, 0), s(0, 0)];
  expect(order(a, b)[0]).toBe(a);
});

test("nothing is called the strongest unless more pages are for it than against it", () => {
  expect(whyFirst([s(2, 1), s(1, 2)]).called).toBe("Strongest of 2");
  expect(whyFirst([s(1, 1), s(1, 2)]).called).toBe("Least argued against of 2");
  expect(whyFirst([s(0, 0, 10), s(1, 2)]).called).toBe("Nothing against it yet, first of 2");
  expect(whyFirst([s(0, 0, 10), s(0, 0)]).called).toBe("Best on paper of 2");
  expect(whyFirst([s(0, 0), s(0, 0)]).called).toBe("Newest of 2");
  expect(whyFirst([s(4, 0)]).called).toBe("The only idea so far");
  expect(whyFirst([])).toEqual({ called: "", why: "" });
});
