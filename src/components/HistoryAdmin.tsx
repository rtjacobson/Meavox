"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, RotateCcw } from "lucide-react";
import SignInPrompt from "./SignInPrompt";
import { useAuth } from "@/lib/auth";
import { formatPrice } from "@/lib/price";
import { HISTORY_PAGE, loadHistory, undoChange, type HistoryEntry } from "@/lib/history";

const ACTION_LABELS = { create: "Added", update: "Edited", soft_delete: "Deleted", restore: "Restored" } as const;

const FIELDS: [key: string, label: string][] = [
  ["name", "Name"],
  ["description", "Description"],
  ["price", "Price"],
  ["category", "Category"],
  ["dietary_tags", "Dietary tags"],
  ["image_url", "Photo"],
  ["is_locked", "Item lock"],
  ["photo_locked", "Photo lock"],
  ["price_locked", "Price lock"],
  ["is_active", "Visibility"],
];

function show(key: string, v: unknown): string {
  if (key === "price") return formatPrice(v == null ? null : Number(v));
  if (key.endsWith("_locked")) return v ? "Locked" : "Unlocked";
  if (key === "is_active") return v ? "Shown" : "Hidden";
  if (Array.isArray(v)) return v.join(", ") || "none";
  return v ? String(v) : "empty";
}

/** One line per field an edit changed. */
function changes({ action, old_data, new_data }: HistoryEntry): string[] {
  if (action !== "update" || !old_data) return [];
  return FIELDS.filter(([k]) => JSON.stringify(old_data[k]) !== JSON.stringify(new_data[k])).map(([k, label]) =>
    k === "image_url" ? "Photo changed" : `${label}: ${show(k, old_data[k])} → ${show(k, new_data[k])}`,
  );
}

/** Label of the one-click button, or null when there is nothing left to reverse. */
function undoLabel({ action, item_deleted }: HistoryEntry): string | null {
  if (action === "update") return "Undo";
  if (action === "soft_delete") return item_deleted ? "Restore" : null;
  return item_deleted ? null : "Undo (remove)";
}

/** Recent menu changes with Restore / Undo. The database only answers the owner or an admin. */
export default function HistoryAdmin({ restaurantId }: { restaurantId?: string }) {
  const { user, loading, isAdmin, profileReady } = useAuth();
  const [deletedOnly, setDeletedOnly] = useState(false);
  const [version, setVersion] = useState(0); // bumped after an undo to reload
  const [result, setResult] = useState<{ key: string; entries: HistoryEntry[]; more: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const allowed = !!user && (!!restaurantId || isAdmin);
  const key = `${restaurantId ?? "all"}:${deletedOnly}:${version}`;

  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    loadHistory({ restaurantId, deletedOnly })
      .then((entries) => {
        if (cancelled) return;
        setResult({ key, entries, more: entries.length === HISTORY_PAGE });
        setError(null);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [allowed, restaurantId, deletedOnly, key]);

  async function loadMore() {
    if (!result) return;
    setError(null);
    try {
      const next = await loadHistory({ restaurantId, deletedOnly, beforeId: result.entries.at(-1)?.id });
      setResult((r) =>
        r?.key === result.key ? { ...r, entries: [...r.entries, ...next], more: next.length === HISTORY_PAGE } : r,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load more.");
    }
  }

  async function undo(entry: HistoryEntry) {
    setBusyId(entry.id);
    setError(null);
    try {
      await undoChange(entry.id);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't undo that change.");
    }
    setBusyId(null);
  }

  if (loading || !profileReady) return <p className="py-20 text-center text-lg font-semibold text-navy/70">Loading…</p>;
  if (!user) return <SignInPrompt message="Sign in to see menu history." />;
  if (!allowed) return <p className="py-20 text-center text-lg font-semibold text-navy/70">Admins only.</p>;

  const current = result?.key === key ? result : null;

  return (
    <div className="flex flex-col gap-4 text-navy">
      <h1 className="text-2xl font-extrabold">Change history</h1>
      {restaurantId && (
        <Link href={`/r/${restaurantId}`} className="min-h-11 self-start text-sm font-bold underline">
          Back to the menu
        </Link>
      )}
      <div className="flex gap-2" role="group" aria-label="Filter changes">
        {[
          [false, "All changes"],
          [true, "Deleted items"],
        ].map(([value, label]) => (
          <button
            key={String(label)}
            type="button"
            aria-pressed={deletedOnly === value}
            onClick={() => setDeletedOnly(value as boolean)}
            className={`min-h-11 rounded-full border-2 px-4 text-sm font-bold ${
              deletedOnly === value ? "border-navy bg-navy text-gold" : "border-navy/20"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {error}
        </p>
      )}
      {!current && !error && <p role="status" className="text-navy/70">Loading…</p>}
      {current?.entries.length === 0 && (
        <p className="text-navy/70">{deletedOnly ? "No deleted items." : "No changes recorded yet."}</p>
      )}
      {current?.entries.map((h) => {
        const label = undoLabel(h);
        const name = String(h.new_data.name ?? "Item");
        return (
          <article key={h.id} className="rounded-2xl border-2 border-navy/10 p-3">
            <p className="break-words font-bold">
              {ACTION_LABELS[h.action]}: {name}
            </p>
            {!restaurantId && (
              <Link href={`/r/${h.restaurant_id}`} className="text-sm underline">
                {h.restaurant_name}
              </Link>
            )}
            <p className="text-xs text-navy/70">
              {h.changed_by_name} · {new Date(h.created_at).toLocaleString()}
              {h.item_deleted && " · currently deleted"}
            </p>
            {changes(h).map((line) => (
              <p key={line} className="mt-1 break-words text-sm text-navy/80">
                {line}
              </p>
            ))}
            {label && (
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => undo(h)}
                aria-label={`${label}: ${name}`}
                className="mt-2 flex min-h-11 items-center gap-2 rounded-xl border-2 border-navy px-4 font-bold disabled:opacity-60"
              >
                {busyId === h.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <RotateCcw className="h-4 w-4" aria-hidden />
                )}
                {label}
              </button>
            )}
          </article>
        );
      })}
      {current?.more && (
        <button type="button" onClick={loadMore} className="min-h-12 rounded-xl bg-navy font-extrabold text-gold">
          Load more
        </button>
      )}
    </div>
  );
}
