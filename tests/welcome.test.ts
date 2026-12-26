import { describe, expect, it } from "vitest";
import { ACTS, QUESTIONS, flight, goodTap, height, shuffled } from "@/lib/welcome";

describe("sign-in page owl", () => {
  it("does every act once and never the same twice in a row", () => {
    let last: (typeof ACTS)[number] | undefined;
    for (let i = 0; i < 200; i++) {
      const order = shuffled(last);
      expect([...order].sort()).toEqual([...ACTS].sort());
      expect(order[0]).not.toBe(last);
      last = order[3];
    }
  });
  it("has one right answer for each question", () => QUESTIONS.forEach((q) => expect(q.options[q.right]).toBeTruthy()));
  it("gets harder, but not impossible", () => {
    expect(flight(0)).toBeGreaterThan(flight(5));
    expect(flight(500)).toBe(640);
    expect([height(0), height(0.5), height(1)]).toEqual([0, 1, 0]);
    expect([goodTap(0.3), goodTap(0.9), goodTap(1.05), goodTap(1.2)]).toEqual([false, true, true, false]);
  });
});
