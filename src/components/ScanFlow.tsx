"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Link2, Loader2, Plus, Sparkles, X, AlertCircle } from "lucide-react";
import ReviewEditor from "./ReviewEditor";
import { compressImage, validateImageFile } from "@/lib/compressImage";
import { authHeader } from "@/lib/auth";
import { getBrowserPosition, type Coords } from "@/lib/geo";
import { MAX_PAGES, type ParseMenuResponse } from "@/lib/parsedMenu";

interface Photo {
  id: number;
  file: File;
  url: string;
}

type Tab = "photos" | "link";

/** Add https:// when the user pastes "restaurant.com/menu". Returns null if it can't be a web address. */
function normalizeUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    return u.hostname.includes(".") || u.hostname === "localhost" ? u.toString() : null;
  } catch {
    return null;
  }
}

export default function ScanFlow() {
  const [tab, setTab] = useState<Tab>("photos");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [menuUrl, setMenuUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParseMenuResponse | null>(null);

  // Best-effort location for the address lookup. Non-blocking: denied/unavailable just leaves it null.
  const [coords, setCoords] = useState<Coords | null>(null);
  useEffect(() => {
    let cancelled = false;
    getBrowserPosition().then((c) => !cancelled && setCoords(c));
    return () => {
      cancelled = true;
    };
  }, []);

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
    const images: File[] = [];
    let problem: string | null = null;
    for (const f of list) {
      try {
        validateImageFile(f);
        images.push(f);
      } catch (e) {
        problem = e instanceof Error ? e.message : "Only image files can be added.";
      }
    }
    setError(problem);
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

  /** Shared by both tabs: run a request against /api/parse-menu and show the review screen. */
  async function runParse(makeRequest: () => Promise<Response>) {
    setBusy(true);
    setError(null);
    try {
      const res = await makeRequest();
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) throw new Error(json?.error ?? "Couldn't read the menu. Please try again.");
      setParsed(json as ParseMenuResponse);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const parsePhotos = () =>
    runParse(async () => {
      const form = new FormData();
      for (const [i, p] of photos.entries()) {
        const blob = await compressImage(p.file, "menu");
        form.append("images", blob, `page-${i + 1}.${blob.type === "image/webp" ? "webp" : "jpg"}`);
      }
      return fetch("/api/parse-menu", { method: "POST", headers: await authHeader(), body: form });
    });

  function importLink() {
    const url = normalizeUrl(menuUrl);
    if (!url) {
      setError("Enter a full web address, like restaurant.com/menu.");
      return;
    }
    runParse(async () =>
      fetch("/api/parse-menu", {
        method: "POST",
        headers: { "content-type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({ url }),
      }),
    );
  }

  if (parsed) {
    return <ReviewEditor data={parsed} coords={coords} onBack={() => setParsed(null)} />;
  }

  const full = photos.length >= MAX_PAGES;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-extrabold text-navy">Scan a Menu</h1>
        <p className="mt-1 text-navy/70">
          Photograph the menu or paste a link to it. You&apos;ll check everything before it&apos;s published.
        </p>
      </div>

      <div role="tablist" aria-label="How to add the menu" className="grid grid-cols-2 gap-1 rounded-2xl bg-navy/10 p-1">
        {(
          [
            ["photos", "Upload Photos", Camera],
            ["link", "Paste Menu Link", Link2],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            disabled={busy}
            onClick={() => {
              setTab(id);
              setError(null);
            }}
            className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 text-base font-bold ${
              tab === id ? "bg-navy text-gold shadow" : "text-navy"
            }`}
          >
            <Icon className="h-5 w-5" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      {tab === "photos" && (
        <div id="panel-photos" role="tabpanel" aria-labelledby="tab-photos" className="flex flex-col gap-5">
          <p className="text-navy/70">
            Photograph every page: front, back, drinks, specials.
          </p>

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
                    disabled={busy}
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
                    disabled={busy}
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
              disabled={busy}
              className="flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-navy/30 px-4 text-base font-bold text-navy"
            >
              <Camera className="h-5 w-5" aria-hidden />
              Take another photo
            </button>
          )}

          {error && <ErrorBox message={error} />}

          <button
            type="button"
            onClick={parsePhotos}
            disabled={photos.length === 0 || busy}
            className="flex min-h-16 items-center justify-center gap-3 rounded-2xl bg-navy px-5 text-xl font-extrabold text-gold shadow-lg disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-6 w-6 animate-spin" aria-hidden /> : <Sparkles className="h-6 w-6" aria-hidden />}
            {busy ? "Reading your menu…" : photos.length > 1 ? `Parse Menu (${photos.length} pages)` : "Parse Menu"}
          </button>
        </div>
      )}

      {tab === "link" && (
        <form
          id="panel-link"
          role="tabpanel"
          aria-labelledby="tab-link"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) importLink();
          }}
        >
          <label className="flex flex-col gap-2 text-base font-bold text-navy">
            Menu web address
            <input
              type="text"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="restaurant.com/menu"
              value={menuUrl}
              disabled={busy}
              onChange={(e) => {
                setMenuUrl(e.target.value);
                setError(null);
              }}
              className="w-full rounded-xl border-2 border-navy/20 bg-white px-4 py-4 text-lg font-normal text-navy placeholder:text-navy/70 focus:border-navy"
            />
          </label>
          <p className="text-sm text-navy/70">
            Works with most restaurant websites and PDF menus. If a site blocks us, take a screenshot of the menu
            and use the Upload Photos tab.
          </p>

          {error && <ErrorBox message={error} />}

          <button
            type="submit"
            disabled={!menuUrl.trim() || busy}
            className="flex min-h-16 items-center justify-center gap-3 rounded-2xl bg-navy px-5 text-xl font-extrabold text-gold shadow-lg disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-6 w-6 animate-spin" aria-hidden /> : <Link2 className="h-6 w-6" aria-hidden />}
            {busy ? "Importing menu…" : "Import Menu"}
          </button>
        </form>
      )}
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div role="alert" className="flex gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}
