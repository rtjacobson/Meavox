"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Loader2, Plus, Sparkles, X, AlertCircle } from "lucide-react";
import ReviewEditor from "./ReviewEditor";
import { downscaleImage } from "@/lib/image";
import { MAX_PAGES, type ParseMenuResponse } from "@/lib/parsedMenu";

interface Photo {
  id: number;
  file: File;
  url: string;
}

export default function ScanFlow() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParseMenuResponse | null>(null);

  const nextId = useRef(1);
  const photosRef = useRef<Photo[]>([]);
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  // Free preview URLs when leaving the page.
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const images = [...list].filter((f) => f.type.startsWith("image/"));
    setError(null);
    if (images.length < list.length) setError("Only image files can be added.");
    setPhotos((prev) => {
      const room = MAX_PAGES - prev.length;
      if (images.length > room) setError(`You can add up to ${MAX_PAGES} pages.`);
      const added = images
        .slice(0, Math.max(0, room))
        .map((file) => ({ id: nextId.current++, file, url: URL.createObjectURL(file) }));
      return [...prev, ...added];
    });
  }

  function removePhoto(id: number) {
    setPhotos((prev) => {
      const gone = prev.find((p) => p.id === id);
      if (gone) URL.revokeObjectURL(gone.url);
      return prev.filter((p) => p.id !== id);
    });
    setError(null);
  }

  async function parseMenu() {
    setParsing(true);
    setError(null);
    try {
      const form = new FormData();
      for (const [i, p] of photos.entries()) {
        form.append("images", await downscaleImage(p.file), `page-${i + 1}.jpg`);
      }
      const res = await fetch("/api/parse-menu", { method: "POST", body: form });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) throw new Error(json?.error ?? "Couldn't read the menu. Please try again.");
      setParsed(json as ParseMenuResponse);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setParsing(false);
    }
  }

  if (parsed) {
    return <ReviewEditor data={parsed} onBack={() => setParsed(null)} />;
  }

  const full = photos.length >= MAX_PAGES;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-extrabold text-navy">Scan a Menu</h1>
        <p className="mt-1 text-navy/70">
          Photograph every page: front, back, drinks, specials. You&apos;ll check everything before it&apos;s
          published.
        </p>
      </div>

      {/* Hidden inputs */}
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={galleryInput}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {photos.length > 0 && (
        <ul className="grid grid-cols-2 gap-3" aria-label="Menu pages">
          {photos.map((p, i) => (
            <li key={p.id} className="relative overflow-hidden rounded-2xl bg-navy shadow-md">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`Menu page ${i + 1}`} className="aspect-[3/4] w-full object-cover" />
              <span className="absolute bottom-2 left-2 rounded-full bg-navy/85 px-3 py-1 text-sm font-bold text-gold">
                Page {i + 1}
              </span>
              <button
                type="button"
                onClick={() => removePhoto(p.id)}
                disabled={parsing}
                aria-label={`Delete page ${i + 1}`}
                className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full bg-white text-red-700 shadow-lg active:scale-90"
              >
                <X className="h-6 w-6" aria-hidden />
              </button>
            </li>
          ))}
          {!full && (
            <li>
              <button
                type="button"
                onClick={() => galleryInput.current?.click()}
                disabled={parsing}
                className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-navy/40 text-navy active:bg-navy/5"
              >
                <Plus className="h-9 w-9" aria-hidden />
                <span className="px-2 text-center text-base font-bold">Add another page</span>
              </button>
            </li>
          )}
        </ul>
      )}

      {photos.length === 0 && (
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => cameraInput.current?.click()}
            className="flex min-h-16 items-center justify-center gap-3 rounded-2xl bg-gold px-5 text-xl font-extrabold text-navy shadow-md active:scale-[0.99]"
          >
            <Camera className="h-6 w-6" aria-hidden />
            Take a Photo
          </button>
          <button
            type="button"
            onClick={() => galleryInput.current?.click()}
            className="flex min-h-16 items-center justify-center gap-3 rounded-2xl border-2 border-navy px-5 text-xl font-bold text-navy active:bg-navy/5"
          >
            <ImagePlus className="h-6 w-6" aria-hidden />
            Upload Photos
          </button>
        </div>
      )}

      {photos.length > 0 && !full && (
        <button
          type="button"
          onClick={() => cameraInput.current?.click()}
          disabled={parsing}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-navy/30 px-4 text-base font-bold text-navy"
        >
          <Camera className="h-5 w-5" aria-hidden />
          Take another photo
        </button>
      )}

      {error && (
        <div role="alert" className="flex gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <span>{error}</span>
        </div>
      )}

      <button
        type="button"
        onClick={parseMenu}
        disabled={photos.length === 0 || parsing}
        className="flex min-h-16 items-center justify-center gap-3 rounded-2xl bg-navy px-5 text-xl font-extrabold text-gold shadow-lg disabled:opacity-40"
      >
        {parsing ? (
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
        ) : (
          <Sparkles className="h-6 w-6" aria-hidden />
        )}
        {parsing
          ? "Reading your menu…"
          : photos.length > 1
            ? `Parse Menu (${photos.length} pages)`
            : "Parse Menu"}
      </button>
    </div>
  );
}
