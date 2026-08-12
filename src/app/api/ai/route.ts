import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const GEMINI_MODEL = "gemini-flash-latest"; // Google-maintained alias — auto-tracks their current best Flash model

/**
 * Sends only the current page's text + a short recent-history window to
 * the LLM — never the whole book. Returns an honest "not configured"
 * message when no API key is set, rather than a fabricated answer.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const { bookId, pageNumber, pageText, message, recentHistory } = await req.json();

  if (!bookId || !message) {
    return NextResponse.json({ error: "bookId and message are required" }, { status: 400 });
  }

  await supabase.from("ai_messages").insert({
    book_id: bookId,
    user_id: user.id,
    role: "user",
    content: message,
    page_number: pageNumber ?? null,
  });

  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    const reply =
      "The AI assistant isn't configured yet. Add a GEMINI_API_KEY in your environment " +
      "variables (see .env.example — get one from Google AI Studio) to get real answers " +
      "grounded in the current page. Until then, this panel won't fabricate a response.";
    await supabase.from("ai_messages").insert({
      book_id: bookId,
      user_id: user.id,
      role: "assistant",
      content: reply,
      page_number: pageNumber ?? null,
    });
    return NextResponse.json({ configured: false, reply });
  }

  try {
    const history: { role: "user" | "assistant"; content: string }[] = Array.isArray(recentHistory)
      ? recentHistory.slice(-6)
      : [];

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
                  "You are a reading assistant. Answer using only the provided page text and " +
                  "conversation history. If the answer isn't in the page text, say so plainly " +
                  "instead of guessing.",
              },
            ],
          },
          contents: [
            ...history.map((m) => ({
              role: m.role === "assistant" ? "model" : "user",
              parts: [{ text: m.content }],
            })),
            {
              role: "user",
              parts: [
                {
                  text: `Current page ${pageNumber ?? "?"} text:\n\n${pageText ?? "(no text extracted)"}\n\nQuestion: ${message}`,
                },
              ],
            },
          ],
          generationConfig: { maxOutputTokens: 800 },
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini API error: ${res.status} ${errText}`);
    }

    const data = await res.json();
    const reply: string =
      data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ??
      "(no response)";

    await supabase.from("ai_messages").insert({
      book_id: bookId,
      user_id: user.id,
      role: "assistant",
      content: reply,
      page_number: pageNumber ?? null,
    });

    return NextResponse.json({ configured: true, reply });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI request failed" },
      { status: 502 }
    );
  }
}
