import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { firstAnswer, restFor } from "@/lib/ai/providers";

const after = (ms: number, value?: string) => new Promise<string>((ok, no) => setTimeout(() => (value ? ok(value) : no(new Error("failed"))), ms));
describe("choosing between AI models", () => {
  const started: string[] = [];
  const run = (plan: Record<string, [number, string?]>, slow = 30, can = () => true) => {
    started.length = 0;
    return firstAnswer(Object.keys(plan), (k) => (started.push(k), after(...plan[k])), can, slow);
  };
  it("uses only the first when it answers in time", async () => {
    expect(await run({ a: [5, "A"], b: [1, "B"] })).toBe("A");
    expect(started).toEqual(["a"]);
  });
  it("moves on at once after a failure", async () => {
    const t = Date.now();
    expect(await run({ a: [1], b: [1, "B"] }, 1000)).toBe("B");
    expect(Date.now() - t).toBeLessThan(200);
  });
  it("doesn't wait for a slow one, but still takes its answer if it's first", async () => {
    expect(await run({ a: [500, "A"], b: [5, "B"] })).toBe("B");
    expect(await run({ a: [45, "A"], b: [500, "B"] })).toBe("A");
  });
  it("gives up when all fail or time is short", async () => {
    expect(await run({ a: [1], b: [1] })).toBeNull();
    expect(await run({ a: [1, "A"] }, 30, () => false)).toBeNull();
  });
});

describe("leaving a tired model alone", () => {
  it("waits as long as it's told, longer when the day is used up", () => {
    expect(restFor('HTTP 429 {"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier","retryDelay":"20s"}')).toBe(3_600_000);
    expect(restFor('HTTP 429 {"retryDelay": "34.5s"}')).toBe(34_500);
    expect(restFor("HTTP 429 quota")).toBe(30_000);
    expect(restFor("HTTP 503 busy")).toBe(10_000);
    expect(restFor("HTTP 400 bad")).toBe(0);
  });
});
