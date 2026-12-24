"use client";

import { useRef, useState } from "react";
import { Camera, Loader2, Sparkles } from "lucide-react";
import SqlHelp from "./SqlHelp";
import SignInPrompt from "./SignInPrompt";
import { authHeader, useAuth } from "@/lib/auth";
import { compressImage } from "@/lib/compressImage";
import { DbError, replaceItemPhoto } from "@/lib/menuDb";
import type { MenuItem } from "@/lib/types";

/** For an item with no photo: generate one AI photo for just this item, or upload a real one. */
export default function PhotoActions({
  item,
  onSaved,
  onEarned,
  asOwner = false,
}: {
  item: MenuItem;
  /** Uploads count as official owner photos (verified owner only). */
  asOwner?: boolean;
  onSaved: (updated: MenuItem) => void;
  onEarned?: (points: number) => void;
}) {
  const { user, loading } = useAuth();
  const [needSignIn, setNeedSignIn] = useState(false);
  const [busy, setBusy] = useState<"ai" | "real" | null>(null);
  const [error, setError] = useState<{ message: string; sql: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  /** Signed-out visitors get a gentle prompt instead of the action. */
  function guard(): boolean {
    if (loading) return false;
    if (!user) {
      setNeedSignIn(true);
      return false;
    }
    return true;
  }

  async function generate() {
    if (!guard()) return;
    setBusy("ai");
    setError(null);
    try {
      const res = await fetch("/api/generate-item-image", {
        method: "POST",
        headers: { "content-type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({ itemId: item.id }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setNeedSignIn(true);
        return;
      }
      if (!res.ok || !body.imageUrl) {
        setError({
          message: body.error || "Couldn't generate a photo.",
          sql: body.code === "rls-storage" || body.code === "rls-update",
        });
        return;
      }
      onSaved({ ...item, image_url: body.imageUrl, image_source: "ai" });
    } catch {
      setError({ message: "Couldn't reach the server. Check your connection and try again.", sql: false });
    } finally {
      setBusy(null);
    }
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy("real");
    setError(null);
    try {
      const { url, points } = await replaceItemPhoto(item.id, await compressImage(file, "dish"), item.image_source, asOwner ? "owner" : "community");
      if (points > 0) onEarned?.(points);
      onSaved({ ...item, image_url: url, image_source: asOwner ? "owner" : "community" });
    } catch (e) {
      const code = e instanceof DbError ? e.code : undefined;
      setError({
        message: e instanceof Error ? e.message : "Something went wrong. Please try again.",
        sql: code === "rls-update" || code === "rls-storage" || code === "23514",
      });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="mt-5 flex flex-col gap-3">
      <input ref={fileRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => upload(e.target.files?.[0])} />
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={busy !== null}
          onClick={generate}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-navy px-2 text-base font-extrabold text-gold disabled:opacity-70"
        >
          {busy === "ai" ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Sparkles className="h-5 w-5" aria-hidden />}
          <span role={busy === "ai" ? "status" : undefined}>{busy === "ai" ? "Generating photo…" : "Generate AI Photo"}</span>
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => guard() && fileRef.current?.click()}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-navy px-2 text-base font-extrabold text-navy disabled:opacity-70"
        >
          {busy === "real" ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Camera className="h-5 w-5" aria-hidden />}
          {busy === "real" ? "Uploading…" : "Upload Real Photo"}
        </button>
      </div>
      {needSignIn && <SignInPrompt message="Sign in to add a photo. Real photos earn 25 points; AI photos are free to generate." />}
      {error &&
        (error.sql ? (
          <SqlHelp message={error.message} />
        ) : (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-950">{error.message}</p>
        ))}
    </div>
  );
}
