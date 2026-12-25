import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

// This file must stay in src/, next to app/. Next.js ignores it anywhere else.
export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Everything except static files: these are public and some are large.
    "/((?!_next/static|_next/image|tts/|fonts/|excalidraw/|sw.js|offline.html|manifest.webmanifest|icon|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|js|mjs|wasm|woff2|ttf|bin|txt)$).*)",
  ],
};
