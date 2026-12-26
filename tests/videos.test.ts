import { describe, expect, it } from "vitest";
import { clock, readYouTube, watchUrl, watched } from "@/lib/videos";

const V = "dQw4w9WgXcQ";
const L = "PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf";
describe("YouTube links", () => {
  it("reads every usual kind", () => {
    for (const url of [`https://www.youtube.com/watch?v=${V}`, `youtube.com/watch?app=desktop&v=${V}`, `https://youtu.be/${V}?si=abc`, `https://m.youtube.com/shorts/${V}`, `https://www.youtube.com/live/${V}?feature=share`, `https://www.youtube.com/embed/${V}`, `  https://youtu.be/${V}  `]) expect(readYouTube(url)).toEqual({ video: V });
    expect(readYouTube(`https://www.youtube.com/playlist?list=${L}`)).toEqual({ list: L });
    expect(readYouTube(`https://www.youtube.com/watch?v=${V}&list=${L}&index=2`)).toEqual({ video: V, list: L });
    expect(readYouTube(`https://www.youtube.com/watch?v=${V}&list=RD${V}`)).toEqual({ video: V });
    expect([`https://youtu.be/${V}?t=90`, `https://youtu.be/${V}?t=1h2m3s`, `https://youtu.be/${V}?t=2m`].map((u) => readYouTube(u)!.at)).toEqual([90, 3723, 120]);
  });
  it("refuses anything else", () => {
    for (const url of ["", "derivatives", "hello world", "https://vimeo.com/123", `https://youtube.com.evil.test/watch?v=${V}`, "https://www.youtube.com/@somebody", "javascript:alert(1)", "https://www.youtube.com/watch?v=short"]) expect(readYouTube(url)).toBeNull();
  });
  it("links back to the same second on YouTube", () => {
    expect(watchUrl({ id: V, kind: "video" }, 75.4)).toBe(`https://www.youtube.com/watch?v=${V}&t=75s`);
    expect(watchUrl({ id: L, kind: "playlist" }, 75, V)).toBe(`https://www.youtube.com/watch?v=${V}&list=${L}&t=75s`);
    expect([clock(65), clock(3729), clock(0)]).toEqual(["1:05", "1:02:09", "0:00"]);
    expect(watched({ id: V, kind: "video", title: "", channel: "", addedAt: "", at: 30, length: 60 })).toBe(50);
  });
});
