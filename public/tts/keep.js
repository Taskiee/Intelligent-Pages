// Keeps the voice model on this device in small pieces, written as they arrive.
// Saving 326 MB in one go fails without a word on phones, and the whole model
// was then downloaded again. Pieces need little memory, and a broken download
// carries on from where it stopped.
export const STORE = "owld-voice-v1";
export const PART = 8 * 1024 * 1024;
const RETRIES = 5;

const at = (file, i) => `/voice-part/${file}/${i}`;
const size = (res) => Number(res?.headers.get("content-length") ?? -1);

/** What is kept of a file: its size, how many whole pieces are there, and whether that's all of it. */
export async function kept(cache, file) {
  const note = await cache.match(at(file, "note"));
  if (!note) return null;
  const { total, part } = await note.json();
  let parts = 0;
  let bytes = 0;
  while (bytes < total) {
    const wanted = Math.min(part, total - bytes);
    if (size(await cache.match(at(file, parts))) !== wanted) break;
    parts++;
    bytes += wanted;
  }
  return { total, part, parts, bytes, done: total > 0 && bytes === total };
}
export async function drop(cache, file) {
  const mine = (await cache.keys()).filter((k) => new URL(k.url, "http://x").pathname.startsWith(`/voice-part/${file}/`));
  await Promise.all(mine.map((k) => cache.delete(k)));
}

const stream = (gen) => new ReadableStream({
  async pull(c) {
    try {
      const { done, value } = await gen.next();
      if (done) c.close();
      else c.enqueue(value);
    } catch (err) {
      c.error(err);
    }
  },
});
const answer = (gen, total) => new Response(stream(gen), { status: 200, headers: { "content-type": "application/octet-stream", ...(total ? { "content-length": String(total) } : {}) } });
async function* pieces(cache, file, count) {
  for (let i = 0; i < count; i++) yield new Uint8Array(await (await cache.match(at(file, i))).arrayBuffer());
}

/** The file from this device, or undefined if it isn't all here. */
export async function fromDevice(cache, file) {
  const have = await kept(cache, file).catch(() => null);
  return have?.done ? answer(pieces(cache, file, have.parts), have.total) : undefined;
}

/**
 * Downloads a file, keeping each piece on the way. `onKept` says at the end
 * whether all of it really is on the device.
 */
export async function download(cache, file, url, { fetch, onKept, part = PART, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let have = await kept(cache, file).catch(() => null);
  if (have && have.part !== part) have = null;
  const from = (offset) => fetch(url, offset ? { headers: { Range: `bytes=${offset}-` } } : undefined);
  let res = await from(have?.bytes ?? 0).catch((err) => {
    // Some browsers don't allow asking for the rest, so it asks for all of it.
    if (!have?.bytes) throw err;
    return from(0);
  });
  const continues = have?.bytes && res.status === 206 && Number(res.headers.get("content-range")?.split("/")[1] ?? have.total) === have.total;
  if (have?.bytes && !continues) {
    // The file changed, or the server can't continue, so it starts again.
    if (res.status !== 200) res = await from(0);
    have = null;
  }
  if (!res.ok) return res;
  const total = have ? have.total : Math.max(0, size(res));
  let keeping = total > 0;
  if (keeping && !have)
    try {
      await drop(cache, file);
      await cache.put(at(file, "note"), new Response(JSON.stringify({ total, part })));
    } catch {
      keeping = false;
    }

  async function* bytes() {
    let next = have?.parts ?? 0;
    let got = have?.bytes ?? 0;
    if (next) yield* pieces(cache, file, next);
    let buffer = new Uint8Array(part);
    let filled = 0;
    const save = async (chunk) => {
      if (!keeping) return;
      try {
        await cache.put(at(file, next++), new Response(chunk, { headers: { "content-length": String(chunk.length) } }));
      } catch {
        // No room. The voice still works now, and what was written is given back.
        keeping = false;
        await drop(cache, file).catch(() => {});
      }
    };
    for (let tries = 0; ; ) {
      try {
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          got += value.length;
          tries = 0;
          for (let i = 0; i < value.length; ) {
            const n = Math.min(part - filled, value.length - i);
            buffer.set(value.subarray(i, i + n), filled);
            filled += n;
            i += n;
            if (filled === part) {
              await save(buffer);
              buffer = new Uint8Array(part);
              filled = 0;
            }
          }
          yield value;
        }
        if (total && got < total) throw new Error("The download stopped early.");
        break;
      } catch (err) {
        for (;;) {
          if (!total || tries >= RETRIES) throw err;
          await wait(1000 * 2 ** tries++);
          const again = await from(got).catch(() => null);
          if (again?.status !== (got ? 206 : 200)) continue;
          res = again;
          break;
        }
      }
    }
    if (filled) await save(buffer.slice(0, filled));
    onKept(keeping && !!(await kept(cache, file).catch(() => null))?.done);
  }
  return answer(bytes(), total);
}
