/**
 * Works out formulas written the way Excel takes them: =PV(10%,3,-80,-1000).
 * It checks printed answers, makes the numbers in numerical quizzes, and runs
 * the calculator. Nothing is ever run as code: it only knows what's below.
 */
type Fn = (a: number[]) => number;
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const mean = (a: number[]) => sum(a) / a.length;
const variance = (a: number[], sample: boolean) => sum(a.map((x) => (x - mean(a)) ** 2)) / (a.length - (sample ? 1 : 0));

/** Finds where f crosses zero, starting near a guess. */
function solve(f: (x: number) => number, guess: number): number {
  let x = guess;
  for (let i = 0; i < 60; i++) {
    const y = f(x);
    const step = 1e-7;
    const slope = (f(x + step) - y) / step;
    if (!Number.isFinite(slope) || !slope) break;
    const next = Math.max(-0.99, x - y / slope);
    if (Math.abs(next - x) < 1e-12) return next;
    x = next;
  }
  return Math.abs(f(x)) < 1e-6 ? x : NaN;
}
const grow = (r: number, n: number) => (r ? ((1 + r) ** n - 1) / r : n);
const pv = ([r, n, pmt = 0, fv = 0, due = 0]: number[]) => -(fv + pmt * (1 + r * due) * grow(r, n)) / (1 + r) ** n;
const fv = ([r, n, pmt = 0, now = 0, due = 0]: number[]) => -(now * (1 + r) ** n + pmt * (1 + r * due) * grow(r, n));

const DAY = 86_400_000;
const EPOCH = 25_569;
const ymd = (serial: number) => { const d = new Date((serial - EPOCH) * DAY); return [d.getUTCFullYear(), d.getUTCMonth(), Math.min(30, d.getUTCDate())]; };
/** Years between two dates, counting 30 days a month. */
const years = (a: number, b: number) => { const [p, q] = [ymd(a), ymd(b)]; return q[0] - p[0] + (q[1] - p[1]) / 12 + (q[2] - p[2]) / 360; };
function duration([from, to, coupon, y, freq = 1]: number[]) {
  const periods = years(from, to) * freq;
  let value = 0;
  let weighted = 0;
  for (let t = periods; t > 1e-9; t--) {
    const cash = (coupon * 100) / freq + (t === periods ? 100 : 0);
    const now = cash / (1 + y / freq) ** t;
    value += now;
    weighted += (t / freq) * now;
  }
  return weighted / value;
}
function normal(z: number) {
  // Accurate to about 7 decimal places (Abramowitz and Stegun 26.2.17).
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - tail : tail;
}
const FN: Record<string, Fn> = {
  PV: pv, FV: fv,
  PMT: ([r, n, now, later = 0, due = 0]) => -(now * (1 + r) ** n + later) / ((1 + r * due) * grow(r, n)),
  NPER: ([r, pmt, now, later = 0]) => (r ? Math.log((pmt - later * r) / (pmt + now * r)) / Math.log(1 + r) : -(now + later) / pmt),
  RATE: ([n, pmt, now, later = 0, due = 0, guess = 0.08]) => solve((r) => now * (1 + r) ** n + pmt * (1 + r * due) * grow(r, n) + later, guess),
  NPV: ([r, ...cash]) => sum(cash.map((c, i) => c / (1 + r) ** (i + 1))),
  IRR: (cash) => solve((r) => sum(cash.map((c, i) => c / (1 + r) ** i)), 0.1),
  EFFECT: ([r, m]) => (1 + r / m) ** m - 1,
  NOMINAL: ([r, m]) => m * ((1 + r) ** (1 / m) - 1),
  DATE: ([y, m, d]) => Date.UTC(y, m - 1, d) / DAY + EPOCH,
  DURATION: duration,
  MDURATION: (a) => duration(a) / (1 + a[3] / (a[4] ?? 1)),
  SUM: sum, AVERAGE: mean, MIN: (a) => Math.min(...a), MAX: (a) => Math.max(...a), PRODUCT: (a) => a.reduce((x, y) => x * y, 1),
  STDEV: (a) => Math.sqrt(variance(a, true)), "STDEV.S": (a) => Math.sqrt(variance(a, true)), "STDEV.P": (a) => Math.sqrt(variance(a, false)), STDEVP: (a) => Math.sqrt(variance(a, false)),
  VAR: (a) => variance(a, true), "VAR.S": (a) => variance(a, true), "VAR.P": (a) => variance(a, false), VARP: (a) => variance(a, false),
  SQRT: ([x]) => Math.sqrt(x), ABS: ([x]) => Math.abs(x), EXP: ([x]) => Math.exp(x), LN: ([x]) => Math.log(x),
  LOG: ([x, base = 10]) => Math.log(x) / Math.log(base), LOG10: ([x]) => Math.log10(x), POWER: ([x, y]) => x ** y,
  ROUND: ([x, d = 0]) => Math.round((x + Number.EPSILON) * 10 ** d) / 10 ** d, PI: () => Math.PI,
  SIN: ([x]) => Math.sin(x), COS: ([x]) => Math.cos(x), TAN: ([x]) => Math.tan(x), RADIANS: ([x]) => (x * Math.PI) / 180,
  "NORM.S.DIST": ([z]) => normal(z), NORMSDIST: ([z]) => normal(z),
  FACT: ([n]) => { let x = 1; for (let i = 2; i <= Math.min(170, n); i++) x *= i; return x; },
  COMBIN: ([n, k]) => { let x = 1; for (let i = 1; i <= Math.min(k, 1000); i++) x = (x * (n - k + i)) / i; return Math.round(x); },
};
export const FUNCTIONS = Object.keys(FN);
const MOST = 600;

