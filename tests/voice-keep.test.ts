import { describe, expect, it } from "vitest";
// @ts-expect-error plain script, also used by the voice worker
import * as keep from "../public/tts/keep.js";

const DATA = Uint8Array.from({ length: 105 }, (_, i) => i);
class FakeCache {
  store = new Map<string, { body: Uint8Array; headers: [string, string][] }>();
  constructor(public room = Infinity) {}
  async match(k: string) { const x = this.store.get(k); return x && new Response(x.body.slice(), { headers: x.headers }); }
  async put(k: string, r: Response) {
    const body = new Uint8Array(await r.arrayBuffer());
    const used = Array.from(this.store.values()).reduce((n, x) => n + x.body.length, 0);
    if (used + body.length > this.room) throw new DOMException("full", "QuotaExceededError");
    this.store.set(k, { body, headers: Array.from(r.headers) });
  }
  async keys() { return Array.from(this.store.keys(), (url) => ({ url })); }
  async delete(k: string | { url: string }) { return this.store.delete(typeof k === "string" ? k : k.url); }
}
/** A server that can break off after some bytes, once for each number given. */
function server(breaks: number[] = [], ranges = true) {
  const asked: number[] = [];
  const fetch = async (_: string, init?: { headers: { Range: string } }) => {
    const from = ranges ? Number(/\d+/.exec(init?.headers.Range ?? "0")![0]) : 0;
    asked.push(from);
    const cut = breaks.shift();
    let sent = from;
    const body = new ReadableStream({ pull(c) {
      if (cut !== undefined && sent >= cut) return c.error(new Error("connection lost"));
      if (sent >= DATA.length) return c.close();
      c.enqueue(DATA.slice(sent, Math.min(sent + 7, DATA.length)));
      sent += 7;
    } });
    return new Response(body, { status: from ? 206 : 200, headers: { "content-length": String(DATA.length - from), ...(from ? { "content-range": `bytes ${from}-104/105` } : {}) } });
  };
  return { fetch, asked };
}
const get = async (cache: FakeCache, s: ReturnType<typeof server>) => {
  let ok: boolean | null = null;
  const res: Response = await keep.download(cache, "m.onnx", "u", { fetch: s.fetch, part: 20, wait: async () => {}, onKept: (k: boolean) => (ok = k) });
  const bytes = await res.arrayBuffer().then((b) => new Uint8Array(b), () => null);
  return { bytes, ok };
};

describe("keeping the voice on the device", () => {
  it("saves it once and never asks again", async () => {
    const c = new FakeCache();
    expect(await get(c, server())).toEqual({ bytes: DATA, ok: true });
    expect((await keep.kept(c, "m.onnx")).done).toBe(true);
    expect(new Uint8Array(await (await keep.fromDevice(c, "m.onnx")).arrayBuffer())).toEqual(DATA);
  });
  it("carries on after the connection drops, without repeating or losing a byte", async () => {
    const c = new FakeCache();
    const s = server([35, 77]);
    expect(await get(c, s)).toEqual({ bytes: DATA, ok: true });
    expect(s.asked).toEqual([0, 35, 77]);
  });
  it("carries on after the app was closed halfway", async () => {
    const c = new FakeCache();
    expect((await get(c, server(Array(9).fill(49)))).bytes).toBeNull();
    expect(await keep.fromDevice(c, "m.onnx")).toBeUndefined();
    const s = server();
    expect(await get(c, s)).toEqual({ bytes: DATA, ok: true });
    expect(s.asked).toEqual([40]);
  });
  it("starts again when the server can't continue", async () => {
    const c = new FakeCache();
    await get(c, server(Array(9).fill(49)));
    expect(await get(c, server([], false))).toEqual({ bytes: DATA, ok: true });
  });
  it("still works on a full device, says it wasn't kept, and gives the space back", async () => {
    const c = new FakeCache(70);
    expect(await get(c, server())).toEqual({ bytes: DATA, ok: false });
    expect(c.store.size).toBe(0);
  });
  it("notices a missing piece", async () => {
    const c = new FakeCache();
    await get(c, server());
    await c.delete("/voice-part/m.onnx/2");
    expect(await keep.fromDevice(c, "m.onnx")).toBeUndefined();
    const s = server();
    expect((await get(c, s)).bytes).toEqual(DATA);
    expect(s.asked).toEqual([42 - 2]);
  });
});
