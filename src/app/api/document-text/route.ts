import { NextResponse } from "next/server";
import WordExtractor from "word-extractor";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Text of a legacy .doc file. Browsers can't read that format, so the server does. */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Sign in again." }, { status: 401 });
  const { path } = await req.json().catch(() => ({}));
  if (typeof path !== "string" || !path.startsWith(`${user.id}/`) || path.includes("..")) return NextResponse.json({ error: "File not found" }, { status: 404 });
  const { data, error } = await supabase.storage.from("books").download(path);
  if (error || !data) return NextResponse.json({ error: "File not found" }, { status: 404 });
  try {
    const doc = await new WordExtractor().extract(Buffer.from(await data.arrayBuffer()));
    return NextResponse.json({ text: [doc.getBody(), doc.getFootnotes()].filter(Boolean).join("\n") });
  } catch (err) {
    console.error("[document-text]", err);
    return NextResponse.json({ error: "This .doc file couldn't be read. Open it in Word, save it as .docx, then upload that." }, { status: 422 });
  }
}
