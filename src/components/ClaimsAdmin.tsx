"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Loader2, X } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { loadPendingClaims, reviewClaim, type ClaimRow } from "@/lib/claims";

/** Admin-only list of pending owner claims. RLS also blocks everyone else from reading or updating them. */
export default function ClaimsAdmin() {
  const { isAdmin, loading } = useAuth();
  const [claims, setClaims] = useState<ClaimRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    loadPendingClaims()
      .then(setClaims)
      .catch((e: Error) => setError(e.message));
  }, [isAdmin]);

  async function review(c: ClaimRow, approve: boolean) {
    setBusyId(c.id);
    setError(null);
    try {
      await reviewClaim(c, approve);
      setClaims((p) => p.filter((x) => x.id !== c.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't review that claim.");
    }
    setBusyId(null);
  }

  if (loading) return <p className="py-20 text-center text-lg font-semibold text-navy/70">Loading…</p>;
  if (!isAdmin) return <p className="py-20 text-center text-lg font-semibold text-navy/70">Admins only.</p>;

  return (
    <div className="flex flex-col gap-4 text-navy">
      <h1 className="text-2xl font-extrabold">Owner claims ({claims.length})</h1>
      {error && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {error}
        </p>
      )}
      {claims.length === 0 && !error && <p className="text-navy/70">No pending claims.</p>}
      {claims.map((c) => (
        <div key={c.id} className="rounded-2xl border-2 border-navy/10 p-3">
          <Link href={`/r/${c.restaurant_id}`} className="font-bold underline">
            {c.restaurant_name ?? "Restaurant"}
          </Link>
          <p className="break-all text-sm">{c.business_email}</p>
          {c.role_or_note && <p className="mt-1 break-words text-sm text-navy/80">{c.role_or_note}</p>}
          <p className="mt-1 text-xs text-navy/50">{new Date(c.created_at).toLocaleString()}</p>
          <div className="mt-3 flex gap-3">
            <button
              type="button"
              disabled={busyId === c.id}
              onClick={() => review(c, false)}
              className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-red-700 font-bold text-red-800 disabled:opacity-60"
            >
              <X className="h-5 w-5" aria-hidden />
              Reject
            </button>
            <button
              type="button"
              disabled={busyId === c.id}
              onClick={() => review(c, true)}
              className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-navy font-extrabold text-gold disabled:opacity-60"
            >
              {busyId === c.id ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Check className="h-5 w-5" aria-hidden />}
              Approve
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
