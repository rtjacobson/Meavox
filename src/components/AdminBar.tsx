"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { deleteRestaurant } from "@/lib/menuDb";

/** Admin-only tools for a saved restaurant. Renders nothing for everyone else. */
export default function AdminBar({ restaurantId, name }: { restaurantId: string; name: string }) {
  const { isAdmin } = useAuth();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!isAdmin) return null;

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await deleteRestaurant(restaurantId);
      router.push("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete that restaurant.");
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 rounded-2xl border-2 border-dashed border-red-300 p-4">
      <p className="text-sm font-bold uppercase tracking-wide text-red-900">Admin</p>
      {confirming ? (
        <div role="alertdialog" aria-label="Confirm delete restaurant" className="mt-2">
          <p className="text-base font-bold text-navy">
            Delete &ldquo;{name}&rdquo; and its whole menu? This can&apos;t be undone.
          </p>
          <div className="mt-3 flex gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(false)}
              className="min-h-12 flex-1 rounded-xl border-2 border-navy/30 font-bold text-navy"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={remove}
              className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-red-700 font-extrabold text-white disabled:opacity-70"
            >
              {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
              Delete
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="mt-2 flex min-h-12 items-center gap-2 rounded-xl border-2 border-red-700 px-4 font-bold text-red-800"
        >
          <Trash2 className="h-5 w-5" aria-hidden />
          Delete restaurant
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-900">{error}</p>}
    </div>
  );
}
