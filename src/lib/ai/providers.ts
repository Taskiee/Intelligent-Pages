import "server-only";

/**
 * Text AI with automatic fallback. Each provider is used only if its key is
 * set. When one hits its free limit or fails, the next one answers, so running
 * out of one free allowance doesn't stop quizzes.
 */
export type ProviderName = "gemini" | "groq" | "xai";
export type ChatTurn = { role: "user" | "assistant"; content: string };
export type AiRequest = {
  system: string;
  turns: ChatTurn[];
  json?: boolean;
  maxTokens?: number;
  /** Base64 JPEG. */
  image?: string;
  /** Address of a public YouTube video. Only Gemini can watch one. */
  video?: string;
  /** Only this part of it, in seconds. */
  clip?: { from: number; to: number };
  /** Asked first, to spare another one's free allowance. */
  first?: ProviderName;
  /** Nobody else may answer. */
  only?: ProviderName;
  /** For work in bulk: starts with the light model, which has a far larger free allowance. */
  light?: boolean;
};
type Attempt = { provider: ProviderName; model: string };

export class AiError extends Error {
  constructor(message: string, readonly code: "not_configured" | "limit" | "failed" | "blocked") {
    super(message);
  }
}

const LABEL: Record<ProviderName, string> = { gemini: "Gemini", groq: "Groq", xai: "Grok" };
const KEY: Record<ProviderName, string | undefined> = {
  gemini: process.env.GEMINI_API_KEY,
  groq: process.env.GROQ_API_KEY,
  xai: process.env.XAI_API_KEY,
};
// Each model has its own free allowance, so a second model is a second chance.
const MODELS: Record<ProviderName, string[]> = {
  gemini: list(process.env.GEMINI_MODEL, ["gemini-flash-latest", "gemini-flash-lite-latest"]),
  groq: list(process.env.GROQ_MODEL, ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]),
  xai: list(process.env.XAI_MODEL, ["grok-4.3"]),
};

// Groq's free allowance for pictures is small, so it only steps in when Gemini doesn't answer.
const PICTURE_MODELS: Record<ProviderName, string[]> = { gemini: MODELS.gemini, groq: list(process.env.GROQ_VISION_MODEL, ["qwen/qwen3.8-27b"]), xai: [] };

function list(value: string | undefined, fallback: string[]) {
  const items = value?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
  return items.length ? items : fallback;
}

export const providerLabel = (p: ProviderName) => LABEL[p];

/** Models that said they're out of allowance or overloaded, and until when to leave them alone. */
const resting = new Map<string, { until: number; quota: boolean }>();
/** How long to leave a model alone after an error, in ms. */
export function restFor(message: string): number {
  if (/^HTTP 503/.test(message)) return 10_000;
  if (!/^HTTP 429/.test(message)) return 0;
  if (/per ?day/i.test(message)) return 3_600_000;
  const wait = /"retryDelay":\s*"([\d.]+)s"|(?:try again|retry) in ([\d.]+)s/i.exec(message);
  return Math.min(120_000, Math.max(5_000, Number(wait?.[1] ?? wait?.[2] ?? 30) * 1000));
}

function attempts(req: AiRequest): Attempt[] {
  const only = req.video ? "gemini" : req.only;
  const usual = list(process.env.AI_PROVIDER_ORDER, ["gemini", "groq", "xai"]) as ProviderName[];
  const order = req.first ? [req.first, ...usual.filter((p) => p !== req.first)] : usual;
  const lightFirst = (models: string[]) => (req.light ? [...models].sort((a, b) => Number(/lite/.test(b)) - Number(/lite/.test(a))) : models);
  return order
    .filter((p) => p in LABEL && KEY[p] && (!only || p === only))
    .flatMap((provider) => lightFirst((req.image ? PICTURE_MODELS : MODELS)[provider]).map((model) => ({ provider, model })));
}

