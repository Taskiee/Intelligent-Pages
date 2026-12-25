import type { DocElement } from "@/lib/document/model";
import { sentenceLang, type Lang } from "./language";

/** One thing the narrator says: a sentence, a table row or an equation. */
export type Utterance = {
  key: string;
  elementId: string;
  page: number;
  /** Position within the element, and the slice of the element's text it covers. */
  part: number;
  start: number;
  end: number;
  /** What Kokoro is asked to say. */
  spoken: string;
  /** The language to say it in. English when missing. */
  lang?: Lang;
  /** Visuals to bring into view while this is spoken. */
  focusIds: string[];
};

/** Kokoro accepts about 510 phonemes at once, so longer text is split. */
export const MAX_CHUNK_CHARS = 300;

const ABBREVIATION = /(?:\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|cf|al|Fig|Figs|Eq|Eqs|No|Nos|Vol|Ch|Sec|pp?|Ltd|Inc|Co|Corp|Pvt|Rs|approx|est|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)|\b[A-Z])\.$/;

/** Splits text into sentences and returns their exact positions, so highlighting always matches. */
export function sentenceSpans(text: string): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = [];
  let start = 0;
  const re = /[.!?…।॥]+["'”’)\]]*(?=\s|$)/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const end = m.index + m[0].length;
    const soFar = text.slice(start, end);
    const next = text.slice(end).trimStart();
    if (m[0] === "." && (ABBREVIATION.test(soFar) || /^[a-z]/.test(next)) && next) continue;
    if (/^\(?[\dA-Za-z]{1,3}[.)]$/.test(soFar.trim())) continue; // "1." list markers
    spans.push({ start, end });
    start = end;
  }
  if (text.slice(start).trim()) spans.push({ start, end: text.length });
  return spans
    .map(({ start: s, end: e }) => {
      const lead = text.slice(s, e).length - text.slice(s, e).trimStart().length;
      return { start: s + lead, end: s + text.slice(s, e).trimEnd().length };
    })
    .filter((s) => s.end > s.start)
    .flatMap((s) => splitLong(text, s));
}

function splitLong(text: string, span: { start: number; end: number }): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let { start } = span;
  while (span.end - start > MAX_CHUNK_CHARS) {
    const slice = text.slice(start, start + MAX_CHUNK_CHARS);
    const clause = Math.max(slice.lastIndexOf("; "), slice.lastIndexOf(", "), slice.lastIndexOf(": "), slice.lastIndexOf(" — "));
    const space = slice.lastIndexOf(" ");
    const cut = clause > MAX_CHUNK_CHARS * 0.4 ? clause + 1 : space > 0 ? space : MAX_CHUNK_CHARS;
    out.push({ start, end: start + cut });
    start += cut;
    while (text[start] === " ") start++;
  }
  if (span.end > start) out.push({ start, end: span.end });
  return out;
}

const SCALE: Record<string, string> = { cr: "crore", crore: "crore", crores: "crore", lakh: "lakh", lakhs: "lakh", mn: "million", m: "million", million: "million", bn: "billion", b: "billion", billion: "billion", k: "thousand", tn: "trillion", trillion: "trillion" };
const GREEK: Record<string, string> = { α: "alpha", β: "beta", γ: "gamma", δ: "delta", Δ: "delta", "∆": "delta", ε: "epsilon", θ: "theta", λ: "lambda", μ: "mu", π: "pi", ρ: "rho", σ: "sigma", Σ: "sigma", τ: "tau", φ: "phi", ω: "omega", Ω: "omega" };

/** Expands symbols a voice would skip or misread. Wording is never changed. */
export function speakable(text: string): string {
  return text
    .replace(/(₹|\bRs\.?\s?|\bINR\s?|€|\$|£)\s?([\d][\d,]*(?:\.\d+)?)(?:\s?(crores?|cr|lakhs?|million|mn|billion|bn|trillion|tn|m|b|k)\b)?/gi, (_, cur: string, num: string, scale?: string) => {
      const unit = /₹|rs|inr/i.test(cur) ? "rupees" : cur === "€" ? "euros" : cur === "£" ? "pounds" : "dollars";
      return `${num.replace(/,/g, "")}${scale ? ` ${SCALE[scale.toLowerCase()] ?? scale}` : ""} ${unit}`;
    })
    .replace(/\b(rupees|dollars|euros|pounds)\.(?=\s[a-z])/g, "$1") // "Rs. 100 Cr. in"
    .replace(/(\d),(?=\d{2,3}\b)/g, "$1")
    .replace(/(\d)\s?[–−-]\s?(\d+(?:\.\d+)?)\s?%/g, "$1 to $2 percent")
    .replace(/(^|\s)[−-](\d)/g, "$1minus $2")
    .replace(/(\d)\s?%/g, "$1 percent")
    .replace(/\bFigs?\.\s?(?=\d)/g, "Figure ")
    .replace(/\bEqs?\.\s?(?=\d)/g, "Equation ")
    .replace(/\be\.g\.,?/gi, "for example,")
    .replace(/\bi\.e\.,?/gi, "that is,")
    .replace(/\bvs\.?(?=\s)/g, "versus")
    .replace(/\s=\s/g, " equals ")
    .replace(/≈/g, " approximately equals ").replace(/≤/g, " less than or equal to ").replace(/≥/g, " greater than or equal to ")
    .replace(/≠/g, " not equal to ").replace(/±/g, " plus or minus ").replace(/×/g, " times ").replace(/÷/g, " divided by ")
    .replace(/[α-ωΑ-Ω∆]/g, (g) => (GREEK[g] ? ` ${GREEK[g]} ` : g))
    .replace(/^[•◦▪‣●○■]\s*/, "")
    .replace(/\[\d+(?:[,–-]\s?\d+)*\]/g, "")
    .replace(/https?:\/\/\S+/g, "web link")
    .replace(/\s+/g, " ")
    .trim();
}

