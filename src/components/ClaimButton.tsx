"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, Check, Loader2 } from "lucide-react";
import Modal from "./Modal";
import SignInPrompt from "./SignInPrompt";
import { useAuth } from "@/lib/auth";
import { loadMyClaim, submitClaim, type ClaimStatus } from "@/lib/claims";

/** Subtle "Own this restaurant? Claim it" link. Render only for unclaimed restaurants. */
export default function ClaimButton({ restaurantId, className = "" }: { restaurantId: string; className?: string }) {
  const { user, loading } = useAuth();
  const uid = user?.id;
  const [status, setStatus] = useState<ClaimStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    loadMyClaim(restaurantId, uid).then((c) => !cancelled && setStatus(c?.status ?? null));
    return () => {
      cancelled = true;
    };
  }, [restaurantId, uid]);

  const pending = !!uid && status === "pending";

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      await submitClaim({ restaurantId, userId: user.id, businessEmail: email, roleOrNote: note });
      setStatus("pending");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't submit that claim.");
    } finally {
      setBusy(false);
    }
  }

  if (pending && !open) {
    return (
      <p role="status" className={`inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-navy/70 ${className}`}>
        <BadgeCheck className="h-4 w-4" aria-hidden />
        Claim pending review
      </p>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => !loading && setOpen(true)}
        className={`inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-navy/70 underline underline-offset-2 ${className}`}
      >
        <BadgeCheck className="h-4 w-4" aria-hidden />
        Own this restaurant? Claim it
      </button>
      {open && (
        <Modal title="Claim this restaurant" onClose={() => setOpen(false)}>
          {!user ? (
            <div className="mt-4">
              <SignInPrompt message="Sign in to claim this restaurant." />
            </div>
          ) : pending ? (
            <div className="mt-4">
              <p role="status" className="flex items-center gap-2 rounded-xl bg-green-50 p-3 text-base font-bold text-green-900">
                <Check className="h-5 w-5" aria-hidden />
                Claim submitted — pending review
              </p>
              <p className="mt-2 text-sm text-navy/70">
                We&apos;ll check your details. Once approved you can update official photos and menu items, and lock the menu.
              </p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="mt-4 min-h-12 w-full rounded-xl bg-navy font-extrabold text-gold"
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={send} className="mt-4 flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-sm font-bold text-navy">
                Business / contact email
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={200}
                  autoComplete="email"
                  className="w-full rounded-xl border-2 border-navy/20 px-3 py-3 text-base font-normal text-navy"
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-bold text-navy">
                Note / role
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={500}
                  placeholder="Owner, Manager…"
                  className="w-full rounded-xl border-2 border-navy/20 px-3 py-3 text-base font-normal text-navy"
                />
              </label>
              {error && (
                <p role="alert" className="text-sm font-semibold text-red-800">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={busy || !email.trim()}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-navy font-extrabold text-gold disabled:opacity-50"
              >
                {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
                Submit claim
              </button>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
