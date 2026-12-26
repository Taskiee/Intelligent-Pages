"use client";

import { NAME, TAGLINE } from "@/lib/brand";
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
    <main className="grid min-h-dvh grid-rows-[auto_1fr] md:grid-cols-2 md:grid-rows-1">
      {/* The brand's own colours, the same in light and dark. */}
      <div className="flex items-center justify-center bg-[#1ba3bb] py-10 md:py-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon-owld-mark.svg" alt="" width={211} height={248} className="h-32 w-auto md:h-[min(46vh,360px)]" />
      </div>
      <div className="flex justify-center px-5 py-10 md:items-center">
      <div className="w-full max-w-sm">
        <h1 className="text-5xl font-bold tracking-tight">{NAME}</h1>
        <p className="mt-3 text-muted">{TAGLINE}</p>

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
      </div>
    </main>
  );
}
