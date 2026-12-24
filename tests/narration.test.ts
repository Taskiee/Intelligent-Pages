import { describe, expect, it } from "vitest";
import type { DocElement } from "@/lib/document/model";
import { MAX_CHUNK_CHARS, pageUtterances, sentenceSpans, speakEquation, speakable } from "@/lib/narration/text";
import { NarrationPlayer, type AudioLike } from "@/lib/narration/player";

const sentences = (t: string) => sentenceSpans(t).map((s) => t.slice(s.start, s.end));

describe("sentences", () => {
  it("isn't fooled by abbreviations, decimals or initials", () => {
    expect(sentences("Dr. Rao cut it by 0.50% i.e. a little. See Fig. 3.2 for J. Smith's view! Really?")).toEqual(["Dr. Rao cut it by 0.50% i.e. a little.", "See Fig. 3.2 for J. Smith's view!", "Really?"]);
  });
  it("splits 4,000 characters into chunks Kokoro can take, losing nothing", () => {
    const text = ("The reserve ratio matters, because banks lend what remains, and that lending creates further deposits elsewhere ".repeat(9).trim() + ". Short one. ").repeat(4).trim().padEnd(4000, " x");
    expect(text.length).toBeGreaterThanOrEqual(4000);
    const parts = sentences(text);
    expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
    expect(parts.join(" ").replace(/\s+/g, "")).toBe(text.replace(/\s+/g, ""));
  });
});

describe("spoken form", () => {
  it.each([
    ["₹1,16,000 crore was released.", "116000 crore rupees was released."],
    ["Revenue was ₹100 Cr in 2024", "Revenue was 100 crore rupees in 2024"],
    ["It cost $2.5 bn.", "It cost 2.5 billion dollars."],
    ["It cost ₹500. Then more", "It cost 500 rupees. Then more"],
    ["growth of 5–7%", "growth of 5 to 7 percent"],
    ["cut by 0.50%", "cut by 0.50 percent"],
    ["See Fig. 3 [12, 14]", "See Figure 3"],
    ["$5 million more", "5 million dollars more"],
    ["$5 by Monday", "5 dollars by Monday"],
  ])("%s", (input, spoken) => expect(speakable(input)).toBe(spoken));
  it("reads equations as words", () => {
    expect(speakEquation("m = (1+c)/(r+c)")).toBe("m equals 1 plus c, all over r plus c");
    expect(speakEquation("E = mc^2 (4.1)")).toBe("E equals mc squared");
    expect(speakEquation("$m\\ = \\ \\frac{1 + c}{r + c}$")).toBe("m equals 1 plus c, all over r plus c");
  });
  it("reads tables with their headers, and points at figures", () => {
    const els: DocElement[] = [
      { id: "t", type: "table", text: "", hasHeader: true, rows: [["Year", "Revenue"], ["2025", "₹120 Cr"]] },
      { id: "p", type: "paragraph", text: "First. Figure 3.2 shows it.", refs: ["f"] },
      { id: "f", type: "figure", text: "axis labels", linkedId: "c" },
      { id: "c", type: "caption", text: "Figure 3.2: Rates", linkedId: "f" },
      { id: "m", type: "furniture", text: "Page 9" },
    ];
    const u = pageUtterances(1, els);
    expect(u.map((x) => x.spoken)).toEqual(["Year, Revenue.", "2025, Revenue: 120 crore rupees.", "First.", "Figure 3.2 shows it.", "Figure 3.2: Rates"]);
    expect(u.map((x) => x.focusIds)).toEqual([[], [], [], ["f"], ["f"]]);
  });
});

