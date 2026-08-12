import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const GEMINI_MODEL = "gemini-flash-latest"; // Google-maintained alias — auto-tracks their current best Flash model

type QuizSource = { pageNumber: number; text: string };

/**
 * Generates from the pages actually opened this session + notes only —
 * never the whole book. Returns { configured: false } (no questions) when
 * no LLM key is set, so the client falls back to the honest text-based
 * generator instead of receiving a fabricated "reasoning" quiz.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const { sources, notesText }: { bookId: string; sources: QuizSource[]; notesText: string } = await req.json();

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ configured: false, reason: "missing_key" });
  }

  const combinedText = sources.map((s) => `Page ${s.pageNumber}:\n${s.text}`).join("\n\n").slice(0, 12000);

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text:
                  "Generate a medium/hard-difficulty reasoning quiz (not simple recall) from the " +
                  "given material. Respond ONLY with a JSON array, no prose, no markdown fences. " +
                  'Each item: {"prompt": string, "options": string[4], "correctIndex": number, "explanation": string}.',
              },
            ],
          },
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `Material (pages read this session + notes):\n\n${combinedText}\n\nNotes:\n${notesText || "(none)"}\n\nGenerate 5 questions.`,
                },
              ],
            },
          ],
          generationConfig: { maxOutputTokens: 2000, responseMimeType: "application/json" },
        }),
      }
    );

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Gemini API error ${res.status}: ${errBody.slice(0, 500)}`);
    }

    const data = await res.json();
    const raw: string =
      data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";

    if (!raw) {
      // Most common cause: the response was blocked by safety filters or
      // hit the token limit before any text part was produced.
      const finishReason = data.candidates?.[0]?.finishReason ?? "unknown";
      throw new Error(`Gemini returned no text (finishReason: ${finishReason})`);
    }

    const cleaned = raw.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(cleaned) as Array<{
      prompt: string;
      options: string[];
      correctIndex: number;
      explanation: string;
    }>;

    const questions = parsed.map((q, i) => ({
      id: `llm-${i}`,
      prompt: q.prompt,
      options: q.options,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      kind: "reasoning" as const,
    }));

    return NextResponse.json({ configured: true, questions });
  } catch (err) {
    // A key IS configured — this is a real failure, not an absence of
    // configuration. Log it server-side (visible in Vercel function logs)
    // and tell the client what actually happened instead of silently
    // relabeling it as "not configured", which was misleading whoever set
    // GEMINI_API_KEY into thinking their key wasn't being read at all.
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[/api/quiz] Gemini request failed:", message);
    return NextResponse.json({ configured: false, reason: "request_failed", message });
  }
}