/** For other languages, only clean up. The voice reads numbers and signs in its own language. */
const plain = (text: string) => text.replace(/^[•◦▪‣●○■]\s*/, "").replace(/\[\d+(?:[,–-]\s?\d+)*\]/g, "").replace(/https?:\/\/\S+/g, "").replace(/₹\s?([\d,.]+)/g, "$1 रुपये").replace(/\s+/g, " ").trim();

/** Reads an equation the way a teacher would: m = (1+c)/(r+c) → "m equals 1 plus c, all over r plus c". */
export function speakEquation(source: string): string {
  let t = source.replace(/\(\d+(?:\.\d+)*\)\s*$/, "").trim();
  // Some EPUBs carry equations as LaTeX.
  t = t.replace(/^\$+|\$+$/g, "").replace(/\\d?frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)").replace(/\\(times|cdot)\b/g, "×").replace(/\\([a-z]+)/gi, " $1 ").replace(/\\/g, " ");
  t = t.replace(/\(([^()]+)\)\s*[/÷]\s*\(([^()]+)\)/g, " $1, all over $2, ");
  t = t.replace(/\(([^()]+)\)\s*[/÷]/g, " $1, all over ");
  t = t.replace(/[/÷]\s*\(([^()]+)\)/g, " over $1, ");
  t = t
    .replace(/√\s*\(?([^()\s]+)\)?/g, " square root of $1 ")
    .replace(/\^\s*2\b|²/g, " squared ").replace(/\^\s*3\b|³/g, " cubed ")
    .replace(/\^\s*\(([^()]+)\)/g, " to the power of $1, ").replace(/\^\s*(\w+)/g, " to the power of $1 ")
    .replace(/_\{?(\w+)\}?/g, " sub $1 ")
    .replace(/∑/g, " the sum of ").replace(/∏/g, " the product of ").replace(/∫/g, " the integral of ").replace(/∞/g, " infinity ").replace(/∂/g, " partial ")
    .replace(/=/g, " equals ").replace(/\+/g, " plus ").replace(/[−–-]/g, " minus ").replace(/[*×·]/g, " times ").replace(/[/÷]/g, " over ")
    .replace(/</g, " less than ").replace(/>/g, " greater than ")
    .replace(/[()[\]{}]/g, ", ");
  return speakable(t).replace(/(,\s*)+/g, ", ").replace(/^,\s*|,\s*$/g, "").replace(/\s+,/g, ",").trim();
}

/** Everything to narrate on a page, in reading order. */
export function pageUtterances(page: number, elements: DocElement[], book: Lang = "en"): Utterance[] {
  const say = (text: string) => (sentenceLang(text, book) === "en" ? speakable(text) : plain(text));
  const out: Utterance[] = [];
  const add = (e: DocElement, part: number, start: number, end: number, spoken: string, focusIds: string[] = []) => {
    if (!/[\p{L}\p{N}]/u.test(spoken)) return;
    const lang = e.type === "equation" ? "en" : sentenceLang(spoken, book);
    out.push({ key: `${e.id}:${part}`, elementId: e.id, page, part, start, end, spoken, focusIds, ...(lang === "en" ? {} : { lang }) });
  };
  elements.forEach((e) => {
    if (e.type === "furniture" || e.type === "figure") return;
    if (e.type === "equation") return add(e, 0, 0, e.text.length, speakEquation(e.text));
    if (e.type === "table" && e.rows) {
      const header = e.hasHeader ? e.rows[0] : null;
      e.rows.forEach((row, r) => {
        const spoken =
          header && r > 0
            ? row.map((c, i) => (c ? (i === 0 ? say(c) : `${header[i] ? `${say(header[i])}: ` : ""}${say(c)}`) : "")).filter(Boolean).join(", ")
            : row.filter(Boolean).map(say).join(", ");
        // Very wide rows still have to fit one Kokoro request.
        const pieces = sentenceSpans(spoken);
        pieces.forEach((p, i) => add(e, r * 100 + i, r, r, `${spoken.slice(p.start, p.end)}${i === pieces.length - 1 ? "." : ""}`));
      });
      return;
    }
    sentenceSpans(e.text).forEach((s, i) => {
      const display = e.text.slice(s.start, s.end);
      const refs = e.type === "caption" ? (e.linkedId ? [e.linkedId] : []) : (e.refs ?? []).filter((id) => mentions(display, id, elements));
      let spoken = say(display);
      if (e.type === "heading" && !/[.!?:।]$/.test(spoken)) spoken += ".";
      add(e, i, s.start, s.end, spoken, refs);
    });
  });
  return out;
}

function mentions(sentence: string, id: string, elements: DocElement[]) {
  const target = elements.find((e) => e.id === id);
  const caption = target?.type === "caption" ? target : elements.find((e) => e.id === target?.linkedId);
  const number = caption?.text.match(/\d+(?:[.\-]\d+)*[a-z]?/)?.[0];
  return !!number && new RegExp(`(fig|table|chart|exhibit|graph|diagram)\\S*\\s*${number.replace(/[.\-]/g, "\\$&")}\\b`, "i").test(sentence);
}