describe("player", () => {
  const settle = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
  function setup(pages: Record<number, string[]>, opts: { fail?: Set<string>; ready?: boolean; pace?: number } = {}) {
    const spoken: string[] = [];
    const moved: number[] = [];
    const audio: AudioLike & { playing: boolean } = { src: "", currentTime: 0, playbackRate: 1, playing: false, onended: null, onerror: null, play() { this.playing = true; return Promise.resolve(); }, pause() { this.playing = false; } };
    const toList = (p: number) => pageUtterances(p, pages[p].map((text, i) => ({ id: `p${p}_${i}`, type: "paragraph" as const, text })));
    const player = new NarrationPlayer({
      audio, pageCount: Object.keys(pages).length, voice: "af_heart", speed: 1, createUrl: () => `u${spoken.length}`, revokeUrl: () => {},
      engine: { isReady: () => opts.ready ?? false, pace: () => opts.pace ?? null, onLoad: () => () => {}, speak: async (text, voice) => { if (opts.fail?.has(text)) throw new Error("no"); spoken.push(`${voice}:${text}`); return { blob: new Blob(), seconds: 6 }; } },
      loadPage: async (p) => toList(p), onPage: (p) => moved.push(p),
    });
    player.setPage(1, toList(1));
    const end = async () => { audio.currentTime = 0; (audio.onended as () => void)(); await settle(); };
    return { player, audio, spoken, moved, end, toList, at: () => player.getSnapshot() };
  }
  const three = { 1: ["One.", "Two.", "Three."], 2: ["Four.", "Five."], 3: ["Six."] };

  it("plays through pages in order, then stops", async () => {
    const t = setup(three);
    t.player.play(); await settle();
    const heard: string[] = [];
    for (let i = 0; i < 6; i++) { heard.push(t.at().current!.spoken); await t.end(); }
    expect(heard).toEqual(["One.", "Two.", "Three.", "Four.", "Five.", "Six."]);
    expect(t.moved).toEqual([2, 3]);
    expect(t.at().status).toBe("stopped");
    expect(t.spoken).toHaveLength(6); // each sentence made once, ahead of time
  });
  it("pause and play keep the place; stop returns to the top of the page", async () => {
    const t = setup(three);
    t.player.play(); await settle(); await t.end();
    t.audio.currentTime = 2; t.player.toggle();
    expect([t.at().status, t.audio.playing, t.at().index]).toEqual(["paused", false, 1]);
    t.player.toggle(); await settle();
    expect([t.at().status, t.audio.currentTime, t.at().index]).toEqual(["playing", 2, 1]);
    t.player.stop();
    expect([t.at().status, t.at().page, t.at().index]).toEqual(["stopped", 1, 0]);
  });
  it("skips ten seconds across sentences, allowing for speed", async () => {
    const t = setup(three);
    t.player.play(); await settle();
    t.audio.currentTime = 1; await t.player.skip(10); await settle(); // 11s = 6 + 5
    expect([t.at().index, t.audio.currentTime]).toEqual([1, 5]);
    await t.player.skip(-10); await settle(); // 11 - 10 = 1s
    expect([t.at().index, t.audio.currentTime]).toEqual([0, 1]);
    await t.player.skip(-10); await settle();
    expect([t.at().index, t.at().page]).toEqual([0, 1]);
    t.audio.currentTime = 0; t.player.setSpeed(3); await t.player.skip(10); await settle(); // 30s is past the page
    expect(t.at().page).toBe(2);
  });
  it("has the first sentences waiting before Play is pressed", async () => {
    const t = setup(three, { ready: true });
    await settle();
    expect(t.at().status).toBe("stopped");
    expect(t.spoken).toEqual(["af_heart:One.", "af_heart:Two.", "af_heart:Three."]);
  });
  it("gets well ahead while paused, into the next page", async () => {
    const long = { 1: Array.from({ length: 30 }, (_, i) => `One ${i}.`), 2: Array.from({ length: 30 }, (_, i) => `Two ${i}.`) };
    const t = setup(long, { ready: true });
    t.player.play(); await settle(); t.player.pause();
    for (let i = 0; i < 12; i++) await settle();
    expect(t.at().status).toBe("paused");
    expect(t.spoken.length).toBeGreaterThanOrEqual(40);
  });
  it("changes voice from the current sentence", async () => {
    const t = setup(three);
    t.player.play(); await settle(); await t.end();
    t.player.setVoice("am_echo"); await settle();
    expect(t.at()).toMatchObject({ index: 1, status: "playing", voice: "am_echo" });
    expect(t.spoken).toContain("am_echo:Two.");
  });
  it("keeps the place when narration fails, and retries", async () => {
    const fail = new Set(["Two."]);
    const t = setup(three, { fail });
    t.player.play(); await settle(); await t.end();
    expect(t.at()).toMatchObject({ status: "error", index: 1 });
    fail.clear(); t.player.retry(); await settle();
    expect(t.at()).toMatchObject({ status: "playing", index: 1, error: null });
  });
  it("carries on from the new page when the reader turns it", async () => {
    const t = setup(three);
    t.player.play(); await settle();
    t.player.setPage(3, t.toList(3)); await settle();
    expect(t.at()).toMatchObject({ page: 3, status: "playing" });
    expect(t.at().current?.spoken).toBe("Six.");
  });
});
