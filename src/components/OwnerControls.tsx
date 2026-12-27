"use client";

import { useState } from "react";
import Link from "next/link";
import { BadgeCheck, History, Lock, LockOpen } from "lucide-react";
import { setRestaurantLocked, type Ownership } from "@/lib/menuDb";

/** Owner / admin bar: "Verified Owner" badge and the Lock Menu toggle. Parent renders it only for owners and admins. */
export default function OwnerControls({
  ownership,
  isOwner,
  onLockChange,
}: {
  ownership: Ownership;
  /** True for the verified owner; false for an admin acting on someone else's listing. */
  isOwner: boolean;
  onLockChange: (locked: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle(next: boolean) {
    setBusy(true);
    setError(null);
    try {
      await setRestaurantLocked(ownership.restaurantId, next);
      onLockChange(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't update the lock.");
    }
    setBusy(false);
  }

  return (
    <section aria-label="Owner controls" className="rounded-2xl border-2 border-gold bg-gold-light p-4 text-navy">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-bold uppercase tracking-wide">Owner controls</p>
        {isOwner ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-navy px-2.5 py-0.5 text-xs font-extrabold uppercase tracking-wide text-gold">
            <BadgeCheck className="h-4 w-4" aria-hidden />
            Verified Owner
          </span>
        ) : (
          <span className="rounded-full bg-navy/10 px-2.5 py-0.5 text-xs font-extrabold uppercase tracking-wide">Admin</span>
        )}
      </div>
      <label className="mt-2 flex min-h-11 items-center gap-3 text-base font-bold">
        <input
          type="checkbox"
          checked={ownership.isLocked}
          disabled={busy}
          onChange={(e) => toggle(e.target.checked)}
          className="h-5 w-5 accent-navy"
        />
        {ownership.isLocked ? <Lock className="h-5 w-5" aria-hidden /> : <LockOpen className="h-5 w-5" aria-hidden />}
        Lock menu
      </label>
      <p className="text-sm text-navy/70">
        Locking stops other people from editing or overwriting your official menu items and photos. You and admins can
        always keep editing and swapping photos. To lock just one dish, photo or price, open that dish.
      </p>
      <Link
        href={`/admin/history?restaurant=${ownership.restaurantId}`}
        className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-bold underline"
      >
        <History className="h-4 w-4" aria-hidden />
        Change history &amp; undo
      </Link>
      {error && (
        <p role="alert" className="mt-2 text-sm font-semibold text-red-800">
          {error}
        </p>
      )}
    </section>
  );
}
