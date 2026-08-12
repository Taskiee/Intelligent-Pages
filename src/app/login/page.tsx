"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  // Resolved lazily inside handlers (not at render time) — `window` isn't
  // defined during Next's server-side prerender of this client component.
  function getSiteUrl() {
    return process.env.NEXT_PUBLIC_SITE_URL ?? window.location.origin;
  }

  async function handleGoogleSignIn() {
    const supabase = createClient();
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${getSiteUrl()}/auth/callback` },
    });
  }

  async function handleMagicLink(e: React.FormEvent) {
    e.preventDefault();
    setStatus("sending");
    setErrorMsg("");
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${getSiteUrl()}/auth/callback` },
    });
    if (error) {
      setStatus("error");
      setErrorMsg(error.message);
      return;
    }
    setStatus("sent");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-paper px-4 dark:bg-neutral-950">
      <div className="w-full max-w-sm rounded-lg border border-line bg-white p-8 shadow-sm dark:border-neutral-700 dark:bg-neutral-900">
        <h1 className="font-serif text-2xl text-ink dark:text-neutral-100">AI Book Reader</h1>
        <p className="mt-1 text-sm text-ink/60 dark:text-neutral-400">Sign in to open your library.</p>

        <button
          onClick={handleGoogleSignIn}
          className="focus-ring mt-6 flex w-full items-center justify-center gap-2 rounded-md border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink transition hover:bg-paper dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
        >
          Continue with Google
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-ink/40 dark:text-neutral-500">
          <div className="h-px flex-1 bg-line dark:bg-neutral-700" />
          or
          <div className="h-px flex-1 bg-line dark:bg-neutral-700" />
        </div>

        {status === "sent" ? (
          <p className="rounded-md bg-accent/10 px-4 py-3 text-sm text-accent dark:bg-accent-dark/10 dark:text-accent-dark">
            Check {email} for a sign-in link.
          </p>
        ) : (
          <form onSubmit={handleMagicLink} className="space-y-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="focus-ring w-full rounded-md border border-line bg-white px-3 py-2.5 text-sm text-ink outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
            />
            <button
              type="submit"
              disabled={status === "sending"}
              className="focus-ring w-full rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-white transition hover:bg-accent/90 disabled:opacity-60 dark:bg-accent-dark dark:hover:bg-accent-dark/90"
            >
              {status === "sending" ? "Sending link…" : "Send magic link"}
            </button>
            {status === "error" && <p className="text-sm text-red-600 dark:text-red-400">{errorMsg}</p>}
          </form>
        )}
      </div>
    </main>
  );
}
