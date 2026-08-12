import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const GEMINI_MODEL = "gemini-flash-latest"; // Google-maintained alias — auto-tracks their current best Flash model

/**
 * Optional per-page extraction path: sends a rasterized image of the page
 * to Gemini's vision input instead of relying on PDF.js's native text
 * layer / Tesseract OCR. Only called when the user has explicitly turned
 * on "Gemini AI extraction" for a book — PDF.js stays the default because
 * it's free and instant; this costs an API call per page.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const { imageBase64 }: { bookId: string; pageNumber: number; imageBase64: string } = await req.json();

  if (!imageBase64) {
    return NextResponse.json({ error: "imageBase64 is required" }, { status: 400 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ configured: false, reason: "missing_key" });
  }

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
          contents: [
            {
              role: "user",
              parts: [
                { inlineData: { mimeType: "image/png", data: imageBase64 } },
                {
                  text:
                    "Transcribe every word of body text visible in this book page image, exactly as " +
                    "printed. Preserve paragraph breaks as blank lines between paragraphs. Do not " +
                    "include page numbers, running headers/footers, or any commentary — output only " +
                    "the transcribed text, nothing else. If the page is blank or has no legible text, " +
                    "output nothing.",
                },
              ],
            },
          ],
          generationConfig: { maxOutputTokens: 4000, temperature: 0 },
        }),
      }
    );

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Gemini API error ${res.status}: ${errBody.slice(0, 500)}`);
    }

    const data = await res.json();
    const text: string =
      data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";

    return NextResponse.json({ configured: true, text: text.trim() });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[/api/extract-page] Gemini request failed:", message);
    return NextResponse.json({ configured: false, reason: "request_failed", message });
  }
}