/** `check` can reject a badly formed answer, which moves on to the next model. */
export async function generate<T = string>(req: AiRequest, check?: (text: string) => T): Promise<{ value: T; provider: ProviderName }> {
  const all = attempts(req);
  if (!all.length)
    throw new AiError(
      req.video ? "Gemini isn't set up. Add GEMINI_API_KEY to get quizzes on videos." : req.image ? "Gemini isn't set up. Add GEMINI_API_KEY to use Gemini AI extraction." : "No AI service is set up. Add GEMINI_API_KEY or GROQ_API_KEY (both have free tiers).",
      "not_configured"
    );
  const queue = all.filter((a) => (resting.get(a.model)?.until ?? 0) <= Date.now());
  /** Someone is out of allowance, rather than just overloaded. */
  let quota = all.some((a) => !queue.includes(a) && resting.get(a.model)!.quota);
  const deadline = Date.now() + (req.video ? 165_000 : req.image ? 100_000 : 52_000);
  let limited = 0;
  let tried = 0;
  let refused = 0;
  const run = async (attempt: Attempt, signal: AbortSignal): Promise<{ value: T; provider: ProviderName }> => {
    tried++;
    try {
      const remaining = deadline - Date.now();
      const text = attempt.provider === "gemini" ? await callGemini(attempt.model, req, remaining, signal) : await callOpenAiStyle(attempt, req, remaining, signal);
      if (!text.trim() && !req.image) throw new Error("empty answer");
      return { value: check ? check(text) : (text as T), provider: attempt.provider };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const rest = restFor(message);
      if (rest) {
        limited++;
        const out = /^HTTP 429/.test(message);
        quota ||= out;
        resting.set(attempt.model, { until: Date.now() + rest, quota: out });
      }
      // Gemini stops when a page matches a published book. Asking again gives the same answer.
      if (/stopped early: (RECITATION|SAFETY|PROHIBITED_CONTENT|BLOCKLIST)/.test(message)) refused++;
      if (!signal.aborted) console.error(`[ai] ${attempt.provider}/${attempt.model}: ${message.slice(0, 400)}`);
      throw err;
    }
  };
  const answer = await firstAnswer(queue, run, () => deadline - Date.now() > 3000, req.video ? VIDEO_SLOW_MS : req.image ? PICTURE_SLOW_MS : SLOW_MS);
  if (answer) return answer;
  if (refused && !limited && queue.length === all.length) throw new AiError("Gemini won't copy this page, because it matches a published book.", "blocked");
  if (limited === tried && quota) throw new AiError("The free AI limit has been reached for now. Wait a minute and try again.", "limit");
  throw new AiError("The AI service didn't give a usable answer. Try again.", "failed");
}

/** A model this slow gets company: the next one starts too, and the first good answer wins. */
const SLOW_MS = 12_000;
/** A full page takes a while to write out, and every extra model asked uses up free requests. */
const PICTURE_SLOW_MS = 30_000;
/** Videos are slow by nature, and each try uses up free minutes of video. */
const VIDEO_SLOW_MS = 100_000;

/** Tries each in order, moving on at once after a failure, or alongside one that is slow. Null when all fail. */
export function firstAnswer<A, R>(queue: A[], run: (a: A, signal: AbortSignal) => Promise<R>, canStart: () => boolean, slowMs = SLOW_MS): Promise<R | null> {
  return new Promise((resolve) => {
    const others = new AbortController();
    let next = 0;
    let live = 0;
    let over = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (r: R | null) => {
      over = true;
      clearTimeout(timer);
      resolve(r);
      others.abort();
    };
    const start = () => {
      clearTimeout(timer);
      if (over) return;
      if (next >= queue.length || !canStart()) return void (live || finish(null));
      live++;
      run(queue[next++], others.signal).then(
        (r) => over || finish(r),
        () => {
          live--;
          if (!over) start();
        }
      );
      timer = setTimeout(start, slowMs);
    };
    start();
  });
}

