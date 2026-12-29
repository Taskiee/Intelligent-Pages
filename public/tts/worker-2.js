// Runs Kokoro off the main thread, so generating speech never freezes the page.
import { KokoroTTS } from "/tts/kokoro.web.js";
import { STORE, download, fromDevice } from "/tts/keep.js";

const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
const VOICE_URL = /\/voices\/([a-z]{2}_[a-z]+)\.bin$/;

// The narrator voices ship with this app. Everything else is untouched.
const realFetch = self.fetch.bind(self);
self.fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const voice = url.includes("huggingface.co") && url.match(VOICE_URL);
  if (voice) return realFetch(`/tts/voices/${voice[1]}.bin`);
  const model = modelFile(url);
  return model ? getModel(url, model) : realFetch(input, init);
};

// The model itself is kept by keep.js. The small files stay with the library.
const modelFile = (url) => url.match(/Kokoro.*\/(model[a-z0-9_]*\.onnx)$/)?.[1] ?? null;
const realOpen = caches.open.bind(caches);
let onThisDevice = false;
async function getModel(url, file) {
  const cache = await realOpen(STORE).catch(() => null);
  return cache ? download(cache, file, url, { fetch: realFetch, onKept: (ok) => { onThisDevice = ok; } }) : realFetch(url);
}
caches.open = async (name) => {
  const real = await realOpen(name);
  if (name !== "transformers-cache") return real;
  return {
    async match(key) {
      const file = modelFile(String(key?.url ?? key));
      // Copies saved before this file existed are still good.
      const hit = (await real.match(key)) ?? (file ? await fromDevice(await realOpen(STORE), file) : undefined);
      if (hit && file) onThisDevice = true;
      return hit;
    },
    put: async (key, res) => (modelFile(String(key?.url ?? key)) ? undefined : real.put(key, res)),
  };
};

let tts = null;

// Kokoro's own pronunciation step only knows English. For other languages,
// eSpeak NG turns the words into sounds. It is fetched the first time it's needed.
const ESPEAK = { hi: "hi", es: "es", fr: "fr-fr", it: "it", pt: "pt-br" };
let espeak = null;
async function sounds(text, voice) {
  espeak ??= Promise.all([import("/tts/espeak-ng.js"), WebAssembly.compileStreaming(realFetch("/tts/espeak-ng.wasm"))]);
  espeak.catch(() => { espeak = null; });
  const [{ default: create }, wasm] = await espeak;
  const run = await create({
    arguments: ["--phonout", "out", "-q", "--ipa", "--tie=^", "-v", voice, "--", text],
    instantiateWasm: (imports, done) => { WebAssembly.instantiate(wasm, imports).then(done); return {}; },
    print() {}, printErr() {},
  });
  return run.FS.readFile("out", { encoding: "utf8" });
}
// The same clean-up Kokoro's authors apply to eSpeak's output.
const PAIRS = [["a^ɪ", "I"], ["a^ʊ", "W"], ["d^z", "ʣ"], ["d^ʒ", "ʤ"], ["e^ɪ", "A"], ["o^ʊ", "O"], ["ə^ʊ", "Q"], ["s^s", "S"], ["t^s", "ʦ"], ["t^ʃ", "ʧ"], ["ɔ^ɪ", "Y"]];
async function pronounce(text, voice) {
  let out = "";
  // eSpeak drops punctuation, which gives speech its pauses, so it is put back.
  // A point or comma inside a number isn't punctuation.
  for (const part of text.match(/(?:[^,;:.!?…—।॥¿¡()"“”«»]|(?<=\p{Nd})[.,:](?=\p{Nd}))+|[,;:.!?…—।॥¿¡()"“”«»]+/gu) ?? []) {
    if (!/[\p{L}\p{N}]/u.test(part)) {
      const mark = part.replace(/[।॥]/g, ".").replace(/[()"“”«»¿¡]/g, "")[0];
      if (mark && out) out = out.trimEnd() + mark + " ";
      continue;
    }
    let ipa = (await sounds(part.trim(), voice)).replace(/\([a-z-]+\)/g, "").replace(/\s+/g, " ").trim();
    for (const [a, b] of PAIRS) ipa = ipa.replaceAll(a, b);
    out += ipa.replace(/[\^-]/g, "").replace(/g/g, "ɡ").normalize("NFD") + " ";
  }
  return out.trim();
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") {
      const files = new Map();
      tts = await KokoroTTS.from_pretrained(MODEL, {
        // The compact model is unreliable on graphics chips, so they get full precision.
        dtype: data.device === "webgpu" ? "fp32" : "q8",
        device: data.device,
        progress_callback: (p) => {
          if (p.status !== "progress" || !p.total) return;
          files.set(p.file, [p.loaded, p.total]);
          let loaded = 0;
          let total = 0;
          files.forEach(([l, t]) => { loaded += l; total += t; });
          self.postMessage({ type: "progress", loaded, total });
        },
      });
      self.postMessage({ type: "ready", saved: onThisDevice });
    } else if (data.type === "speak") {
      const started = performance.now();
      let audio;
      if (ESPEAK[data.lang]) {
        const { input_ids } = tts.tokenizer(await pronounce(data.text, ESPEAK[data.lang]), { truncation: true });
        audio = await tts.generate_from_ids(input_ids, { voice: data.voice, speed: 1 });
      } else audio = await tts.generate(data.text, { voice: data.voice, speed: 1 });
      const pcm = audio.audio;
      self.postMessage({ type: "audio", id: data.id, pcm, rate: audio.sampling_rate, ms: performance.now() - started }, [pcm.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: "error", id: data.id, loading: data.type === "load", message: String((err && err.message) || err) });
  }
};
