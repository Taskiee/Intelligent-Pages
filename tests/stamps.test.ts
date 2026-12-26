import { describe, expect, it } from "vitest";
import { noteText } from "@/lib/notes";
import { noteVideo, oldMoments, readStamp, stampHref, stampLine, videoNote } from "@/lib/stamps";

const V = "dQw4w9WgXcQ";
describe("times in notes", () => {
  it("survives a round trip and refuses anything odd", () => {
    const attrs: Record<string, string> = { "data-stamp": V, "data-t": "65", "data-i": "2" };
    expect(readStamp((n) => attrs[n] ?? null)).toEqual({ video: V, t: 65, index: 2 });
    expect(readStamp((n) => ({ "data-stamp": V, "data-t": "9" })[n] ?? null)).toEqual({ video: V, t: 9 });
    expect(readStamp((n) => ({ "data-stamp": "x\"><script>", "data-t": "9" })[n] ?? null)).toBeNull();
    expect(readStamp((n) => ({ "data-stamp": V, "data-t": "soon" })[n] ?? null)).toBeNull();
    expect(stampHref({ video: V, t: 65.8, index: 2 })).toBe(`/study?v=${V}&t=65&i=2`);
  });
  it("keeps old notes, in order and without letting text become code", () => {
    const html = oldMoments(V, [{ id: "b", t: 70, text: "<b>P = C / y</b>", tag: "Formula" }, { id: "a", t: 4, text: "" , tag: "Confused" }]);
    expect(noteText(html)).toBe("0:04 Confused 1:10 Formula <b>P = C / y</b>");
    expect(html).not.toContain("<b>");
    expect(noteText(stampLine({ video: V, t: 3, index: 1 }, "a & b"))).toBe("2, 0:03 a & b");
  });
  it("ties a note to its video", () => {
    expect([noteVideo(videoNote(V)), noteVideo("1234"), noteVideo("yt-../x")]).toEqual([V, null, null]);
  });
});