async function post(url: string, headers: Record<string, string>, body: unknown, timeout: number, signal: AbortSignal) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.any([AbortSignal.timeout(Math.max(1, timeout)), signal]),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${await res.text()}`);
  return res.json();
}

async function callGemini(model: string, req: AiRequest, timeout: number, signal: AbortSignal): Promise<string> {
  // A small picture every five seconds, plus the sound, keeps an hour of video inside the free limits.
  const contents = (plain: boolean) => req.turns.map((t, i) => ({
    role: t.role === "assistant" ? "model" : "user",
    parts: [
      ...(req.image && i === req.turns.length - 1 ? [{ inlineData: { mimeType: "image/jpeg", data: req.image } }] : []),
      ...(req.video && i === req.turns.length - 1 ? [{ fileData: { fileUri: req.video }, ...(plain && !req.clip ? {} : { videoMetadata: { ...(plain ? {} : { fps: 0.2 }), ...(req.clip ? { startOffset: `${Math.floor(req.clip.from)}s`, endOffset: `${Math.ceil(req.clip.to)}s` } : {}) } }) }] : []),
      { text: t.content },
    ],
  }));
  const body = (thinking: boolean, plain = false) => ({
    systemInstruction: { parts: [{ text: req.system }] },
    contents: contents(plain),
    generationConfig: {
      // Thinking counts against this number, so it is generous.
      maxOutputTokens: (req.maxTokens ?? 2000) + 4000,
      ...(req.json ? { responseMimeType: "application/json" } : {}),
      ...(req.video && !plain ? { mediaResolution: "MEDIA_RESOLUTION_LOW" } : {}),
      ...(thinking ? { thinkingConfig: { thinkingLevel: "low" } } : {}),
    },
  });
  const base = process.env.GEMINI_BASE_URL ?? "https://generativelanguage.googleapis.com";
  const url = `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const headers = { "x-goog-api-key": KEY.gemini! };
  const data = await post(url, headers, body(true), timeout, signal).catch((err: Error) => {
    if (/^HTTP 400/.test(err.message) && req.video && /fps|metadata|resolution/i.test(err.message)) return post(url, headers, body(true, true), timeout, signal);
    if (/^HTTP 400/.test(err.message) && /thinking/i.test(err.message)) return post(url, headers, body(false), timeout, signal);
    throw err;
  });
  const candidate = data.candidates?.[0];
  if (candidate?.finishReason && !["STOP", "FINISH_REASON_UNSPECIFIED"].includes(candidate.finishReason)) throw new Error(`stopped early: ${candidate.finishReason}`);
  if (!candidate) throw new Error(`no answer: ${JSON.stringify(data.promptFeedback ?? {})}`);
  return (candidate.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? "").join("");
}

/** Groq and xAI both accept the OpenAI chat format. */
async function callOpenAiStyle({ provider, model }: Attempt, req: AiRequest, timeout: number, signal: AbortSignal): Promise<string> {
  const base = provider === "groq" ? process.env.GROQ_BASE_URL ?? "https://api.groq.com/openai" : process.env.XAI_BASE_URL ?? "https://api.x.ai";
  // Groq refuses to answer in JSON unless the word is in the request.
  const system = req.json && !/json/i.test(req.system + req.turns.map((t) => t.content).join(" ")) ? `${req.system}\n\nAnswer with one JSON object.` : req.system;
  const data = await post(`${base}/v1/chat/completions`, { Authorization: `Bearer ${KEY[provider]}` }, {
    model,
    messages: [
      { role: "system", content: system },
      ...req.turns.map((t, i) => (req.image && i === req.turns.length - 1 ? { role: t.role, content: [{ type: "text", text: t.content }, { type: "image_url", image_url: { url: `data:image/jpeg;base64,${req.image}` } }] } : t)),
    ],
    // Groq's free tier counts the reserved output against 8,000 tokens a minute.
    max_completion_tokens: Math.min(req.maxTokens ?? 2000, 3500),
    ...(req.json ? { response_format: { type: "json_object" } } : {}),
    ...(/^qwen/.test(model) ? { reasoning_effort: "none", reasoning_format: "hidden" } : {}),
    ...(/gpt-oss/.test(model) ? { reasoning_effort: "low" } : {}),
  }, timeout, signal);
  const choice = data.choices?.[0];
  if (choice?.finish_reason === "length") throw new Error("stopped early: length");
  return choice?.message?.content ?? "";
}

export function parseJson(text: string): unknown {
  const t = text.replace(/^\s*```(?:json)?/i, "").replace(/```\s*$/, "").trim();
  const start = t.search(/[[{]/);
  if (start < 0) throw new Error("not JSON");
  return JSON.parse(t.slice(start, Math.max(t.lastIndexOf("}"), t.lastIndexOf("]")) + 1));
}
