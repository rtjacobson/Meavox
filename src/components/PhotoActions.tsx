"use client";

import { useRef, useState } from "react";
import { Camera, Loader2, Sparkles } from "lucide-react";
import SqlHelp from "./SqlHelp";
import { downscaleImage } from "@/lib/image";
import { DbError, replaceItemPhoto } from "@/lib/menuDb";
import { IMAGES_SQL } from "@/lib/setupSql";
import type { MenuItem } from "@/lib/types";

/** For an item with no photo: generate one AI photo for just this item, or upload a real one. */
export default function PhotoActions({
  item,
  onSaved,
}: {
  item: MenuItem;
  onSaved: (updated: MenuItem) => void;
}) {
  const [busy, setBusy] = useState<"ai" | "real" | null>(null);
  const [error, setError] = useState<{ message: string; sql: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function generate() {
    setBusy("ai");
    setError(null);
    try {
      const res = await fetch("/api/generate-item-image", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ itemId: item.id }),
      });
      const body = await res.json().catch(() => ({}));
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
      if (!file.type.startsWith("image/")) throw new Error("Choose a photo (JPG, PNG, or similar).");
      const url = await replaceItemPhoto(item.id, await downscaleImage(file, 1200, 0.85));
      onSaved({ ...item, image_url: url, image_source: "community" });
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
      <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />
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
          onClick={() => fileRef.current?.click()}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-navy px-2 text-base font-extrabold text-navy disabled:opacity-70"
        >
          {busy === "real" ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Camera className="h-5 w-5" aria-hidden />}
          {busy === "real" ? "Uploading…" : "Upload Real Photo"}
        </button>
      </div>
      {error &&
        (error.sql ? (
          <SqlHelp message={error.message} sql={IMAGES_SQL} />
        ) : (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-950">{error.message}</p>
        ))}
    </div>
  );
}
