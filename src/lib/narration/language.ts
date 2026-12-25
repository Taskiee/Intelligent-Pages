/** Languages a book can be read in: scanned text, narration and sentence breaks. */
export type Lang = "en" | "hi" | "es" | "fr" | "it" | "pt";

type Info = {
  name: string;
  /** Tesseract models. Indian books often mix in English. */
  ocr: string;
  /** Kokoro voices for the two narrators. French has only one. */
  voices: { af_heart: string; am_echo: string };
  /** Common short words, to recognise the language from a page. */
  words: string;
};
export const LANGS: Record<Lang, Info> = {
  en: { name: "English", ocr: "eng", voices: { af_heart: "af_heart", am_echo: "am_echo" }, words: "the of and to is that in for with this are by from which was have" },
  hi: { name: "Hindi", ocr: "hin+eng", voices: { af_heart: "hf_alpha", am_echo: "hm_omega" }, words: "" },
  es: { name: "Spanish", ocr: "spa", voices: { af_heart: "ef_dora", am_echo: "em_alex" }, words: "el los las del que una por con para como más está pero sus este" },
  fr: { name: "French", ocr: "fra", voices: { af_heart: "ff_siwis", am_echo: "ff_siwis" }, words: "le les des est une dans pour que qui sur avec par sont cette plus aux" },
  it: { name: "Italian", ocr: "ita", voices: { af_heart: "if_sara", am_echo: "im_nicola" }, words: "il gli della che una per con sono questo non come nel alla dei più" },
  pt: { name: "Portuguese", ocr: "por", voices: { af_heart: "pf_dora", am_echo: "pm_alex" }, words: "os das dos que uma para com não por mais como são sua ao pelo" },
};
export const isLang = (v: unknown): v is Lang => typeof v === "string" && Object.prototype.hasOwnProperty.call(LANGS, v);

const share = (text: string, re: RegExp) => (text.match(re)?.length ?? 0) / Math.max(1, text.match(/\p{L}/gu)?.length ?? 0);

/** The main language of some text, or null when there's too little to tell. */
export function detectLang(text: string): Lang | null {
  if (share(text, /\p{Script=Devanagari}/gu) > 0.3) return "hi";
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (words.length < 25) return null;
  const scores = (Object.keys(LANGS) as Lang[]).filter((l) => LANGS[l].words).map((l) => {
    const common = new Set(LANGS[l].words.split(" "));
    return { l, n: words.filter((w) => common.has(w)).length / words.length };
  }).sort((a, b) => b.n - a.n);
  return scores[0].n > 0.05 && scores[0].n > scores[1].n * 1.25 ? scores[0].l : null;
}

/**
 * Many Hindi PDFs look right but carry damaged text: joined letters come out
 * empty, or vowel signs stand alone. Such a page is better read from its picture.
 */
export function damagedHindi(raw: string): boolean {
  if (share(raw, /\p{Script=Devanagari}/gu) < 0.2) return false;
  // eslint-disable-next-line no-control-regex
  const lost = raw.match(/[\u0000\ufffd]/g)?.length ?? 0;
  const loose = raw.match(/(?:^|\s)[\u0900-\u0903\u093a-\u094d]/g)?.length ?? 0;
  return lost + loose > Math.max(1, (raw.match(/\p{Script=Devanagari}/gu)?.length ?? 0) * 0.01);
}

/** The voice for one sentence. A Hindi book's English sentences get the English voice, and the other way round. */
export function sentenceLang(text: string, book: Lang): Lang {
  const hindi = share(text, /\p{Script=Devanagari}/gu);
  if (hindi > 0.3) return "hi";
  return book === "hi" ? "en" : book;
}
