"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, MapPinPlus, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { createLinkedLocation, deleteRestaurant, setRestaurantTest } from "@/lib/menuDb";

/** Admin-only tools for a saved restaurant. Renders nothing for everyone else. */
export default function AdminBar({
  restaurantId,
  name,
  rootId,
  rootName,
  linkedCount = 0,
  isTest = false,
  onTestChange,
}: {
  restaurantId: string;
  name: string;
  /** The restaurant whose menu is shared (this one, unless it's a linked location). */
  rootId: string;
  rootName: string;
  /** Other locations sharing this restaurant's menu. */
  linkedCount?: number;
  /** Hidden from non-admins when true. */
  isTest?: boolean;
  onTestChange?: (isTest: boolean) => void;
}) {
  const { isAdmin } = useAuth();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [branch, setBranch] = useState("");
  const [street, setStreet] = useState("");
  if (!isAdmin) return null;

  async function toggleTest(next: boolean) {
    setBusy(true);
    setError(null);
    try {
      await setRestaurantTest(restaurantId, next);
      onTestChange?.(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't update the test flag.");
    }
    setBusy(false);
  }

  async function addLocation(e: React.FormEvent) {
    e.preventDefault();
    if (!branch.trim() || !street.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const id = await createLinkedLocation({ rootId, name: branch, address: street });
      router.push(`/r/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add that location.");
      setBusy(false);
    }
  }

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
      <Link href="/admin/reports" className="mt-1 inline-flex min-h-11 items-center text-sm font-bold text-navy underline">
        View reports &amp; feedback
      </Link>
      <Link href="/admin/claims" className="mt-1 flex min-h-11 items-center text-sm font-bold text-navy underline">
        Review owner claims
      </Link>
      <Link href="/admin/history" className="mt-1 flex min-h-11 items-center text-sm font-bold text-navy underline">
        Change history &amp; undo
      </Link>
      <label className="mt-1 flex min-h-11 items-center gap-3 text-sm font-bold text-navy">
        <input
          type="checkbox"
          checked={isTest}
          disabled={busy}
          onChange={(e) => toggleTest(e.target.checked)}
          className="h-5 w-5 accent-navy"
        />
        Test restaurant (hidden from everyone but admins)
      </label>
      {confirming ? (
        <div role="alertdialog" aria-label="Confirm delete restaurant" className="mt-2">
          <p className="text-base font-bold text-navy">
            Delete &ldquo;{name}&rdquo; and its whole menu? This can&apos;t be undone.
          </p>
          {linkedCount > 0 && (
            <p className="mt-1 text-sm font-semibold text-red-900">
              {linkedCount} linked location{linkedCount === 1 ? "" : "s"} share this menu and will lose it.
            </p>
          )}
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
        <div className="mt-2 flex flex-col gap-3">
          {adding ? (
            <form onSubmit={addLocation} className="flex flex-col gap-3 rounded-xl bg-navy/5 p-3">
              <p className="text-sm text-navy/70">
                Shares the menu &amp; photos of <b>{rootName}</b>. It gets its own sensory ratings.
              </p>
              <label className="flex flex-col gap-1 text-sm font-bold text-navy">
                Name / branch label
                <input
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder={`${rootName} – Downtown`}
                  className="w-full rounded-xl border-2 border-navy/20 bg-white px-3 py-3 text-lg font-normal text-navy"
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-bold text-navy">
                Street address
                <input
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                  placeholder="Street, city"
                  className="w-full rounded-xl border-2 border-navy/20 bg-white px-3 py-3 text-lg font-normal text-navy"
                />
              </label>
              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setAdding(false)}
                  className="min-h-12 flex-1 rounded-xl border-2 border-navy/30 font-bold text-navy"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || !branch.trim() || !street.trim()}
                  className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-navy font-extrabold text-gold disabled:opacity-50"
                >
                  {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
                  Add location
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAdding(true);
                setBranch(`${rootName} – `);
              }}
              className="flex min-h-12 items-center gap-2 rounded-xl border-2 border-navy px-4 font-bold text-navy"
            >
              <MapPinPlus className="h-5 w-5" aria-hidden />
              Add another location
            </button>
          )}
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="flex min-h-12 items-center gap-2 rounded-xl border-2 border-red-700 px-4 font-bold text-red-800"
          >
            <Trash2 className="h-5 w-5" aria-hidden />
            Delete restaurant
          </button>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-900">{error}</p>}
    </div>
  );
}
