"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Info, Loader2, MapPin, Plus, Trash2, Upload } from "lucide-react";
import SqlHelp from "./SqlHelp";
import {
  DbError,
  createLinkedLocation,
  findMatchingRoot,
  loadRootRestaurants,
  normalizeName,
  publishMenu,
  type PlaceInfo,
  type RootRestaurant,
} from "@/lib/menuDb";
import type { ParseMenuResponse, ParsedItem } from "@/lib/parsedMenu";
import { DIETARY_TAGS } from "@/lib/dietary";
import type { DietaryTag } from "@/lib/types";
import { authHeader, useAuth } from "@/lib/auth";
import type { Coords } from "@/lib/geo";

interface EditItem {
  uid: number;
  name: string;
  description: string;
  /** Kept as text while editing so "0", "0.", and "" behave naturally. */
  price: string;
  category: string;
  tags: DietaryTag[];
}

const TAGS = DIETARY_TAGS.map(({ tag }) => ({ tag, label: tag }));

let uidCounter = 0;
const nextUid = () => ++uidCounter;

const toEdit = (it: ParsedItem): EditItem => ({
  uid: nextUid(),
  name: it.name,
  description: it.description,
  price: String(it.price),
  category: it.category,
  tags: it.tags,
});

/** Accepts "12", "12.5", "$12.50", "0", ".5". Returns null if invalid. $0 is valid. */
function parsePrice(raw: string): number | null {
  const s = raw.trim().replace(/^\$/, "").trim();
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return null;
  return Number(s);
}

const itemProblems = (it: EditItem) => ({
  name: !it.name.trim(),
  price: parsePrice(it.price) === null,
});

const inputCls =
  "w-full rounded-xl border-2 border-navy/20 bg-white px-3 py-3 text-lg text-navy placeholder:text-navy/40 focus:border-navy";

/** What /api/places-lookup returns for a match. */
interface PlaceMatch {
  placeId: string;
  address: string;
  latitude: number;
  longitude: number;
  mapsUrl: string | null;
}

