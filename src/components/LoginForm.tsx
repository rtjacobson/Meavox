"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, Mail } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

type Mode = "signin" | "signup";

const field =
  "mt-1 min-h-14 w-full rounded-xl border-2 border-navy/20 bg-white px-4 text-lg font-normal text-navy placeholder:text-navy/40 focus:border-navy";

/** Only allow same-site relative paths as the post-login destination. */
const safeNext = (n: string | null) => (n && n.startsWith("/") && !n.startsWith("//") ? n : "/");

export default function LoginForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const { user } = useAuth();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (user) router.replace(next);
  }, [user, next, router]);

  if (!supabase) {
    return (
      <p role="alert" className="rounded-xl bg-red-50 p-4 font-semibold text-red-950">
        Supabase isn&apos;t connected. Add your keys to .env.local and restart the dev server.
      </p>
    );
  }
  const db = supabase;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim()) return setError("Enter your email address.");
    if (password.length < 6) return setError("Your password needs at least 6 characters.");
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error } = await db.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        router.replace(next);
      } else {
        const { data, error } = await db.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { display_name: name.trim() || undefined },
            emailRedirectTo: `${location.origin}${next}`,
          },
        });
        if (error) throw error;
        if (data.session) router.replace(next);
        else setNotice("Almost there! Check your email and tap the confirmation link, then come back and sign in.");
      }
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  async function magicLink() {
    setError(null);
    setNotice(null);
    if (!email.trim()) return setError("Enter your email address first, then tap the link button.");
    setBusy(true);
    const { error } = await db.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${location.origin}${next}` },
    });
    setBusy(false);
    if (error) setError(friendly(error));
    else setNotice("Sent! Open the email on this device and tap the link to sign in.");
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-extrabold text-navy">
          {mode === "signin" ? "Welcome back" : "Create your account"}
        </h1>
        <p className="mt-1 text-navy/70">
          An account lets you add menus, fix items, share real photos, and earn points. You never need one just
          to look at a menu.
        </p>
      </div>

      <div role="group" aria-label="Sign in or create account" className="grid grid-cols-2 gap-1 rounded-2xl bg-navy/10 p-1">
        {(
          [
            ["signin", "Sign in"],
            ["signup", "Create account"],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => {
              setMode(m);
              setError(null);
              setNotice(null);
            }}
            className={`min-h-12 rounded-xl px-2 text-base font-bold ${mode === m ? "bg-navy text-gold shadow" : "text-navy"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="flex flex-col gap-4">
        {mode === "signup" && (
          <label className="text-sm font-bold text-navy">
            Display name (shown on the leaderboard)
            <input
              className={field}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="nickname"
              placeholder="e.g. Maria R."
            />
          </label>
        )}
        <label className="text-sm font-bold text-navy">
          Email
          <input
            className={field}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="text-sm font-bold text-navy">
          Password
          <input
            className={field}
            type="password"
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>

        {error && (
          <p role="alert" className="flex gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="flex gap-2 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-900">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            {notice}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="flex min-h-16 items-center justify-center gap-2 rounded-2xl bg-navy px-5 text-xl font-extrabold text-gold shadow-lg disabled:opacity-60"
        >
          {busy && <Loader2 className="h-6 w-6 animate-spin" aria-hidden />}
          {mode === "signin" ? "Sign in" : "Create account"}
        </button>
      </form>

      <div className="flex items-center gap-3 text-sm font-semibold text-navy/50">
        <span className="h-px flex-1 bg-navy/15" />
        or
        <span className="h-px flex-1 bg-navy/15" />
      </div>

      <button
        type="button"
        onClick={magicLink}
        disabled={busy}
        className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-navy px-5 text-lg font-bold text-navy disabled:opacity-60"
      >
        <Mail className="h-5 w-5" aria-hidden />
        Email me a sign-in link
      </button>
    </div>
  );
}

function friendly(err: unknown): string {
  const m = err instanceof Error ? err.message : "";
  if (/invalid login credentials/i.test(m)) return "That email and password don't match. Try again, or use the email link.";
  if (/already registered/i.test(m)) return "That email already has an account. Switch to Sign in.";
  if (/email not confirmed/i.test(m)) return "Please confirm your email first (check your inbox), then sign in.";
  if (/rate limit|too many/i.test(m)) return "Too many attempts. Please wait a minute and try again.";
  return m || "Something went wrong. Please try again.";
}
