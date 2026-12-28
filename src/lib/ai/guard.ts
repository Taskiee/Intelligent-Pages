import "server-only";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { AiError } from "./providers";

/** Signed in, owns the book, and has allowance left today. Pass null for work that isn't about a book. */
export async function guardAi(kind: "chat" | "quiz" | "extract", bookId: unknown) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const fail = (message: string, status: number, code: string) => ({ response: NextResponse.json({ error: message, code }, { status }) });
  if (!user) return fail("Your session has ended. Sign in again.", 401, "signed_out");
  if (bookId !== null) {
    if (typeof bookId !== "string") return fail("bookId is required", 400, "bad_request");
    const { data: book } = await supabase.from("books").select("id").eq("id", bookId).maybeSingle();
    if (!book) return fail("That book wasn't found.", 404, "not_found");
  }
  const { data: allowed, error } = await supabase.rpc("use_ai_credit", { p_kind: kind });
  if (error) {
    console.error("[ai] use_ai_credit failed. Has migration 0003 been run?", error.message);
    return fail("The database needs updating: run supabase/migrations/0003_voice_book_reader.sql.", 503, "migration");
  }
  if (!allowed) return fail("You've used today's AI allowance. It resets at midnight UTC.", 429, "daily_limit");
  return { supabase, user };
}

export function aiFailure(err: unknown) {
  if (err instanceof AiError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.code === "limit" ? 429 : err.code === "not_configured" ? 501 : err.code === "blocked" ? 422 : 502 });
  console.error("[ai]", err);
  return NextResponse.json({ error: "Something went wrong. Try again.", code: "failed" }, { status: 500 });
}
