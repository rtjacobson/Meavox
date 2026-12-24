"use client";

import Link from "next/link";
import { LogIn, UserRound } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { usePendingClaims } from "@/lib/usePendingClaims";

/** Sign In / Profile button for the top bar. */
export default function AuthNav() {
  const { user, loading, displayName } = useAuth();
  const pending = usePendingClaims();
  if (loading) return <span className="ml-auto h-11 w-24" aria-hidden />;
  return user ? (
    <Link
      href="/profile"
      aria-label={
        (displayName ? `Profile: ${displayName}` : "Profile") + (pending > 0 ? `, ${pending} pending owner claims` : "")
      }
      className="relative ml-auto flex min-h-11 min-w-0 max-w-[11rem] items-center gap-2 rounded-full bg-gold px-4 font-bold text-navy"
    >
      <UserRound className="h-5 w-5 shrink-0" aria-hidden />
      <span className="truncate">{displayName || "Profile"}</span>
      {pending > 0 && (
        <span
          aria-hidden
          className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-xs font-extrabold text-white"
        >
          {pending}
        </span>
      )}
    </Link>
  ) : (
    <Link
      href="/login"
      className="ml-auto flex min-h-11 items-center gap-2 rounded-full border-2 border-gold px-4 font-bold text-gold"
    >
      <LogIn className="h-5 w-5" aria-hidden />
      Sign in
    </Link>
  );
}
