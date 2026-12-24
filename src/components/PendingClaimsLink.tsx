"use client";

import Link from "next/link";
import { BadgeCheck, ChevronRight } from "lucide-react";
import { usePendingClaims } from "@/lib/usePendingClaims";

/** Admin-only link to /admin/claims; renders nothing when there are no pending claims. */
export default function PendingClaimsLink({ variant }: { variant: "card" | "banner" }) {
  const n = usePendingClaims();
  if (n === 0) return null;
  const plural = n === 1 ? "" : "s";
  return variant === "card" ? (
    <Link
      href="/admin/claims"
      className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border-2 border-gold bg-gold-light px-4 font-bold text-navy"
    >
      <span className="flex items-center gap-2">
        <BadgeCheck className="h-5 w-5" aria-hidden />
        Pending owner claims ({n})
      </span>
      <ChevronRight className="h-5 w-5" aria-hidden />
    </Link>
  ) : (
    <Link
      href="/admin/claims"
      className="flex min-h-11 items-center justify-center gap-1 rounded-xl bg-gold-light px-4 text-sm font-bold text-navy"
    >
      {n} owner claim{plural} pending review
      <ChevronRight className="h-4 w-4" aria-hidden />
    </Link>
  );
}
