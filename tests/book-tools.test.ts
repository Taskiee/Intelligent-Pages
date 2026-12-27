import { describe, expect, it } from "vitest";
import { FIRST_KEY, cleanKey, colorOf, findQuote, overlaps } from "@/lib/document/marks";
import { cleanText, passagesFor, searchPages } from "@/lib/document/search";
import { damagedHindi, detectLang, sentenceLang } from "@/lib/narration/language";
import { pageUtterances } from "@/lib/narration/text";
import { addReviews, answerReview, dueReviews } from "@/lib/study/review";

describe("search", () => {
  const pages = [
    { page: 1, text: "The money multiplier shows how banks create credit. Syntax is not taxation." },
    { page: 2, text: "EBITDA leaves out depreciation. A café near the Banks’ office." },
    { page: 3, text: "बैंक जमा राशि लेते हैं। ब्याज दर बढ़ती है।" },
  ];
  it("finds phrases, whatever the case, accents or quote marks", () => {
    expect(searchPages(pages, "MONEY multiplier").hits).toMatchObject([{ page: 1, match: "money multiplier" }]);
    expect(searchPages(pages, "cafe").hits[0]).toMatchObject({ page: 2, match: "café" });
    expect(searchPages(pages, "banks'").hits[0]).toMatchObject({ page: 2 });
    expect(searchPages(pages, "tax").hits).toHaveLength(1);
    expect(searchPages(pages, "ब्याज").hits).toMatchObject([{ page: 3, match: "ब्याज" }]);
  });
  it("falls back to pages with every word", () => {
    expect(searchPages(pages, "credit banks")).toMatchObject({ exact: false, hits: [{ page: 1 }] });
    expect(searchPages(pages, "credit zebra").hits).toEqual([]);
    expect(searchPages(pages, "a").hits).toEqual([]);
    expect(searchPages(pages, "(").hits).toEqual([]);
  });
  it("joins words split over two lines", () => expect(cleanText("the multi-\nplier  is well-\nKnown")).toBe("the multiplier is well- Known"));
  it("picks passages for a question", () => {
    const book = Array.from({ length: 60 }, (_, i) => ({ page: i + 1, text: `Lesson ${i + 1} covers ordinary banking matters in some detail. `.repeat(6) }));
    book[41].text = "EBITDA is earnings before interest, taxes, depreciation and amortisation. It approximates operating cash flow.";
    expect(passagesFor(book, "Where does the author explain EBITDA?").map((p) => p.page)).toEqual([42]);
    const overview = passagesFor(book, "Summarise the whole book");
    expect(overview).toHaveLength(9);
    expect(overview[8].page).toBeGreaterThan(45);
    expect(passagesFor(book, "what is it about?")).toEqual([]);
  });
});

describe("highlights", () => {
  it("finds the same words in differently spaced text", () => {
    const text = "Banks lend. Rates\nrise when banks lend more to firms.";
    const at = findQuote(text, "banks  lend\nmore")!;
    expect(text.slice(at.start, at.end)).toBe("banks lend more");
    const second = findQuote(text, "banks lend", "Rates rise when")!;
    expect(second.start).toBeGreaterThan(10);
    expect(findQuote(text, "nothing here")).toBeNull();
    expect(overlaps({ id: "1", page: 2, text: "banks lend more", before: "", at: "" }, 2, "lend more")).toBe(true);
  });
});

describe("highlight colours", () => {
  const h = { id: "1", page: 1, text: "a", before: "", at: "" };
  it("keeps old highlights yellow and ignores unknown colours", () => {
    expect([colorOf(h), colorOf({ ...h, color: "blue" }), colorOf({ ...h, color: "pink" as never })]).toEqual(["yellow", "blue", "yellow"]);
  });
  it("tidies names and never leaves one empty", () => {
    expect(cleanKey({ ...FIRST_KEY, red: "  Ask   in class ", blue: " ", green: "x".repeat(40) })).toEqual({ ...FIRST_KEY, red: "Ask in class", blue: "Blue", green: "x".repeat(24) });
  });
});

describe("revision", () => {
  const day = (n: number) => new Date(2026, 11, n, 10);
  const q = { question: "Why?", answer: "Because", source: "Book" };
  it("comes back after 1, 3 and 7 days, and starts again when missed", () => {
    let items = addReviews([], [q, q, { ...q, answer: "" }], day(1), () => "a");
    expect(items).toMatchObject([{ due: "2026-12-02", step: 0 }]);
    expect(dueReviews(items, day(1))).toEqual([]);
    expect(dueReviews(items, day(2))).toHaveLength(1);
    items = answerReview(items, "a", true, day(2));
    expect(items[0].due).toBe("2026-12-05");
    items = answerReview(items, "a", true, day(5));
    expect(items[0].due).toBe("2026-12-12");
    items = answerReview(items, "a", false, day(12));
    expect(items[0]).toMatchObject({ step: 0, due: "2026-12-13" });
    for (const d of [13, 16, 23]) items = answerReview(items, "a", true, day(d));
    items = answerReview(answerReview(items, "a", true, day(24)), "a", true, day(25));
    expect(items).toEqual([]);
  });
});

describe("languages", () => {
  it("spots damaged Hindi text", () => {
    expect(damagedHindi("ब\u0000क लोगा\u0000 से जमा रा\u0000श लेते ह\u0000")).toBe(true);
    expect(damagedHindi("बैंक लोगों से जमा राशि लेते हैं")).toBe(false);
    expect(damagedHindi("Plain \u0000 English")).toBe(false);
  });
  it("recognises the book's language", () => {
    expect(detectLang("बैंक जमा राशि लेते हैं और ऋण देते हैं।")).toBe("hi");
    expect(detectLang("The bank lends money to the firms that need it and the firms pay interest to the bank for the use of that money in the year")).toBe("en");
    expect(detectLang("El banco presta el dinero a las empresas que lo necesitan y las empresas pagan los intereses por el uso del dinero que reciben para crecer")).toBe("es");
    expect(detectLang("La banque prête de l'argent dans les villes et les entreprises paient des intérêts pour cette somme qui est utilisée avec prudence sur une année")).toBe("fr");
    expect(detectLang("too short")).toBeNull();
  });
  it("speaks each sentence in its own language", () => {
    const parts = pageUtterances(1, [{ id: "a", type: "paragraph", text: "बैंक ऋण देते हैं। ब्याज 5% है। This is called credit." }], "hi");
    expect(parts.map((p) => p.lang)).toEqual(["hi", "hi", undefined]);
    expect(parts[1].spoken).toBe("ब्याज 5% है।");
    expect(sentenceLang("Hola", "es")).toBe("es");
    expect(pageUtterances(1, [{ id: "a", type: "paragraph", text: "Up 5%." }])[0]).not.toHaveProperty("lang");
  });
});