export default function ReviewEditor({
  data,
  coords,
  onBack,
}: {
  data: ParseMenuResponse;
  coords?: Coords | null;
  onBack: () => void;
}) {
  const router = useRouter();
  const [restaurantName, setRestaurantName] = useState(data.restaurant.name);
  const [address, setAddress] = useState(data.restaurant.address);
  const [items, setItems] = useState<EditItem[]>(() => data.items.map(toEdit));
  const [submitted, setSubmitted] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [existing, setExisting] = useState<{ id: string; count: number } | null>(null);
  // After a partial failure, retry against the restaurant we already created.
  const [createdId, setCreatedId] = useState<string | undefined>();

  // Google Places address lookup (best effort; manual entry always works).
  const [place, setPlace] = useState<PlaceMatch | null>(null);
  const [looking, setLooking] = useState(false);
  const [lookupNote, setLookupNote] = useState<string | null>(null);
  const addressEdited = useRef(!!data.restaurant.address.trim());
  const lastQuery = useRef("");
  const coordsRef = useRef(coords);
  useEffect(() => {
    coordsRef.current = coords;
  }, [coords]);

  const lookupPlace = useCallback(async (query: string, manual: boolean) => {
    const q = query.trim();
    if (!q) return;
    lastQuery.current = q;
    setLooking(true);
    setLookupNote(null);
    try {
      const c = coordsRef.current;
      const res = await fetch("/api/places-lookup", {
        method: "POST",
        headers: { "content-type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({ query: q, lat: c?.lat, lng: c?.lng }),
      });
      const json = await res.json().catch(() => null);
      const found = (json?.place ?? null) as PlaceMatch | null;
      if (!found) {
        if (manual) setLookupNote("Couldn't find that place. You can type the address yourself.");
        return;
      }
      setPlace(found);
      setAddress(found.address);
      addressEdited.current = false;
    } catch {
      if (manual) setLookupNote("Address lookup isn't available right now. You can type the address yourself.");
    } finally {
      setLooking(false);
    }
  }, []);

  // Once the restaurant name is known, try to fill in the address (unless the page already gave us one).
  useEffect(() => {
    if (!addressEdited.current && data.restaurant.name.trim()) void lookupPlace(data.restaurant.name, false);
  }, [data.restaurant.name, lookupPlace]);

  // Chain detection: does this name match a restaurant that's already in Meavox?
  const { isAdmin, profileReady } = useAuth();
  const [roots, setRoots] = useState<RootRestaurant[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!profileReady) return;
    loadRootRestaurants(isAdmin)
      .then((r) => !cancelled && setRoots(r))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAdmin, profileReady]);
  const match = useMemo(() => {
    const m = findMatchingRoot(restaurantName, roots);
    if (!m || dismissed.includes(m.id)) return null;
    // Same address means it's the same place, not another location; the normal publish flow handles that.
    const a = normalizeName(address);
    if (a && a === normalizeName(m.address)) return null;
    return m;
  }, [restaurantName, address, roots, dismissed]);

  async function linkLocation() {
    if (!match || !address.trim()) return;
    setLinking(true);
    setLinkError(null);
    try {
      const id = await createLinkedLocation({
        rootId: match.id,
        name: restaurantName,
        address,
        place: await geocodeIfNeeded(),
      });
      router.push(`/r/${id}`);
    } catch (e) {
      setLinkError(e instanceof Error ? e.message : "Couldn't link that location.");
      setLinking(false);
    }
  }

  // Only save Google's coordinates while the address still matches what Google gave us.
  const placeInfo: PlaceInfo | null =
    place && address.trim() === place.address
      ? {
          latitude: place.latitude,
          longitude: place.longitude,
          googlePlaceId: place.placeId,
          googleMapsUrl: place.mapsUrl,
        }
      : null;

  /** Typed/pasted address with no Google match: geocode it server-side so distance sorting works. */
  async function geocodeIfNeeded(): Promise<PlaceInfo | null> {
    if (placeInfo || !address.trim()) return placeInfo;
    try {
      const res = await fetch("/api/places-lookup", {
        method: "POST",
        headers: { "content-type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({ address }),
      });
      const c = (await res.json().catch(() => null))?.coords as { latitude: number; longitude: number } | null;
      if (c) return { latitude: c.latitude, longitude: c.longitude, googlePlaceId: null, googleMapsUrl: null };
    } catch {
      // best effort: publish without coordinates
    }
    return null;
  }

  const categories = [...new Set(items.map((i) => i.category.trim()).filter(Boolean))];

  const patch = (uid: number, p: Partial<EditItem>) =>
    setItems((prev) => prev.map((i) => (i.uid === uid ? { ...i, ...p } : i)));
  const remove = (uid: number) => setItems((prev) => prev.filter((i) => i.uid !== uid));
  const toggleTag = (it: EditItem, tag: DietaryTag) =>
    patch(it.uid, { tags: it.tags.includes(tag) ? it.tags.filter((t) => t !== tag) : [...it.tags, tag] });
  const addItem = () =>
    setItems((prev) => [
      ...prev,
      {
        uid: nextUid(),
        name: "",
        description: "",
        price: "",
        category: prev[prev.length - 1]?.category ?? "",
        tags: [],
      },
    ]);

  const nameMissing = !restaurantName.trim();
  const invalidCount = items.filter((i) => itemProblems(i).name || itemProblems(i).price).length;

  async function publish(addToExisting = false) {
    setSubmitted(true);
    setDbError(null);
    setExisting(null);
    if (nameMissing || invalidCount > 0 || items.length === 0) return;

    setPublishing(true);
    try {
      const result = await publishMenu({
        restaurantName,
        address,
        knownRestaurantId: createdId,
        addToExisting,
        place: await geocodeIfNeeded(),
        items: items.map((i) => ({
          name: i.name,
          description: i.description,
          price: parsePrice(i.price) ?? 0,
          category: i.category,
          tags: i.tags,
        })),
      });
      if (result.status === "exists") {
        setExisting({ id: result.restaurantId, count: result.itemCount });
        setPublishing(false);
        return;
      }
      router.push(`/r/${result.restaurantId}`);
    } catch (e) {
      const err = e as DbError & { restaurantId?: string };
      if (err.restaurantId) setCreatedId(err.restaurantId);
      setDbError(err.message || "Couldn't save the menu.");
      setPublishing(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <button
        type="button"
        onClick={onBack}
        disabled={publishing}
        className="flex min-h-12 w-fit items-center gap-2 rounded-xl text-base font-bold text-navy"
      >
        <ArrowLeft className="h-5 w-5" aria-hidden />
        Back to photos
      </button>

      <div>
        <h1 className="text-2xl font-extrabold text-navy">Review &amp; Edit</h1>
        <p className="mt-1 text-navy/70">
          Fix anything that was misread, add missing items, and delete junk lines. Nothing is saved until you
          tap Publish.
        </p>
      </div>

      {data.stub ? (
        <div className="flex gap-2 rounded-xl border border-gold bg-gold-light p-3 text-sm text-navy">
          <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <span>
            <b>Demo data.</b> The menu reader isn&apos;t connected to an AI key yet, so these items are a
            sample, not your photos. Edit them freely to test publishing.
          </span>
        </div>
      ) : (
        <p className="flex gap-2 rounded-xl bg-navy/5 p-3 text-sm text-navy/80">
          <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <span>
            {data.source === "url"
              ? "Read from the web page you linked. Please double-check names and prices; menus on websites are sometimes out of date."
              : `Read from your ${data.pages === 1 ? "photo" : `${data.pages} photos`}. Please double-check names and prices, especially anything small or blurry.`}
          </span>
        </p>
      )}

      <section className="flex flex-col gap-3 rounded-2xl bg-navy/5 p-4">
        <label className="flex flex-col gap-1 text-sm font-bold text-navy">
          Restaurant name
          <input
            className={inputCls}
            value={restaurantName}
            onChange={(e) => setRestaurantName(e.target.value)}
            onBlur={() => {
              const q = restaurantName.trim();
              if (q && q !== lastQuery.current && !addressEdited.current) void lookupPlace(q, false);
            }}
            aria-invalid={submitted && nameMissing}
          />
          {submitted && nameMissing && <span className="text-red-700">Enter the restaurant name.</span>}
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold text-navy">
          Address (optional)
          <input
            className={inputCls}
            value={address}
            onChange={(e) => {
              setAddress(e.target.value);
              addressEdited.current = true;
            }}
            placeholder="Street, city"
          />
          {looking && (
            <span className="flex items-center gap-2 font-normal text-navy/70">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Looking up the address…
            </span>
          )}
          {!looking && placeInfo && (
            <span className="font-normal text-navy/70">Found on Google Maps. Edit it if it&apos;s not right.</span>
          )}
          {lookupNote && <span className="font-normal text-navy/70">{lookupNote}</span>}
        </label>
        <button
          type="button"
          onClick={() => lookupPlace(restaurantName, true)}
          disabled={looking || !restaurantName.trim()}
          className="flex min-h-12 w-fit items-center gap-2 rounded-xl border-2 border-navy/30 px-4 text-base font-bold text-navy disabled:opacity-50"
        >
          <MapPin className="h-5 w-5" aria-hidden />
          Find address
        </button>
      </section>

      {match && (
        <div role="region" aria-label="Possible additional location" className="rounded-2xl border-2 border-gold bg-gold-light p-4 text-navy">
          <p className="text-base">
            Looks like <b>{match.name}</b> is already in Meavox{match.address ? ` (${match.address})` : ""}. Is this
            another location?
          </p>
          {!address.trim() && (
            <p className="mt-1 text-sm font-semibold">Enter this location&apos;s address above to link it.</p>
          )}
          <div className="mt-3 flex flex-col gap-2">
            <button
              type="button"
              onClick={linkLocation}
              disabled={linking || publishing || !address.trim()}
              className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-navy px-4 font-extrabold text-gold disabled:opacity-50"
            >
              {linking && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
              Yes — link &amp; reuse menu
            </button>
            <button
              type="button"
              onClick={() => setDismissed((d) => [...d, match.id])}
              disabled={linking}
              className="min-h-12 rounded-xl border-2 border-navy px-4 font-bold"
            >
              No — add as separate restaurant
            </button>
          </div>
          {linkError && <p role="alert" className="mt-2 text-sm font-semibold text-red-900">{linkError}</p>}
        </div>
      )}

      <datalist id="menu-categories">
        {categories.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>

      <ul className="flex flex-col gap-4">
        {items.map((it, idx) => {
          const bad = itemProblems(it);
          return (
            <li key={it.uid} className="rounded-2xl border-2 border-navy/15 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold uppercase tracking-wide text-navy/50">Item {idx + 1}</span>
                <button
                  type="button"
                  onClick={() => remove(it.uid)}
                  aria-label={`Delete ${it.name || `item ${idx + 1}`}`}
                  className="flex min-h-11 items-center gap-1 rounded-xl px-3 font-semibold text-red-700 active:bg-red-50"
                >
                  <Trash2 className="h-5 w-5" aria-hidden />
                  Delete
                </button>
              </div>

              <div className="mt-2 flex flex-col gap-3">
                <label className="flex flex-col gap-1 text-sm font-bold text-navy">
                  Name
                  <input
                    className={inputCls}
                    value={it.name}
                    onChange={(e) => patch(it.uid, { name: e.target.value })}
                    aria-invalid={submitted && bad.name}
                  />
                  {submitted && bad.name && <span className="text-red-700">Name is required.</span>}
                </label>

                <label className="flex flex-col gap-1 text-sm font-bold text-navy">
                  Description
                  <textarea
                    rows={2}
                    className={inputCls}
                    value={it.description}
                    onChange={(e) => patch(it.uid, { description: e.target.value })}
                  />
                </label>

                <div className="flex gap-3">
                  <label className="flex w-32 flex-col gap-1 text-sm font-bold text-navy">
                    Price
                    <span className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-lg text-navy/60">
                        $
                      </span>
                      <input
                        inputMode="decimal"
                        className={`${inputCls} pl-7`}
                        value={it.price}
                        onChange={(e) => patch(it.uid, { price: e.target.value })}
                        placeholder="0.00"
                        aria-invalid={submitted && bad.price}
                      />
                    </span>
                    {submitted && bad.price && <span className="text-red-700">Enter a price (0 is OK).</span>}
                  </label>
                  <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-bold text-navy">
                    Category
                    <input
                      list="menu-categories"
                      className={inputCls}
                      value={it.category}
                      onChange={(e) => patch(it.uid, { category: e.target.value })}
                      placeholder="Mains"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap gap-2" role="group" aria-label="Dietary tags">
                  {TAGS.map(({ tag, label }) => {
                    const on = it.tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleTag(it, tag)}
                        className={`min-h-11 rounded-full border-2 px-5 text-base font-bold ${
                          on ? "border-gold bg-gold text-navy" : "border-navy/20 text-navy"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        onClick={addItem}
        className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-navy/40 text-lg font-bold text-navy active:bg-navy/5"
      >
        <Plus className="h-6 w-6" aria-hidden />
        Add a missing item
      </button>

      {existing && (
        <div role="alert" className="rounded-2xl border-2 border-gold bg-gold-light p-4 text-navy">
          <p className="font-bold">
            This restaurant already has a menu ({existing.count} item{existing.count === 1 ? "" : "s"}).
          </p>
          <p className="mt-1 text-sm">Publishing again would add these items on top and could create duplicates.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href={`/r/${existing.id}`}
              className="flex min-h-12 items-center rounded-xl bg-navy px-4 font-bold text-gold"
            >
              Open existing menu
            </Link>
            <button
              type="button"
              onClick={() => publish(true)}
              className="min-h-12 rounded-xl border-2 border-navy px-4 font-bold"
            >
              Add these items anyway
            </button>
          </div>
        </div>
      )}

      {dbError && <SqlHelp message={dbError} />}

      {/* Pinned publish bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-navy/10 bg-white/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto max-w-md md:max-w-2xl">
          {submitted && (nameMissing || invalidCount > 0 || items.length === 0) && (
            <p role="alert" className="mb-2 text-center text-sm font-bold text-red-700">
              {items.length === 0
                ? "Add at least one item."
                : nameMissing
                  ? "Enter the restaurant name."
                  : `Fix ${invalidCount} item${invalidCount === 1 ? "" : "s"} marked in red.`}
            </p>
          )}
          <button
            type="button"
            onClick={() => publish(false)}
            disabled={publishing}
            className="flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl bg-navy text-xl font-extrabold text-gold shadow-lg active:scale-[0.99] disabled:opacity-60"
          >
            {publishing ? (
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
            ) : (
              <Upload className="h-6 w-6" aria-hidden />
            )}
            {publishing ? "Publishing…" : `Publish Menu (${items.length})`}
          </button>
        </div>
      </div>
    </div>
  );
}