/** The value of a formula. Throws a plain sentence when it can't be worked out. */
export function calculate(formula: string, ans = 0): number {
  const text = formula.trim().replace(/^=/, "").replace(/[−–]/g, "-").replace(/[×]/g, "*").replace(/÷/g, "/").replace(/√\s*\(/g, "SQRT(").replace(/[₹$€£]/g, "").replace(/π/g, "PI()");
  if (!text) throw new Error("Type a calculation.");
  if (text.length > MOST) throw new Error("That's too long.");
  let at = 0;
  let inside = 0;
  const skip = () => { while (/\s/.test(text[at] ?? "")) at++; };
  const take = (c: string) => (skip(), text[at] === c ? (at++, true) : false);

  function add(): number {
    let x = times();
    for (;;) {
      if (take("+")) x += times();
      else if (take("-")) x -= times();
      else return x;
    }
  }
  function times(): number {
    let x = signed();
    for (;;) {
      if (take("*")) x *= signed();
      else if (take("/")) x /= signed();
      else if ((skip(), text[at] === "(")) x *= signed(); // 2(3+4)
      else return x;
    }
  }
  function signed(): number {
    if (take("-")) return -signed();
    if (take("+")) return signed();
    return power();
  }
  function power(): number {
    const x = percent();
    return take("^") ? x ** signed() : x;
  }
  function percent(): number {
    let x = value();
    while (take("%")) x /= 100;
    return x;
  }
  function list(end: string): number[] {
    const out: number[] = [];
    inside++;
    if (!take(end)) {
      do {
        skip();
        if (take("{")) out.push(...list("}"));
        else out.push(add());
      } while (take(",") || take(";"));
      if (!take(end)) throw new Error("A bracket isn't closed.");
    }
    inside--;
    return out;
  }
  function value(): number {
    skip();
    // Commas separate values inside a function, and thousands anywhere else.
    const number = (inside ? /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i : /^((?:\d+(?:,\d{2,3})+|\d+)(?:\.\d*)?|\.\d+)(e[+-]?\d+)?/i).exec(text.slice(at));
    if (number) {
      at += number[0].length;
      return Number(number[0].replace(/,/g, ""));
    }
    const name = /^[a-z][a-z0-9.]*/i.exec(text.slice(at))?.[0];
    if (name) {
      at += name.length;
      if (/^ans$/i.test(name)) return ans;
      const fn = Object.hasOwn(FN, name.toUpperCase()) ? FN[name.toUpperCase()] : null;
      if (!fn) throw new Error(`${name} isn't something the calculator knows.`);
      if (!take("(")) throw new Error(`${name.toUpperCase()} needs brackets after it.`);
      return fn(list(")"));
    }
    if (take("(")) {
      const kept = inside;
      inside = 0;
      const x = add();
      inside = kept;
      if (!take(")")) throw new Error("A bracket isn't closed.");
      return x;
    }
    throw new Error(at >= text.length ? "This isn't finished." : `"${text[at]}" doesn't belong there.`);
  }

  const x = add();
  skip();
  if (at < text.length) throw new Error(`"${text[at]}" doesn't belong there.`);
  if (!Number.isFinite(x)) throw new Error("This has no answer, for example because it divides by zero.");
  return x;
}
export const tryCalculate = (formula: string): number | null => {
  try {
    return calculate(formula);
  } catch {
    return null;
  }
};

// ── Amounts as printed ───────────────────────────────────────────────────────

export type Unit = "" | "%" | "bps" | "crore" | "lakh" | "million" | "billion";
export type Amount = { value: number; decimals: number; unit: Unit };
const UNIT: [RegExp, Unit][] = [[/^(%|per\s?cent|percent)/i, "%"], [/^(bps?|basis points?)\b/i, "bps"], [/^(crores?|cr)\b/i, "crore"], [/^(lakhs?|lacs?)\b/i, "lakh"], [/^(millions?|mn)\b/i, "million"], [/^(billions?|bn)\b/i, "billion"]];
const NUMBER = /([-−–+]?)\s*(?:INR|Rs\.?|USD|EUR|GBP|₹|\$|€|£)?\s*([-−–]?)((?:\d+(?:,\d{2,3})+|\d+)(?:\.\d+)?|\.\d+)\s*/i;

function readAmount(text: string): { amount: Amount; before: string; after: string } | null {
  const m = NUMBER.exec(text);
  if (!m) return null;
  let after = text.slice(m.index + m[0].length);
  const unit = UNIT.find(([re]) => re.test(after));
  if (unit) after = after.replace(unit[0], "");
  const minus = /[-−–]/.test(m[1]) !== /[-−–]/.test(m[2]);
  // Accounts print losses in brackets.
  const losses = /\(\s*$/.test(text.slice(0, m.index)) && /^\s*\)/.test(after);
  const digits = m[3].replace(/,/g, "");
  return { amount: { value: (minus || losses ? -1 : 1) * Number(digits), decimals: digits.split(".")[1]?.length ?? 0, unit: unit?.[1] ?? "" }, before: text.slice(0, m.index).trim(), after: after.trim() };
}
/** The number in "INR 4,31,500", "−4.72%" or "124 bps". Null when there's more to the text than a number. */
export function amountOf(text: string): Amount | null {
  const r = readAmount(text.trim());
  if (!r) return null;
  const rest = `${r.before} ${r.after}`.replace(/\b(INR|Rs\.?|USD|EUR|GBP|years?|yrs?|days?|months?|times|units?|shares?|per annum|p\.?a\.?|approx(imately)?|about)\b|[₹$€£().~≈=]|\bx\b/gi, "").trim();
  return rest ? null : r.amount;
}
/** The one number inside any text, as in "Company receives 1,47,384". */
export function amountIn(text: string): Amount | null {
  const r = readAmount(text);
  return r && !/\d/.test(r.before + r.after) ? r.amount : null;
}

const SCALES: Record<Unit, number[]> = { "": [1], "%": [100, 1], bps: [10_000, 100, 1], crore: [1e-7, 1], lakh: [1e-5, 1], million: [1e-6, 1], billion: [1e-9, 1] };
/** How far a worked-out value is from a printed one, in its last printed digit. */
const steps = (x: number, a: Amount) => Math.min(...SCALES[a.unit].map((s) => Math.abs(x * s - a.value))) * 10 ** a.decimals;

/** Whether a worked-out value is the number in this text, allowing for rounding. */
export function agrees(value: number, text: string): boolean {
  const a = amountIn(text);
  return !!a && steps(value, a) <= 1.01;
}
/** Which option a worked-out value matches, or null when none does. Allows for rounding. */
export function optionFor(value: number, options: string[]): number | null {
  const near = options.flatMap((o, i) => { const a = amountIn(o); return a ? [{ i, off: steps(value, a) }] : []; }).sort((a, b) => a.off - b.off);
  return near.length && near[0].off <= 1.01 && (near.length < 2 || near[1].off > near[0].off + 1e-9) ? near[0].i : null;
}

/** Whether a typed answer is right: rounded either way is fine, but not when it's nearer to a wrong option. */
export function typedRight(typed: string, right: string, others: string[] = []): boolean {
  const said = amountOf(typed);
  const want = amountOf(right);
  if (!said || !want) return false;
  const fits = (value: number) => {
    const close = Math.abs(value - want.value);
    // Within one of the last printed digit, or the right answer rounded to three figures or more.
    const figures = String(Math.abs(said.value)).replace(/\D/g, "").replace(/^0+/, "").length;
    const rounded = figures >= 3 && said.decimals < want.decimals && close <= 0.5 * 10 ** -said.decimals + 1e-9;
    if (!(close <= 10 ** -want.decimals + 1e-9 || rounded)) return false;
    return !others.some((o) => { const a = amountOf(o); return a && a.value !== want.value && Math.abs(value - a.value) <= close; });
  };
  const base: Record<Unit, number> = { "": 1, "%": 1e-2, bps: 1e-4, crore: 1e7, lakh: 1e5, million: 1e6, billion: 1e9 };
  if (said.unit !== want.unit && ((said.unit && want.unit) || base[said.unit] > 1)) {
    return fits((said.value * base[said.unit]) / base[want.unit]);
  }
  // 0.0845 for 8.45%.
  return fits(said.value) || (!said.unit && want.unit === "%" && Math.abs(said.value) < 1 && Math.abs(want.value) >= 1 && fits(said.value * 100));
}

/** A value written like the options around it: "8.45%", "INR 950.26", "4,31,500". */
export function writeAmount(value: number, unit: string, decimals: number): string {
  const scaled = unit === "%" ? value * 100 : unit === "bps" ? value * 10_000 : value;
  const digits = Math.max(0, Math.min(6, decimals));
  const text = Math.abs(scaled).toLocaleString(unit === "INR" ? "en-IN" : "en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const sign = scaled < 0 && /[1-9]/.test(text) ? "−" : "";
  if (unit === "%") return `${sign}${text}%`;
  if (/^(INR|USD|EUR|GBP|₹|\$|€|£)$/.test(unit)) return `${sign}${unit}${unit.length > 1 ? " " : ""}${text}`;
  return `${sign}${text}${unit ? ` ${unit}` : ""}`;
}
/** Shows a calculator result without a tail of stray digits. */
export const showNumber = (x: number) => (x && (Math.abs(x) >= 1e12 || Math.abs(x) < 1e-6) ? x.toPrecision(8).replace(/\.?0+(e|$)/, "$1") : String(Number(x.toFixed(8))));
