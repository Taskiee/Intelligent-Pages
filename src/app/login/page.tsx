"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  // Sign-in has to finish on the address it started from, so this is never a
  // fixed setting: previews and the live site would send people to each other.
  const returnTo = () => `${window.location.origin}/auth/callback`;

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("error")) return;
    setStatus("error");
    setErrorMsg("That sign-in didn't finish. Links work once, and only in the browser that asked for them. Request a new one.");
  }, []);

  async function handleGoogleSignIn() {
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: returnTo() },
    });
    if (error) {
      setStatus("error");
      setErrorMsg(error.message);
    }
  }

  async function handleMagicLink(e: React.FormEvent) {
    e.preventDefault();
    setStatus("sending");
    setErrorMsg("");
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: returnTo() },
    });
    if (error) {
      setStatus("error");
      setErrorMsg(error.message);
      return;
    }
    setStatus("sent");
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <h1 className="font-serif text-3xl font-semibold">Voice Book Reader</h1>
        <p className="mt-2 text-muted">Listen to your books, follow along on the original page, and study as you go.</p>

        <button onClick={handleGoogleSignIn} className="btn mt-8 min-h-11 w-full">Continue with Google</button>
        <p className="my-4 text-center text-sm text-muted">or get a sign-in link by email</p>

        {status === "sent" ? (
          <p role="status" className="note">Check {email} for a sign-in link.</p>
        ) : (
          <form onSubmit={handleMagicLink} className="space-y-3">
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" aria-label="Email address" className="field min-h-11 w-full" />
            <button type="submit" disabled={status === "sending"} className="btn btn-primary min-h-11 w-full">
              {status === "sending" ? "Sending link" : "Email me a link"}
            </button>
            {status === "error" && <p role="alert" className="text-sm text-danger">{errorMsg}</p>}
          </form>
        )}
      </div>
    </main>
  );
}
