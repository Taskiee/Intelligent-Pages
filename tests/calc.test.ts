import { describe, expect, it } from "vitest";
import { amountIn, amountOf, calculate, optionFor, showNumber, typedRight, writeAmount } from "@/lib/quiz/calc";

describe("calculator", () => {
  it.each([
    ["2+3*4", 14], ["-3^2", -9], ["2^-1", 0.5], ["2^3^1", 8], ["(1+10%)^2", 1.21], ["1,00,000*2", 200000], ["2(3+4)", 14], ["10−4×2÷8", 9], ["√(16)", 4], ["Ans*2", 10],
    ["=PV(10%,3,-80,-1000)", 950.262960], ["=RATE(3,80,-950.26296,1000)", 0.1], ["PMT(8%/12,120,-500000)", 6066.379718], ["FV(6%,5,-100)", 563.709296], ["NPER(1%,-100,1000)", 10.588644],
    ["NPV(10%,100,200)", 256.198347], ["IRR(-1000,500,400,300)", 0.10652], ["IRR({-1000,500,400,300})", 0.10652], ["EFFECT(8.4%,4)", 0.086683], ["MDURATION(DATE(2026,1,1),DATE(2029,1,1),8%,8%,1)", 2.577097], ["NORM.S.DIST(1.96,TRUE)", NaN],
    ["STDEV(2,4,4,4,5,5,7,9)", 2.13809], ["SUM(1,2,(3+1))", 7], ["LN(EXP(2))", 2],
  ])("%s", (f, want) => (Number.isNaN(want) ? expect(() => calculate(f)).toThrow() : expect(calculate(f, 5)).toBeCloseTo(want, 4)));
  it.each(["", "2+", "(1+2", "1/0", "alert(1)", "constructor(1)", "2 3", "PV", "x".repeat(700)])("refuses %s", (f) => expect(() => calculate(f)).toThrow());
  it("shows tidy numbers", () => expect([0.1 + 0.2, 1e15, 5, 1 / 3].map(showNumber)).toEqual(["0.3", "1e+15", "5", "0.33333333"]));
});

describe("amounts", () => {
  it.each([["4,31,500", 431500, ""], ["−4.72%", -4.72, "%"], ["INR 1,051.54", 1051.54, ""], ["124 bps", 124, "bps"], ["(12.5)", -12.5, ""], ["2.78 years", 2.78, ""], ["₹10 crore", 10, "crore"], ["$-5", -5, ""]])("%s", (t, v, u) => expect(amountOf(t)).toMatchObject({ value: v, unit: u }));
  it("only counts plain numbers", () => expect(["Company pays 1,47,384", "Rises by 5%", "None", "5 to 10"].map(amountOf)).toEqual([null, null, null, null]));
  it("finds the one number in words", () => expect([amountIn("Company pays 1,47,384")?.value, amountIn("5 to 10")]).toEqual([147384, null]));
  it("matches a value to an option", () => {
    expect(optionFor(0.0866830, ["8.40%", "8.73%", "8.58%", "8.67%"])).toBe(3);
    expect(optionFor(0.012367, ["218 bps", "124 bps", "206 bps", "82 bps"])).toBe(1);
    expect(optionFor(147383.93, ["Company pays 1,47,384", "Company receives 1,50,000", "Company receives 1,47,385"])).toBe(0);
    expect(optionFor(5, ["1", "2"])).toBeNull();
  });
  it("marks typed answers", () => {
    const ok = (t: string, r: string, o: string[] = []) => typedRight(t, r, o);
    expect([ok("950.26", "950.26"), ok("950.3", "950.26"), ok("950", "950.26"), ok("₹950.27", "950.26"), ok("8.45", "8.45%"), ok("0.0845", "8.45%"), ok("431500", "4,31,500"), ok("-4.72", "−4.72%"), ok("4.315 lakh", "4,31,500"), ok("1.24%", "124 bps")]).toEqual([true, true, true, true, true, true, true, true, true, true]);
    expect([ok("951", "950.26"), ok("98.2", "98.24", ["98.20", "98.28"]), ok("4.72", "−4.72%"), ok("", "5"), ok("abc", "5"), ok("9", "8.67%")]).toEqual([false, false, false, false, false, false]);
  });
  it("writes amounts", () => expect([writeAmount(0.0845, "%", 2), writeAmount(431500, "INR", 0), writeAmount(-0.0472, "%", 2), writeAmount(0.01237, "bps", 0), writeAmount(2.777, "years", 2), writeAmount(-0.0001, "", 2)]).toEqual(["8.45%", "INR 4,31,500", "−4.72%", "124 bps", "2.78 years", "0.00"]));
});
