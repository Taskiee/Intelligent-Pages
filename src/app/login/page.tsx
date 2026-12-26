"use client";

import Stage from "@/components/welcome/Stage";
import { NAME } from "@/lib/brand";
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
    <main className="grid min-h-dvh grid-rows-[auto_1fr] md:h-dvh md:min-h-[600px] md:grid-cols-[minmax(0,1.35fr)_minmax(340px,1fr)] md:grid-rows-1">
      <Stage />
      <div className="flex justify-center px-5 py-7 md:items-center md:overflow-y-auto md:px-10">
      <div className="w-full max-w-sm">
        <h1 className="text-3xl font-bold tracking-tight md:text-5xl">{NAME}</h1>
        <p className="mt-1.5 text-muted md:mt-3">Sign in to add your first book, or pick up where you left off.</p>

        <button onClick={handleGoogleSignIn} className="btn mt-5 min-h-11 w-full md:mt-8">Continue with Google</button>
        <p className="my-3 text-center md:my-4 text-sm text-muted">or get a sign-in link by email</p>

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
      </div>
    </main>
  );
}
